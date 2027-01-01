---
name: implement
description: Defines the workflow sequence and resume rules for the /implement orchestrator command.
---
# Skill: implement

# Implement Workflow Skill

This skill defines the workflow sequence and resume rules for the `/implement` orchestrator command. Treat this file as the single source of truth for flow resolution, status dispatch, status setting and stop conditions.

Invocation contract:

`/implement <issue-id> [stop-step]`

The optional stop-step input is case-insensitive at input, normalized to lowercase, then validated against the resolved flow (see "Stop-Step").

## Issue Load

Before resolving the flow, retrieve the issue by the provided issue ID and read its description and labels. This is for flow resolution; the fuller context build is separate (see "Issue Context Build").

Throughout this skill and in agent prompts, `{issue_id}` means the canonical issue ID returned by the PM skill. Resolve it once at issue load (a Jira URL becomes its key) and use it for branch names, worktree and local paths, document titles and commit trailers. When the PM tool is `jira`, also resolve the Jira site and `cloudId` once at issue load following the Jira skill's Site Selection, and include `Jira site: {site}` and `Jira cloudId: {cloudId}` in every spawned or resumed agent prompt alongside the canonical issue ID. An explicit site takes priority over the cache.

## Workflow Resolution

1. Read the `workflow` key from `.workbench/settings.yml`. The shipped settings file starts from the default flow with this repository's `document` step and documentation-only `execute` condition added; it can be edited in place, and `--init` removes those additions for new workbenches.
2. If the key is absent, use the Default Flow below. Deleting only part of the section is not merged with the Default Flow; the remaining configuration is resolved and Flow Validation applies.
3. Apply field defaults: `max_review_rounds: 2`, `log_review_documents: true`, `judge: none`, and for every step `enabled: true`, `manual_review: false`, `condition: ""` (an absent, empty or whitespace-only condition makes the step unconditional), and `review.agent: reviewer` when `review` is present.

The result is the **resolved flow**: the ordered list of steps. Each workflow step runs in a dedicated subagent.

### Default Flow

This is the canonical default. It reproduces the flow `ticket -> research -> plan -> prepare -> execute -> review -> commit -> submit` and is mirrored in `DEFAULT_WORKFLOW` in `packages/workbench-cli/src/utils/config.ts`. This repository's `.workbench/settings.yml` extends it with the `document` step and the documentation-only `execute` condition, which `--init` removes.

<!-- workbench:default-workflow:start -->
```yaml
max_review_rounds: 2
log_review_documents: true
judge: none
steps:
  - name: ticket
    agent: ticketer
    enabled: true
    manual_review: false
    status: open
  - name: research
    agent: researcher
    enabled: true
    manual_review: false
    status: researched
  - name: plan
    agent: planner
    enabled: true
    manual_review: false
    status: planned
  - name: prepare
    agent: preparer
    enabled: true
    manual_review: false
    status: null
  - name: execute
    agent: executer
    enabled: true
    manual_review: false
    status: implemented
    review:
      agent: reviewer
      rubric: code
      status: reviewed
  - name: commit
    agent: committer
    enabled: true
    manual_review: false
    status: null
  - name: submit
    agent: submitter
    enabled: true
    manual_review: true
    status: null
```
<!-- workbench:default-workflow:end -->

### Custom Agents

Any `agent` (or `review.agent`) value resolves to `.workbench/workflow/agents/{agent}.body.md`. A custom agent can replace a shipped one without editing the shipped body files. If a referenced body file is missing, stop with a flow validation failure before dispatch.

## Orchestrator Settings

Read `.workbench/settings.yml` and resolve `orchestrator.strategy` and `orchestrator.escalation`. When `orchestrator` is absent, use the schema defaults (`.workbench/schemas/settings.json`) as behavioural defaults.

The default strategy intent is "minimum changes, maximum expandability, do not deliver what is not needed".

## Flow Validation

Validate the resolved flow before any dispatch. Hard-stop when any of the following holds:

- step names are not unique
- statuses (every string `status` and every `review.status` across all configured steps) are not unique
- any status equals `needs-revision` or `decomposed`
- an enabled step does not declare `status` (a string or `null`) or `review.status`; disabled steps may omit it
- a step with `status: null` declares `review` or `review.status`
- no step is enabled
- a step declares `review` without `review.rubric`
- a referenced agent body file does not exist
- a step declares `instructions` whose file does not exist

On failure, stop with:

```text
Workflow validation failed
- Reason: <one line per failed rule>
- Remediation: fix the `workflow` section in .workbench/settings.yml (for an enabled step missing `status`, add `status: null`), or remove it to use the default flow
```

