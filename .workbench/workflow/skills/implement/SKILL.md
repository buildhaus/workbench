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

## Workflow Resolution

1. Read the `workflow` key from `.workbench/settings.yml`. The shipped settings file contains the default flow, which can be edited in place.
2. If the key is absent, use the Default Flow below. Deleting only part of the section is not merged with the Default Flow; the remaining configuration is resolved and Flow Validation applies.
3. Apply field defaults: `max_review_rounds: 2`, `log_review_documents: true`, `judge: none`, and for every step `enabled: true`, and `review.agent: reviewer` when `review` is present.

The result is the **resolved flow**: the ordered list of steps. Each workflow step runs in a dedicated subagent.

### Default Flow

This is the canonical default. It reproduces the classic flow `ticket -> research -> plan -> execute -> review -> commit` and is mirrored in the shipped `.workbench/settings.yml` and `DEFAULT_WORKFLOW` in `packages/workbench-cli/src/utils/config.ts`.

<!-- workbench:default-workflow:start -->
```yaml
max_review_rounds: 2
log_review_documents: true
judge: none
steps:
  - name: ticket
    agent: ticketer
    enabled: true
    status: open
  - name: research
    agent: researcher
    enabled: true
    status: researched
  - name: plan
    agent: planner
    enabled: true
    status: planned
  - name: execute
    agent: executer
    enabled: true
    status: implemented
    review:
      agent: reviewer
      rubric: code
      status: reviewed
  - name: commit
    agent: committer
    enabled: true
```
<!-- workbench:default-workflow:end -->

### Custom Agents

Any `agent` (or `review.agent`) value resolves to `.workbench/workflow/agents/{agent}.body.md`. A custom agent can replace a shipped one without editing the shipped body files. If a referenced body file is missing, stop with a flow validation failure before dispatch.

## Flow Validation

Validate the resolved flow before any dispatch. Hard-stop when any of the following holds:

- step names are not unique
- statuses (every `status` and `review.status` across all configured steps) are not unique
- any status equals `needs-revision` or `decomposed`
- any enabled step other than the last lacks a completion status
- no step is enabled
- a step declares `review` without `review.rubric`
- a referenced agent body file does not exist

On failure, stop with:

```text
Workflow validation failed
- Reason: <one line per failed rule>
- Remediation: fix the `workflow` section in .workbench/settings.yml, or remove it to use the default flow
```

## Status Model

- A step's **completion status** is `review.status` when present, otherwise `status`.
- `status` is set when the step's agent succeeds, unless the step has a review gate without `review.status`. In that case `status` is deferred and set only when the review passes.
- `review.status` (optional) is set when the review passes.
- `needs-revision` is set by the orchestrator when a review requests changes. It is valid at any point in the flow.
- **Allowed status values** are every `status` and `review.status` in the configured steps (including disabled steps), plus `needs-revision` and `decomposed`.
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
| none (no status label) | first enabled step |
| `decomposed` | none. Hard-stop: the issue has been split into sub-issues. Run `/implement` on individual sub-issues instead. |
| `needs-revision` | the step named in the latest `Review:` document (see "Resuming From needs-revision") |
| `status` of a step that also declares `review.status` | that step's review gate |
| completion status of step X | the next enabled step after X |

- Disabled steps are skipped, but their statuses remain valid dispatch inputs.
- Terminal: when no enabled step remains after the current status (the completion status of the last enabled step, or of a step after which no enabled steps remain), there is nothing to do. Report and stop.
- The last enabled step is terminal for the orchestrator flow; with the default flow that is `commit`.

## Stop-Step