Existing workbenches can have a last `commit` step with no `status`; that step now fails validation, and the remediation tells the user to add `status: null` to it.

## Status Model

- A step's **completion status** is `review.status` when present, otherwise `status` when it is a string. A step whose `status` is `null` (or absent) and has no `review.status` has no completion status; it is a **statusless step** and never changes the issue status, including on manual feedback, and never sets `needs-revision`. `prepare`, `commit` and `submit` are statusless steps.
- `status` is set when the step's agent succeeds, unless the step is statusless or has a review gate without `review.status`. In that case `status` is deferred and set only when the review passes.
- `review.status` (optional) is set when the review passes.
- When a step sets `manual_review: true`, its completion status is deferred until the user approves at the Manual Review Gate:
  - a two-stage step (`review.status` present) still sets `status` on agent success and defers `review.status` until approval;
  - a step with `status` only defers `status` until approval (nothing is set on agent success);
  - a step with `review` without `review.status` keeps `status` deferred past the agent review and further defers it until approval;
  - a statusless step (for example `prepare`, `commit` or `submit`) has no status changes at all, including no `needs-revision` on manual feedback.
- `needs-revision` is set by the orchestrator when a review requests changes, and when a manual gate receives feedback on a step that has a status. It is valid at any point in the flow.
- While waiting for the user at a manual gate (first prompt and re-prompts), the previous or intermediate status stays in place; there is no waiting status label. For a two-stage step, after a manual-feedback producer revision succeeds, the step's `status` is set again before re-running agent review (mirroring the Review Gate loop). For a status-only step, the status stays `needs-revision` while re-prompting until approval.
- **Allowed status values** are every string `status` and `review.status` in the configured steps (including disabled steps); `status: null` is not a status value. Add `needs-revision` and `decomposed`.
- The `status-ticket` state must be validated before dispatch:
  - `none` (no `status-ticket`) is valid and maps to the first enabled step
  - exactly one allowed value is valid
  - multiple values or values outside the allowed set are malformed and must hard-stop before dispatch, with:

```text
Status-ticket validation failed
- Found: <values>
- Allowed: <computed allowed set>
- Reason: multiple values | invalid value
- Remediation: keep exactly one allowed value, or remove all to reset to start state
```

- Non-status labels must always be preserved when status is updated.

## Dispatch

Use the issue's `status-ticket` label to decide where to start:

| Current status-ticket value | Next action |
|---|---|
| none (no status label) | first enabled step whose condition is not clearly false |
| `decomposed` | none. Hard-stop and give a helpful message that lists the sub-issues and directs the user to run `/implement` on individual sub-issues instead. |
| `needs-revision` | the step named in the latest `Review:` document, agent review or manual gate (see "Resuming From needs-revision") |
| `status` of a step that also declares `review.status` | that step's review gate (after it passes, run the step's manual gate when configured) |
| completion status of step X | the next enabled step after X whose condition is not clearly false, continuing in flow order through any enabled statusless steps |

- Statusless steps never appear as a status-ticket value. From a completion status (or from `none`), forward dispatch continues through any enabled statusless steps at their flow positions.

- `needs-revision` routes to the step named in the latest `Review:` document whether it is an agent review document or a manual gate document; the "Resuming From needs-revision" section distinguishes them.
- Disabled steps are skipped without evaluation, and their conditions are ignored; their statuses remain valid dispatch inputs. Conditions are evaluated at forward dispatch points per "Step Conditions"; routes into a named step from `needs-revision` or into a two-stage step's review gate do not evaluate conditions.
- Terminal: when no enabled step remains after the current flow position — including trailing statusless steps — or no remaining enabled step has a condition that is not clearly false (including a false condition on the final enabled step), there is nothing to do. Report Complete and stop.
- The last enabled step is terminal for the orchestrator flow; with the default flow that is `submit`. Trailing statusless steps (`commit`, `submit`) run after the last completion status.

## Step Conditions

A step may declare an optional `condition`: a freeform natural-language string describing when the step should run (for example `"only when complexity is high"`). `/implement` evaluates conditions itself at forward dispatch time; no separate evaluator agent is used.