- A valid `stop_step` is the name of an enabled step, or the alias `review`.
- The alias `review` resolves to the first enabled step that declares `review.status`, provided no step is literally named `review`.
- The run stops at the point where the named step's `status` is set (or, for the last step without a status, after it completes). For the alias, the run stops where that step's `review.status` is set.
- Progression is the ordered list of status points in the resolved flow (each step's `status`, then its `review.status` when present). When the current status is `needs-revision`, the current status point is the one just before the revised step's stop point: the step's `status` when the latest `Review:` document's `Step` declares `review.status`, otherwise the status point before that step. Stopping at the revised step itself is therefore allowed. Without a `Review:` document, use the step chosen in the "Resuming From needs-revision" escalation. If the requested stop point is at or before the current status point, it is earlier than current progression and must fail fast with:

```text
Stop-step validation failed
- Current status: <status-ticket>
- Requested step: <normalized_stop_step>
- Reason: requested step is earlier than current progression | unknown step
- Allowed: <enabled step names, plus `review` when the alias applies>
- Next valid step: <computed_next_step>
```

With the default flow, `/implement N execute` stops after `implemented` (before review), and `/implement N review` stops after `reviewed`.

## Run Contract Per Step

For each step, the orchestrator must:

1. Announce step start to the user.
2. Spawn the step's `agent` (or the review agent for a review gate), with a prompt containing the issue ID. Dispatch mechanics (tool, parameters, and how the spawned agent is identified) are harness-specific and live in each harness's command definition.
3. Read the agent's freeform text output.
4. If questions are present in the output, handle them per the question handling policy, then resume the same agent session.
5. Infer outcome as one of:
   - `success` - agent completed without unresolved blockers
   - `blocked` - agent needs a blocking/critical decision that cannot be resolved automatically
   - `failed` - agent errored or could not complete
6. On `success`, set status per "Setting Status", and run the step's review gate when it declares `review`.
7. Never expose raw agent output that contains internal tool calls or debugging.
8. Record artifacts mentioned by the agent, questions asked, answers given, and runtime where available.
9. Announce step completion state.

## Review Gate

When a step declares `review`, run its review gate after the step's agent succeeds. The producing agent is the step's `agent`.

1. Round `N` starts at 1, or at the latest round + 1 when resuming from `needs-revision`.
2. Spawn `review.agent` with a prompt containing the issue ID and:
   - `Step: {step.name}`
   - `Rubric: {review.rubric}` (always required, so the reviewer never falls back to its `code` default)
   - `Round: {N}`
   - `Post review document: yes|no` (from `log_review_documents`)
3. Parse the reviewer's header block (`Verdict`, `Step`, `Round`). A missing or invalid header means the review step `failed`.
   - 3a. **Jev judge** — only when `workflow.judge` is `jev` **and** the rubric (`.workbench/workflow/rubrics/{rubric}.yml`) has a `jev` block:
     - write the reviewer's report to a temp file; for rubrics whose `target` is not `code`, also write the reviewed document to a temp file
     - for rubrics whose `target` is not `code`, also write what the document is checked against, so Jev can judge coverage: the latest `Ticket:` document (or the issue description when none exists); for target `Ticket`, the issue description
     - from the repository root (rubric paths are relative to it), first check that `workbench` is on PATH (`command -v workbench`) and that `TYPESAFE_API_KEY` is set; if either is missing, the review step `failed` with a message naming what is missing
     - run `workbench judge --rubric {rubric} --state {files…} --json` from the repository root
     - map the exit code: `0` → `pass`, `10` → `revise`, `20` → `escalate`, `1` → the review step `failed` with the stderr message
     - the judge verdict replaces the reviewer's verdict
     - if the judge says `revise` but the reviewer listed no findings, use the low-scoring question answers as the findings
     - record the judge score and confidence in the run report
   - When `judge` is `none` or absent, never call the CLI; use the reviewer's verdict.
4. On `pass`: set the completion status, then continue to the next step.
5. On `revise` with revisions used in this run `< max_review_rounds`:
   - set `status:needs-revision`
   - send the findings to the producing agent: resume its session if it is still available in this run; otherwise spawn it fresh with the findings and the instruction "revise your previous {document type} document" (for code: "fix the findings in your previous implementation")
   - after the producing agent succeeds, set the step's `status` again when the step has `review.status` (two-stage step), then run round `N+1`
6. On `revise` at the cap, or on `escalate`: set `status:needs-revision` (it is not yet set when the first round escalates), then stop. Escalate to the user with the findings, the options (rerun `/implement` after addressing them / adjust manually), and a `Recommended default:`. Report Partial with `Final Stop Reason: review escalated at {step} round {N}`.

For a two-stage step (`review.status` present), the step's `status` is set when its agent first succeeds, before the first review round.

## Resuming From needs-revision

- Fetch the latest `Review:` document. Read `Step`, `Round` and the findings from its header and body.
- Re-review first: run that step's review gate at round `Round + 1` against the current output, because the user may have addressed the findings manually after the escalation. Only when that round returns `revise` are findings sent to the producing agent (fresh spawn, with the new round's findings), following the normal Review Gate loop.
- The revision budget (`max_review_rounds`) resets for each `/implement` run. Round numbering continues from the existing `Review:` documents.
- If there is no `Review:` document (for example, `log_review_documents: false`), escalate asking which reviewed step to revise. The options are the enabled steps with `review`; the recommended default is the first of them after the furthest completed status.