- **Configuration**: `condition` is optional on any step, including the first enabled step and the terminal/last enabled step. Absent, empty or whitespace-only means the step is unconditional. Conditions on disabled steps are ignored and never evaluated. Direct stage commands (`/ticket`, `/research`, `/plan`, `/prepare`, `/execute`, `/document`, `/review`, `/commit`, `/submit`) ignore conditions; only `/implement` enforces them. `/revert` and the reverter are unchanged.
- **Evaluation**: conditions are evaluated fresh on every `/implement` dispatch, before announcing or spawning the step's agent. Skip results are not persisted beyond the normal run summary and `Implementation Report:` document.
- **Context**: evaluation uses exactly the condition text, the issue title, the issue description, the issue labels and the latest `Ticket:` PM document where relevant. Fetch the latest `Ticket:` document lazily via the PM skill's Fetching Documents operation, once per run and only when at least one enabled step has a non-empty condition, and fall back to the issue description when no `Ticket:` document exists. Never fetch parent issues, sub-issues, `Research:` or `Plan:` documents for evaluation.
- **Fail-open**: skip the step only when the condition is clearly not satisfied. If the condition is ambiguous, unevaluable or context is missing, run the step; do not escalate for ambiguous conditions.
- **Skip semantics**: when a condition is clearly not satisfied, skip the entire step: do not spawn its agent, do not run its review gate, do not run its `manual_review` gate, and never set its `status` or completion status. Announce the skip naming the step and stating that its condition was not satisfied (`Skipping {step}: condition not satisfied.`), record the step's per-step outcome as `skipped`, and post no skip comment or skip document on the issue.
- **Forward dispatch**: after a skip, step completion, review-gate pass or manual-gate approval, continue to the next enabled step after X whose condition is not clearly false, evaluating candidates in flow order. Apply this uniformly at every forward dispatch point: from no status (`none`), from a step's completion status, after a review-gate pass and after a manual-gate approval.
- **Resume**: on a later run from a status, previously skipped steps are not revisited; conditions are evaluated fresh only for the remaining forward dispatch. Resuming from `needs-revision` does not evaluate conditions and routes to the step named in the latest `Review:` document; once that step completes and its gates pass, forward dispatch resumes condition evaluation for subsequent steps.
- **Stop-step**: stop-step validation, progression and the `review` alias are unchanged and ignore conditions. A skipped step remains a valid named stop point, and `review` resolves to the first enabled step declaring `review.status` regardless of its condition. When progression reaches a stop point whose step is skipped, the run ends after the prior executed step.
- **Terminal**: when the last remaining enabled step's condition is clearly false, or every remaining enabled step is skipped, the run finishes as Complete with nothing more to run — a no-op Complete finish, not an error.

## Branch Naming

Workflow branches are named `feature/{issue-id}-{slug}`. Use up to three meaningful words from the issue title, in lowercase and joined with `-`. Lookups match on `feature/{issue-id}-*` rather than the exact name.

Example: "Add prepare and submit workflow steps" → `feature/160-prepare-submit-workflow`.

## Default Branch Discovery

Discover the default branch per repository once, and use this rule in `preparer` and `submitter` so both agree on the base branch:

1. `git fetch origin`
2. `git symbolic-ref --short refs/remotes/origin/HEAD` (strip `origin/`)
3. else `git ls-remote --symref origin HEAD`
4. else `gh repo view --json defaultBranchRef --jq .defaultBranchRef.name`

If the remote is unavailable, use the existing local or remote-tracking default ref if present and include a warning; otherwise fail with a clear message. Never use `config.yaml`'s `branch` as the default branch.

## Prepare Branch Check

`/implement` runs the Prepare Branch Check itself, without starting an agent, once at the start of every run, whatever the issue's status, after the Issue Context Build when one is needed (see "Issue Context Build") and before any agent or review gate runs, including when resuming at a later status or from `needs-revision` (for example on another computer):

1. Run `git branch --show-current` in the current session directory.
2. If the current branch matches `feature/{issue-id}-*`, the session is already on this issue's branch. Do not run `prepare` early from this check and do not mark it as skipped; record that the branch check found the session already on the issue branch in the run report. When the flow reaches `prepare` in its usual position, run it even though the session is already on the issue's branch, so projects added by a later plan are still loaded.
3. Otherwise, the session is not on the issue branch. Determine the step about to run from status dispatch, including a review gate or resuming from `needs-revision`. If that step comes after `prepare` in the resolved flow, and `prepare` is enabled with a condition that is not clearly false and `stop_step` does not end the run before `prepare`, run `prepare` first before dispatching that step or review gate, then move the session below.
4. If the step about to run is at or before `prepare` in the flow (for example `research` on a new issue), do not run `prepare` early; let it run in its usual flow position, because it needs the plan to know which projects change.
5. `preparer` returns the worktree path and branches. If the session is already in the returned worktree path, skip the session move; otherwise move the session to the worktree path using the harness session-move mechanics in the `/implement` command definition (OpenCode `session.move`, Claude Code `EnterWorktree`).
6. Confirm the folder and branch(es) to the user before continuing.
7. If a needed session move fails, stop per Stop Conditions and report the worktree path, branches and failure.
8. Do not detect or warn about unpushed work on another computer.
9. When `stop_step` resolves to `prepare`, stop after `prepare` completes and the session has moved or was already in the returned worktree. When `stop_step` is earlier than `prepare`, the check does not run.
10. This check applies only to `/implement`. Stage commands run directly, such as `/execute` or `/review`, do not perform it; the user is responsible for running `/prepare` first.

## Stop-Step

`stop_step` is validated against the resolved flow before any agent runs (before any dispatch). On failure, fail fast with the error format below.

- A valid `stop_step` is the name of an enabled step, or the alias `review`.
- The alias `review` resolves to the first enabled step that declares `review.status`, provided no step is literally named `review`.
- The run stops at the point where the named step's `status` is set (or, for a statusless step, after it completes). For the alias, the run stops where that step's `review.status` is set.
- Progression follows flow order across all enabled steps, including statusless steps at their flow position. A status point is an enabled step's `status` or `review.status`. When the current status is `needs-revision`, the current flow position is the one just before the revised step's stop point: the revised step's `status` position when the latest `Review:` document's `Step` declares `review.status`, otherwise the flow position of the enabled step before that step. Stopping at the revised step itself is therefore allowed. Without a `Review:` document, use the step chosen in the "Resuming From needs-revision" escalation. A statusless step immediately after the current status is a valid stop point. If the requested stop point is before the current flow position, it is earlier than current progression and must fail fast with:

```text
Stop-step validation failed
- Current status: <status-ticket>
- Requested step: <normalized_stop_step>
- Reason: requested step is earlier than current progression | unknown step
- Allowed: <enabled step names, plus `review` when the alias applies>
- Next valid step: <computed_next_step>
```

Latest `Review:` documents include manual gate documents; they expose `Step` (and `Manual Round`), so progression resolution works as written for both review kinds.

With the default flow, `/implement N execute` stops after `implemented` (before review), `/implement N review` stops after `reviewed`, `/implement N prepare` stops after `prepare` completes, and `/implement N submit` runs through `submit`.

Stop-step validation, progression and the `review` alias are unchanged and ignore conditions (see "Step Conditions"). A skipped step remains a valid stop point, and when progression reaches a skipped stop step the run ends after the prior executed step.

## Issue Context Build

Perform the **Issue Context Build** on every `/implement` run, whatever the issue's status, including resumes from a later status and resumes from `needs-revision`, once dispatch has found a step or review gate to run (see "Dispatch" and "Run Contract Per Step"). Do not build when dispatch finds nothing to run — for example status `decomposed`, an issue that has finished the workflow, or no remaining enabled step with a satisfied condition. When a build is needed, run it after Flow Validation, `status-ticket` validation, stop-step validation and dispatch selection, and before the Prepare Branch Check and any agent or review gate.

- Decide from the session conversation whether prior knowledge of the issue is sufficient. Build when the session has none (a fresh session), or what it has is partial or unclear. Skip when `/context` or an earlier `/implement` context build in the same session already covers the issue. There is no formal completeness check and no override flag.
- When a build is needed, announce `Building issue context` to the user before gathering.
- Load the `issue-context` skill using the loading mechanics in the `/implement` command definition and run it inline in the orchestrator's own session (not a spawned subagent) with the issue ID. Keep the synthesised context it returns as the session snapshot.
- Continue straight into orchestration: do not print the `/context` summary or invite questions.
- Keep the initial snapshot; do not rebuild it mid-run after agents create new documents. Newer documents and the user's own messages take precedence over the snapshot where they conflict, and before answering from it, re-read the relevant document from the PM tool when it has changed since the build.
- If the main issue or its linked documents cannot be read during context gathering (for example a PM or issue error), stop the run per "Stop Conditions"; never continue without context. A parent or sub-issue that cannot be read is a warning only: continue gathering the remaining context. Having no parent or no sub-issues is not a failure.

## Run Contract Per Step

Before points 1-9, apply the **condition gate** (forward dispatch only): when a step reached by forward dispatch is enabled and its non-empty condition is clearly false per "Step Conditions", announce the skip, record outcome `skipped`, do not run points 1-9 (no step-start announcement, no agent spawn, no status, no gates), and continue to the next candidate.