## Setting Status

- Stage agents never set status. The orchestrator sets it after each successful step, review verdict and revision, as defined in the Status Model and the Review Gate.
- Use the PM skill's Label Preservation Protocol, and make sure the new status label exists first, because custom statuses and `needs-revision` may not exist yet. For GitHub, apply its Ensure-Label-Exists Protocol; for Linear, the protocol includes the check.
- Before setting status after any step, re-read the issue labels. If the status is now `decomposed` (for example, the ticket step decomposed the issue), stop with the decomposed message and set nothing.
- Stage agents called directly (`/ticket`, `/research`, `/plan`, `/execute`, `/review`) do not change status.

## Question Handling Policy

When a workflow agent asks a question:

- Read the agent's freeform output for question indicators.
- First apply orchestrator strategy from `.workbench/settings.yml`.
- Auto-answer only when confidence is high and the question is non-critical.
- Escalate to the user when the question is blocking, critical, or high-impact.
- Ask one targeted escalation question at a time.
- Provide concise options with each escalation.
- Include an explicit `Recommended default:` label with every escalation.
- Accept freeform overrides only when unambiguous and safe.
- If freeform is ambiguous or unsafe, re-prompt with one targeted question plus concise options and recommended default.
- Freeform overrides must never change workflow order, status-transition semantics, or review-loop semantics.
- Bound auto-answers by `max_auto_answers_per_step` from settings.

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
- `status-ticket` is `decomposed` (terminal — issue has been split into sub-issues; run `/implement` on individual sub-issues instead)
- `status-ticket` validation fails (multiple values or invalid value)
- Stop-step validation fails (unknown step, or requested step is earlier than current progression)
- A review verdict is `escalate`
- A review requests revision after `max_review_rounds` revisions in this run

Do not continue to subsequent steps after a stop condition.

## Completion Contract

A successful orchestrator run includes:

- All required remaining steps ran in order from computed start point
- Per-step status updates were shown
- Final summary includes `Report Version: v1`
- Final summary includes `Report Status: Complete|Partial`
- Partial runs include `Final Stop Reason: <reason>`
- Final summary includes per-step outcomes and summaries, including review rounds and verdicts for reviewed steps
- Final summary includes notable artifacts created by agents
- A new PM document is created on every run with title `Implementation Report: <ISSUE_ID> - YYYY-MM-DDTHH-MM-SSZ`
- Document content is the full human-readable markdown implementation report

## Maintenance Guidance

To change workflow behavior:

1. For one project, change the `workflow` section in `.workbench/settings.yml`.
2. For the shipped default, change the Default Flow block in this file, then update `.workbench/settings.yml` and `DEFAULT_WORKFLOW` in `packages/workbench-cli/src/utils/config.ts` to match; the drift tests in `packages/workbench-cli/src/__tests__/workflow.test.ts` enforce parity. Keep its statuses aligned with the PM status lifecycle.
3. Keep `/implement` command wrappers generic: no step names, no status lists, no sequence outside this skill.