At the start of every `/implement` run (including resumes), perform the **Issue Context Build** when dispatch has found a step or review gate to run (see "Issue Context Build"), then perform the **Prepare Branch Check** (see "Prepare Branch Check") before point 1 of that step or review gate.

For each step that passes the condition gate, the orchestrator must:

1. Announce step start to the user, including the step name, position in the workflow, selected agent, and current `status-ticket` label state.
2. Spawn the step's `agent` (or the review agent for a review gate), with a prompt containing the issue ID (and, for Jira, the resolved site and `cloudId`). When the step declares `instructions`, include `Instructions: {path}` in the prompt. Dispatch mechanics (tool, parameters, and how the spawned agent is identified) are harness-specific and live in each harness's command definition.
3. Read the agent's freeform text output.
4. If questions are present in the output, handle them per the question handling policy, then resume the same agent session. Repeat question handling until the agent signals completion or an unresolved blocker/failure.
5. Infer outcome as one of:
   - `success` - agent completed without unresolved blockers
   - `blocked` - agent needs a blocking/critical decision that cannot be resolved automatically
   - `failed` - agent errored or could not complete
   - `skipped` - step bypassed because its condition was clearly not satisfied (recorded by the condition gate, not by an agent)
6. On `success`:
   - set status per "Setting Status" (respecting the deferred rules when `manual_review: true`),
   - run the step's review gate when it declares `review`, and
   - run the step's manual gate per "Manual Review Gate" when `manual_review: true` and the step declares no review gate, or after the review gate passes when one is declared.
7. Never show raw internal agent/tool details to users; summarize outcomes and relay only relevant question text.
8. Record the explicit step outcome, artifacts mentioned by the agent, questions asked, answers provided, manual gate rounds and verdicts where present, and active runtime where available.
9. Announce step completion state.

Provide continuous status updates: before each agent, state what is about to run and why; after each agent, state the outcome and next action. Keep updates concise and actionable.

## Review Gate

When a step declares `review`, run its review gate after the step's agent succeeds. The producing agent is the step's `agent`. Review gates are only valid on status-bearing steps; Flow Validation rejects `review` on a `status: null` step.

1. Round `N` starts at 1, or at the latest agent review round + 1 when resuming from `needs-revision`. Agent review round numbering counts only agent review `Review:` documents/rounds; manual gate documents never advance it.
2. Spawn `review.agent` with a prompt containing the issue ID (and, for Jira, the resolved site and `cloudId`) and:
   - `Step: {step.name}`
   - `Rubric: {review.rubric}` (always required, so the reviewer never falls back to its `code` default)
   - `Round: {N}`
   - `Post review document: yes|no` (from `log_review_documents`)
   - `Instructions: {path}` when the producing step declares `instructions`
3. Parse the reviewer's header block (`Verdict`, `Step`, `Round`). A missing or invalid header means the review step `failed`.
   - 3a. **Jev judge** — only when `workflow.judge` is `jev` **and** the rubric (`.workbench/workflow/rubrics/{rubric}.yml`) has a `jev` block:
     - write the reviewer's report to a temp file; for rubrics whose `target` is not `code` or `docs`, also write the reviewed document to a temp file
     - for rubrics whose `target` is not `code` or `docs`, also write what the document is checked against, so Jev can judge coverage: the latest `Ticket:` document (or the issue description when none exists); for target `Ticket`, the issue description
     - for `code` and `docs` targets, judge the review report alone, matching the "Jev questions are asked against the review report" model in those rubrics
     - from the repository root (rubric paths are relative to it), first check that `workbench` is on PATH (`command -v workbench`) and that `TYPESAFE_API_KEY` is set; if either is missing, the review step `failed` with a message naming what is missing
     - run `workbench judge --rubric {rubric} --state {files…} --json` from the repository root
     - map the exit code: `0` → `pass`, `10` → `revise`, `20` → `escalate`, `1` or `2` → the review step `failed` with the stderr message
     - the judge verdict replaces the reviewer's verdict
     - if the judge says `revise` but the reviewer listed no findings, use the low-scoring question answers as the findings
     - record the judge score and confidence in the run report
   - When `judge` is `none` or absent, never call the CLI; use the reviewer's verdict.
4. On `pass`: if the step sets `manual_review: true`, do not set the completion status yet; hand off to the Manual Review Gate. Otherwise set the completion status, then continue to the next enabled step whose condition is not clearly false per "Step Conditions".
5. On `revise` with revisions used in this run `< max_review_rounds`:
   - set `status:needs-revision`
   - send the findings to the producing agent: resume its session if it is still available in this run; otherwise spawn it fresh with the findings and the instruction "revise your previous {document type} document" (for code: "fix the findings in your previous implementation")
   - after the producing agent succeeds, set the step's `status` again when the step has `review.status` (two-stage step), then run round `N+1`
6. On `revise` at the cap, or on `escalate`: set `status:needs-revision` (it is not yet set when the first round escalates), then stop. Escalate to the user with the findings, the options (rerun `/implement` after addressing them / adjust manually), and a `Recommended default:`. Report Partial with `Final Stop Reason: review escalated at {step} round {N}`.

For a two-stage step (`review.status` present), the step's `status` is set when its agent first succeeds, before the first review round.

Agent review round numbering and `max_review_rounds` apply to agent review rounds only. When a manual feedback round re-runs the review gate in the same `/implement` run, it continues the same run's loop: next agent round number, the same revisions-used-in-this-run budget and the same cap and escalation behaviour. Manual feedback rounds neither consume nor reset `max_review_rounds`.

## Manual Review Gate

When an enabled step sets `manual_review: true`, run the manual gate after the step's agent succeeds and, when the step declares `review`, after the review gate passes. The manual gate never replaces an agent review gate. Only `/implement` enforces it; direct stage commands ignore `manual_review`. `manual_review` on a disabled step has no effect.

For a step whose agent supports a propose/apply split (a `submit` step, or any step whose agent body defines a `propose` and an `apply` mode), the manual gate is a **pre-action** gate: the approval happens before the action is applied, not after the agent succeeds. In this variant:
- Spawn the agent in `Mode: propose` to inspect the state and return a structured proposal without pushing, creating pull requests or changing anything.
- Present the proposal to the user per point 1 below (for `submit`, each target repository's base branch beside the pull request title and body), and ask to approve, give feedback or correct the base branch. Record any corrected base branch in the approved proposal passed to `Mode: apply`.
- Log manual rounds with the same format and round numbering as below (title `Review: {issue_id} - {step} (manual round {N})`, `Step: {step}`, `Manual Round: {N}`).
- On approval, log the round, then spawn the agent in `Mode: apply` with the approved proposal and continue to the next enabled step.
- On feedback, log the round, route the feedback to the agent in `Mode: propose`, present the revised proposal and re-prompt at manual round `N + 1`. The step is statusless in the default flow, so no status changes and no `needs-revision` is set.
- When `manual_review` is false for a propose/apply step, `/implement` spawns the agent once to propose internally and apply without pausing.
- Direct `/submit` always uses the pre-action approval flow (propose, show the base branch, title and message, wait for approval or a base-branch correction, then apply) regardless of `manual_review`.

1. **Prompt**. The gate is a synchronous user interaction inside the `/implement` run: the run stays alive and waits for the user's response. Present the step, a concise summary of the final output and artifacts, and ask the user to approve or give feedback. This is a blocking user interaction, not an auto-answerable question; it is never auto-answered and is not counted by `max_auto_answers_per_step` (see "Question Handling Policy").
2. **Round numbering**. Manual round `N` starts at 1, or at the latest manual round for that step + 1 when prior manual gate documents exist. Manual round numbering counts only manual rounds and is independent from agent review round numbering.
3. **Logging**. When `workflow.log_review_documents` is true, log every manual round (feedback and approval) as a `Review:` output using the PM skill's Creating Documents section (append-only), with:
   - Title: `Review: {issue_id} - {step} (manual round {N})`
   - Header block at the start of the body:
     ```markdown
     - Manual Review: yes
     - Verdict: approval|feedback
     - Step: {step}
     - Manual Round: {N}

     ### Findings
     1. [User feedback verbatim — required when Verdict is feedback; `None` for approval]
     ```
   - Local convenience copy: `thoughts/reviews/{issue_id}_{step}_manual_round{N}_review.md`.
   When `workflow.log_review_documents` is false, post no document and write no local copy.
4. **On approval**. Log the round with `Verdict: approval` and `None` findings. If the step has a completion status (`review.status` else `status`), set it now per "Setting Status" (PM Label Preservation Protocol). For a statusless step change no status. Continue with the next enabled step whose condition is not clearly false per "Step Conditions", or complete the flow when none remains.
5. **On feedback**. Log the round with `Verdict: feedback` and the user's feedback verbatim. If the step has a status, set `status:needs-revision` using the PM skill's Label Preservation Protocol. Send the feedback to the producing agent (the step's `agent`): resume its session if available in this run, otherwise spawn it fresh with the findings and the instruction "revise your previous {document type} document" (for code: "fix the findings in your previous implementation"). After the producing agent succeeds:
   - for a two-stage step (`review.status` present), set the step's `status` again;
   - if the step declares `review`, re-run the agent review gate against the revised output as a normal next agent round (continuing agent round numbering and the existing `max_review_rounds` cap and escalation behaviour);
   - then prompt the user again at manual round `N + 1`.
6. **Capping**. The manual feedback cycle has no cap; repeat until the user explicitly approves. `max_review_rounds` governs agent review rounds only and is neither consumed nor reset by manual feedback rounds.
7. **No persisted state**. While waiting for the user, the previous or intermediate status stays; there is no waiting status label. If the run ends while waiting, normal status-driven resume re-runs the step/review gate and prompts the user again.
8. **Statusless steps**. For a statusless step (for example `prepare`, `commit` or `submit`), approval continues or completes the flow without changing status; feedback changes no status, is logged (when enabled), is routed to the step's agent, and the orchestrator prompts the user again.

## Resuming From needs-revision

- Fetch the latest `Review:` document. Classify it as manual when its title ends `(manual round N)` or its header has `Manual Review: yes`; otherwise it is an agent review document. Read `Step`, `Manual Round` (manual) or `Round` (agent review), and the findings from its header and body.
- If it is a manual gate document: read `Step` and `Manual Round`, then re-run that step's manual gate on the current output at manual round `Manual Round + 1` — prompt the user again instead of immediately running the producing agent or the agent review gate. Approval sets the deferred completion status per the Status Model; new feedback follows the normal Manual Review Gate loop (log, set `needs-revision` when the step has a status, send feedback to the producing agent, re-run agent review when declared, re-prompt).
- If it is an agent review document: re-review first. Run that step's review gate at round `Round + 1` against the current output, because the user may have addressed the findings manually after the escalation. Count agent rounds from agent review documents only. Only when that round returns `revise` are findings sent to the producing agent (fresh spawn, with the new round's findings), following the normal Review Gate loop.
- The revision budget (`max_review_rounds`) resets for each `/implement` run. Round numbering continues from the existing `Review:` documents of the same kind (agent review or manual).
- If there is no `Review:` document (for example, `log_review_documents: false`), escalate asking which reviewed step to revise. The options are the enabled steps that declare `review` or set `manual_review: true`; the recommended default is the first of them after the furthest completed status. A chosen manually gated step runs its manual gate at round 1.
- Conditions are forward-only and are not evaluated when resuming from `needs-revision`; dispatch routes to the step named in the latest `Review:` document as above. After that step completes and its gates pass, forward dispatch applies "Step Conditions" to subsequent steps.

## Setting Status

- Stage agents never set status. The orchestrator sets it after each successful step, review verdict and revision, as defined in the Status Model and the Review Gate.
- Use the PM skill's Label Preservation Protocol, and make sure the new status label exists first, because custom statuses and `needs-revision` may not exist yet. Apply the PM skill's Ensure-Label-Exists Protocol where it defines one (GitHub and Jira); Linear's protocol includes the check.
- Before setting status after any step, re-read the issue labels. If the status is now `decomposed` (for example, the ticket step decomposed the issue), stop with the decomposed message and set nothing.
- Stage agents called directly (`/ticket`, `/research`, `/plan`, `/prepare`, `/execute`, `/document`, `/review`, `/commit`, `/submit`) do not change status.

## Question Handling Policy

When a workflow agent asks a question:

- Read the agent's freeform output for question indicators.
- First apply orchestrator strategy from `.workbench/settings.yml`.
- Auto-answer only when confidence is high and the question is non-critical.
- Use the issue context as the source for auto-answers, and fetch more from the PM tool if it isn't covered. Newer documents and the user's own messages take precedence over the snapshot; re-read the relevant document when it has changed since the build.
- Keep auto-answers minimal, scoped and extensible.
- Escalate to the user when the question is blocking, critical, or high-impact.
- Ask one targeted escalation question at a time.
- Provide concise options with each escalation.
- Include an explicit `Recommended default:` label with every escalation.
- Accept freeform overrides only when unambiguous and safe.
- If freeform is ambiguous or unsafe, re-prompt with one targeted question plus concise options and recommended default.
- Freeform overrides must never change workflow order, status-transition semantics, or review-loop semantics.
- Bound auto-answers by `max_auto_answers_per_step` from settings.
- The Manual Review Gate prompt is a blocking user interaction outside this policy: it is never auto-answered and is not counted by `max_auto_answers_per_step`.
- Record every auto-answer and escalation in the run notes for the final summary.

Critical/high-impact examples:

- Scope expansion beyond ticket boundaries
- Security, privacy, billing, or data migration decisions
- Destructive or irreversible operations
- Conflicting requirements with no safe default

## Stop Conditions

Stop immediately when any of the following occurs:

- Workflow validation fails
- A workflow agent returns `failed`
- A blocking question is escalated and cannot be resolved
- `status-ticket` is `decomposed` (terminal — issue has been split into sub-issues; list the sub-issues and run `/implement` on individual sub-issues instead)
- `status-ticket` validation fails (multiple values or invalid value)
- Stop-step validation fails (unknown step, or requested step is earlier than current progression)
- The Issue Context Build fails (see "Issue Context Build")
- A review verdict is `escalate`
- A review requests revision after `max_review_rounds` revisions in this run
- Moving the session to the prepared worktree fails (report the worktree path, the branch and the move failure, and stop)

There is no new stop condition for manual rounds: a producing agent that returns `failed`, or a blocking question that cannot be resolved, during a manual feedback round stops per the rules above. Skipping a step whose condition is clearly false per "Step Conditions" is normal dispatch, not a stop condition.

Failure reporting detail:

- On `failed`: stop immediately and show the failing step, concise reason and safe diagnostic summary.
- On unresolved `blocked`: stop immediately and report the pending decision.
- On Issue Context Build failure: stop immediately and report the concise reason and safe diagnostic summary (see "Issue Context Build").
- Review escalation stops as for `blocked`.
- Never run subsequent agents after a stop condition.

Do not continue to subsequent steps after a stop condition.

## Completion Contract

A successful orchestrator run includes:

- All required remaining steps ran or were skipped per "Step Conditions" in order from computed start point
- Per-step status updates were shown
- Resume behaviour is always status-driven from PM labels, not local files
- Final summary includes `Report Version: v1`
- Final summary includes `Report Status: Complete|Partial`
- Partial runs include `Final Stop Reason: <reason>`
- Final summary includes:
  - Issue ID
  - Start status and computed entry step
  - Steps attempted or skipped in order
  - Outcome per step (`success`/`blocked`/`failed`/`skipped`)
  - Per-step summary of what happened, questions asked, answers provided, documents and artifacts created, manual gate rounds and verdicts where present, and runtime if known; for skipped steps, state the skip and that the condition was not satisfied
  - The worktree path, the branches used (per repository), the prepared project submodules where applicable, and any pull request URLs; mention the Prepare Branch Check outcome (including already being on the issue branch) and statusless step outcomes
  - `Workflow outcome: completed or first failure/blocker`
- Final summary includes notable artifacts created by agents
- A new `Implementation Report:` output is saved on every run with title `Implementation Report: <ISSUE_ID> - YYYY-MM-DDTHH-MM-SSZ`
- Output content is the full human-readable markdown implementation report

Reporting aggregates:

- Include each attempted or skipped workflow step in the report.
- Step active runtime is best effort from orchestration timing.
- Workflow active runtime is the sum of known step active runtimes.
- Cost data is omitted unless agent metadata exposes it.
- Prefer concise per-step summaries over raw agent output.

Report output detail: on every run, save the report as a new output using the PM skill's Creating Documents section, with the title above and the full markdown report as content. Never overwrite an earlier report; add a new `Implementation Report:` output for each `/implement` run.

## Maintenance Guidance

To change workflow behavior:

1. For one project, change the `workflow` section in `.workbench/settings.yml`.
2. For the shipped default, change the Default Flow block in this file, then update `DEFAULT_WORKFLOW` in `packages/workbench-cli/src/utils/config.ts` to match; the drift tests in `packages/workbench-cli/src/__tests__/workflow.test.ts` enforce parity. Update `.workbench/settings.yml` too, keeping only this repository's `document` step and documentation-only `execute` condition on top of the default. Keep its statuses aligned with the PM status lifecycle. Every enabled step must state its status explicitly (`status` string or `null`, or `review.status`); statusless steps (`prepare`, `commit`, `submit` in the default flow) state `status: null`. Disabled steps may omit `status`.
3. Keep `/implement` command wrappers generic: no step names, no status lists, no sequence outside this skill.
4. Context-gathering logic lives only in the `issue-context` skill and orchestration logic only in this skill.
