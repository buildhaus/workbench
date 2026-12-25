---
title: Workflow steps
---

A workflow step is one stage in the pipeline `/implement` runs, each with its own agent. Steps are configured in the `workflow` section of `.workbench/settings.yml`. The default flow shipped with a workbench is five steps: `ticket → research → plan → execute` (with its review gate) `→ commit`. See [The workflow](/workbench/using-it/workflow/) for the flow, statuses, resuming and gate behaviour, and [Agents](/workbench/using-it/agents/) for detail on each agent.

This page is the configuration procedure for a workbench's workflow: editing `workflow.steps`, the step fields and defaults, adding, removing, reordering and disabling steps, custom agents, step conditions, manual review, switching on the documentation step and writing its instructions, and flow validation. For adjacent material, see [The workflow](/workbench/using-it/workflow/), [Agents](/workbench/using-it/agents/), [Review gates and rubrics](/workbench/configuring-it/review-gates-and-rubrics/), [Jev quality gate](/workbench/configuring-it/jev-quality-gate/), [`settings.yml`](/workbench/reference/settings-yml/), [Slash commands](/workbench/using-it/slash-commands/), [Installation](/workbench/start-here/installation/), [What is Workbench](/workbench/start-here/what-is-workbench/) and [Syncing updates](/workbench/using-it/syncing-updates/).

Workflow step agents never change status. Only `/implement` sets status labels, evaluates step conditions, enforces `manual_review` and runs review and manual gates; direct stage commands produce the same documents and local copies without changing status. The user-invoked `/revert` restores or removes the status label only as part of a confirmed revert. See [The workflow](/workbench/using-it/workflow/) and [Agents](/workbench/using-it/agents/).

## How the workflow is defined

The `workflow` section lives in `.workbench/settings.yml`. `workflow.steps` is the ordered list of steps; `max_review_rounds`, `log_review_documents` and `judge` are workflow-level settings. See [Review gates and rubrics](/workbench/configuring-it/review-gates-and-rubrics/) and [Jev quality gate](/workbench/configuring-it/jev-quality-gate/) for what they control, and [`settings.yml`](/workbench/reference/settings-yml/) for their full reference, schema and defaults.

- **Editing in place** — the `workflow` key in `.workbench/settings.yml` is the intended customisation point.
- **Absent section** — when the entire `workflow` section is absent, the built-in default flow applies; deleting the section restores it. The built-in default is mirrored in `DEFAULT_WORKFLOW` in `packages/workbench-cli/src/utils/config.ts` and in the implement skill.
- **Partial section** — a partial `workflow` section is not merged with the default flow. The remaining configuration is resolved and flow validation applies (see Flow validation).
- **Defaults when omitted** — `max_review_rounds: 2`, `log_review_documents: true` and `judge: none`; for every step `enabled: true` and `manual_review: false`; `condition` defaults to empty; `review.agent` defaults to `reviewer` when `review` is present.

The default five-step flow is:

```yaml
workflow:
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
```

This repository's shipped `.workbench/settings.yml` starts from the default flow and adds a `document` step and a documentation-only `execute` condition, both covered later on this page. A new workbench created by `workbench init` has those additions removed and starts with the default five-step flow; see [Installation](/workbench/start-here/installation/).

## Step fields at a glance

Every field in the settings schema for a step:

| Field | Required | Default | What it controls |
|---|---|---|---|
| `name` | Yes | — | Unique step name; also accepted as the `/implement` stop-step. Must match `^[a-z][a-z0-9-]*$`. |
| `agent` | Yes | — | Agent body name; resolves to `.workbench/workflow/agents/{agent}.body.md`. Must match `^[a-z][a-z0-9-]*$`. |
| `enabled` | No | `true` | When `false`, `/implement` skips the step; its status stays valid. |
| `manual_review` | No | `false` | When `true`, `/implement` pauses for approval after the step (and its review gate when declared); ignored by direct stage commands; no effect on disabled steps. |
| `condition` | No | `""` | Freeform natural-language condition evaluated by `/implement` at forward dispatch; empty or whitespace means unconditional; fail-open; ignored by direct stage commands and on disabled steps. |
| `instructions` | No | — | Repository-relative path to a file of repository-specific instructions passed to the step's agent and its review gate; the file must exist; the `documenter` also resolves it when run directly. |
| `status` | No | — | Status set when the step succeeds. Must match `^[a-z][a-z0-9-]*$`, must not be `needs-revision` or `decomposed`, and must be unique across configured steps. |
| `review` | No | — | Review gate object run after the step succeeds. |
| `review.agent` | No | `reviewer` | Agent body name of the review agent; must match `^[a-z][a-z0-9-]*$`. |
| `review.rubric` | Yes (when `review` is present) | — | Rubric name, resolving to `.workbench/workflow/rubrics/{rubric}.yml`; required in both the schema and flow validation. |
| `review.status` | No | — | Status set when the review passes. Same pattern, reserved-status and uniqueness rules as `status`. |

A step's **completion status** is `review.status` when present, otherwise `status`. Every enabled step except the last enabled step must have a completion status. See [The workflow](/workbench/using-it/workflow/) for how `status` and `review.status` behave on a two-stage step such as `execute`.

- **Names** — `name` and `agent` use the lowercase pattern `^[a-z][a-z0-9-]*$`, and step names must be unique.
- **Statuses** — all configured `status` and `review.status` values, across every step including disabled steps, must be unique and must not be `needs-revision` or `decomposed`.
- **Unknown keys** — rejected by the settings schema at `.workbench/schemas/settings.json`. See [`settings.yml`](/workbench/reference/settings-yml/) for the full key reference, schema and defaults.

## Changing the flow

Steps are data in `workflow.steps`: add, remove, reorder or disable entries to change the flow, with no orchestrator code change.

### Adding a step

Insert an entry in `workflow.steps` at the desired position. `name` and `agent` are required; supply a completion status (`status` or `review.status`) for every enabled step except the last enabled step. The agent body file `.workbench/workflow/agents/{agent}.body.md` must exist. Flow validation runs before any agent is dispatched, and a step's status becomes an allowed status value once configured.

This complete `workflow` section adds a `verify` step between `execute` and `commit`:

```yaml
workflow:
  max_review_rounds: 2
  log_review_documents: true
  judge: none
  steps:
    - name: ticket
      agent: ticketer
      status: open
    - name: research
      agent: researcher
      status: researched
    - name: plan
      agent: planner
      status: planned
    - name: execute
      agent: executer
      status: implemented
      review:
        agent: reviewer
        rubric: code
        status: reviewed
    - name: verify
      agent: verifier
      status: verified
      review:
        agent: reviewer
        rubric: code
        status: verify-reviewed
    - name: commit
      agent: committer
```

`verifier` is not a shipped agent — create `.workbench/workflow/agents/verifier.body.md` before enabling the step. The snippet is a complete `workflow` section because a partial section is not merged with the default and must pass flow validation. Omitting `enabled` and `manual_review` uses their defaults. For a fully shipped example that adds a step with `instructions` and a `docs` review gate, see Switching on the documentation step.

### Removing a step

Delete the entry from `workflow.steps`. The remaining flow must still pass flow validation — for example, every enabled step other than the last enabled step still has a completion status, and statuses stay unique.

Allowed status values are computed from the configured steps (including disabled steps) plus `needs-revision` and `decomposed`. An issue still carrying a removed step's status is no longer a valid starting point: `/implement` stops before dispatch with:

```text
Status-ticket validation failed
- Found: <values>
- Allowed: <computed allowed set>
- Reason: multiple values | invalid value
- Remediation: keep exactly one allowed value, or remove all to reset to start state
```

Reset the issue's status to an allowed value, or restore a step with that status. Neither removing nor disabling a step changes the issue's existing status label by itself. When the intent is only to skip a step, disable it instead (see Disabling a step). See [The workflow](/workbench/using-it/workflow/) for statuses and [GitHub Issues](/workbench/configuring-it/github-issues/) and [Linear](/workbench/configuring-it/linear/) for status labels.

### Reordering steps

The order of entries in `workflow.steps` is the execution order. Moving an entry changes the flow progression, the resume sequence and the order `/implement` dispatches enabled steps. The stop-step uses step names, so names stay stable; the `review` alias resolves to the first enabled step declaring `review.status`, so reordering can change its target.

Statuses are labels on the issue, not positions: progression is the ordered status points in the resolved flow (each step's `status`, then `review.status` when present), and `/implement` resumes from the current status label to the next enabled step after the step that produced it in the new order. Reorder with care on in-flight issues and keep the progression matching the issue's current status. See [The workflow](/workbench/using-it/workflow/) and [Reverting an issue](/workbench/using-it/reverting-an-issue/).

### Disabling a step

`enabled: false` skips the step without removing its configuration. Skipping means:

- **No agent** — the step's agent is not spawned.
- **No gates** — its review gate and `manual_review` gate do not run.
- **No condition** — its `condition` is ignored.
- **No status** — its status is not set.

Disabled steps are skipped by `/implement`, but their completion status remains a valid resume and dispatch input and stays in the allowed status set; dispatch from a disabled step's completion status proceeds to the next enabled step after it. A disabled step still counts for name and status uniqueness and reserved-status validation, and a disabled step is not a valid stop-step name (only an enabled step name or `review` is). `no step is enabled` is a flow validation failure. New workbenches have the documentation step removed by `workbench init`, not configured as `enabled: false`; to keep a configured step inactive, set `enabled: false`.

Disabling and removing differ: disabling keeps the step and its status valid so you can re-enable it later, while removing deletes it and its status from the allowed set. Neither changes the issue's existing status label by itself.

## Custom agents

A step's `agent` (and `review.agent` for a review gate) names a body file at `.workbench/workflow/agents/{agent}.body.md`. To replace a shipped agent, create a body file with a distinct name — for example `.workbench/workflow/agents/my-planner.body.md` — and point the step's `agent` at `my-planner`. This avoids editing shipped body files. A custom agent can also run a new step added to `workflow.steps`:

```yaml
- name: plan
  agent: my-planner
  status: planned
```

A custom agent needs only its body file for the workflow to resolve it. In OpenCode, `/implement` uses `.opencode/agent/{agent}.md` when that wrapper exists and otherwise the built-in general-purpose subagent, prompted to load the `workbench-context` skill and follow the body file. In Claude Code, workflow agents are spawned through the Agent tool with the body path in the prompt, and `CLAUDE.md` maps shipped agents and helpers. Add a wrapper under `.opencode/agent/` only when you need to change OpenCode permissions. See [Agents](/workbench/using-it/agents/) for custom-agent detail and dispatch behaviour.

Flow validation runs before any agent is dispatched, and a referenced agent body file (including a `review.agent`) that does not exist fails validation — see Flow validation.

The sync caveat: `.workbench/workflow` and `.opencode` are managed sync paths (`sync.paths`), so `workbench sync` merges source files over same-named local files. A custom file with a distinct name such as `my-planner.body.md` survives sync, while a custom file that reuses a shipped name can be overwritten. `.workbench/settings.yml` is not a sync path. See [Syncing updates](/workbench/using-it/syncing-updates/) and [Agents](/workbench/using-it/agents/).

## Step conditions

A step can carry an optional freeform natural-language `condition` on any step, including the first enabled step and the terminal last enabled step. Absent, empty or whitespace-only means the step is unconditional. Conditions on disabled steps are ignored and never evaluated.

- **Evaluated by `/implement`** — `/implement` evaluates conditions itself at forward dispatch time, before announcing or spawning the step's agent; no separate evaluator agent is used.
- **Context** — evaluation uses exactly the condition text, the issue title, the issue description, the issue labels and the latest `Ticket:` document where relevant. It falls back to the issue description when no `Ticket:` document exists, and does not fetch parent issues, sub-issues, `Research:` or `Plan:` documents.
- **Fail-open** — a step is skipped only when the condition is clearly not satisfied. If the condition is ambiguous, unevaluable or context is missing, the step runs and no escalation is raised.
- **Skip semantics** — skipping skips the entire step: no agent, no review gate, no manual gate and no status set. `/implement` announces the skip naming the step and stating its condition was not satisfied (`Skipping {step}: condition not satisfied.`), records the step as `skipped` in the run summary and `Implementation Report:`, and posts no skip comment or skip document on the issue.
- **Resuming** — conditions are not evaluated when resuming from `needs-revision`; that route goes to the step named in the latest `Review:` document, and once that step completes and its gates pass, forward dispatch resumes condition evaluation for subsequent steps. Direct stage commands ignore conditions. Previously skipped steps are not revisited on a later run.
- **Stop-step and `review` alias** — stop-step validation, progression and the `review` alias ignore conditions: a skipped step remains a valid named stop point, and `review` resolves to the first enabled step declaring `review.status` regardless of its condition. When progression reaches a skipped stop point, the run ends after the prior executed step. When every remaining enabled step is skipped, the run finishes as Complete with nothing more to run — a no-op Complete finish, not an error.

This repository's `execute` step uses a documentation-only condition:

```yaml
- name: execute
  agent: executer
  condition: >-
    the issue requires code, configuration, workflow or script changes, not
    documentation only
  status: implemented
  review:
    agent: reviewer
    rubric: code
    status: reviewed
```

A documentation-only issue skips `execute` and continues to the next enabled step — in this repository `document`, and in a new workbench `commit`. The condition is part of the Workbench repository's own settings and is removed from new workbenches by `workbench init`.

Conditions differ from the other fields: they are natural-language and fail open, are evaluated only by `/implement` at forward dispatch and make a step conditional per issue; `enabled` is static configuration; `manual_review` pauses for a human; and review gates run the reviewer against a rubric. See [Review gates and rubrics](/workbench/configuring-it/review-gates-and-rubrics/) for gates.

## Manual review

`manual_review: true` is optional on any step and defaults to `false`. It is allowed on any step including steps without a review gate and the final `commit` step, and has no effect on disabled steps. Direct stage commands (`/ticket`, `/plan`, `/execute`, `/document`, `/commit` and the others) ignore it; only `/implement` enforces it.

- **Order** — step agent → agent review gate when declared → manual prompt. When a step declares `review`, the manual prompt runs after the review gate passes; a manual gate never replaces an agent review gate.
- **The prompt** — a synchronous, blocking user interaction inside the `/implement` run. The run stays alive and waits while you approve the step's final output or give feedback. It presents the step, a concise summary of the final output and artefacts, and asks you to approve or give feedback; the prompt is never auto-answered and is not counted by `max_auto_answers_per_step`. There is no waiting status label: the previous or intermediate status stays in place while waiting.
- **On approval** — `/implement` sets the step's deferred completion status (`review.status` when present, otherwise `status`) and continues with the next enabled step whose condition is not clearly false, or completes the flow when none remains. A step without a status such as `commit` continues or completes without changing status.
- **On feedback** — `/implement` sets `status:needs-revision` when the step has a status, sends the feedback to the agent that produced the step's output, re-runs the step's agent review gate when it declares one as the next agent round with the existing `max_review_rounds` cap, and prompts you again at the next manual round. The manual feedback loop has no cap and repeats until you explicitly approve; `max_review_rounds` caps agent review rounds only and is neither consumed nor reset by manual feedback rounds.
- **Logging** — when `log_review_documents` is true (the default), each manual round (feedback and approval) is saved as a `Review:` document titled `Review: {issue_id} - {step} (manual round {N})`, with a header block at the start of the body and the findings section holding your feedback verbatim or `None` for approval.
- **Resuming** — resuming after `status:needs-revision` when the latest `Review:` document is a manual gate document re-prompts you for the manually gated step at the next manual round instead of resending old findings to the producing agent.
- **Statusless steps** — a statusless step such as `commit` can be gated too: no status changes, and feedback goes to the committer.

A manual round's document header starts with:

```text
- Manual Review: yes
- Verdict: approval|feedback
- Step: {step}
- Manual Round: {N}
```

The verdict is `approval` or `feedback`. Manual documents are distinguishable from agent review documents, which use `(round {round})`. When `log_review_documents` is false, no document is posted. See [Review gates and rubrics](/workbench/configuring-it/review-gates-and-rubrics/) for logging details.

Status deferral depends on the step's shape:

- **Two-stage step (`review.status` present)** — `status` is set on agent success and `review.status` is deferred until approval. After a manual-feedback producer revision succeeds, `status` is set again before re-running agent review.
- **Status-only step** — its `status` is deferred until approval; nothing is set on agent success, and the status stays `needs-revision` while re-prompting until approval.
- **Review gate without `review.status`** — `status` stays deferred past the agent review and is further deferred until approval.
- **Statusless step** — no status changes at all, including no `needs-revision` on manual feedback.

The setting can be placed on any step; this example gates `plan`:

```yaml
- name: plan
  agent: planner
  enabled: true
  manual_review: true
  status: planned
```

See [Review gates and rubrics](/workbench/configuring-it/review-gates-and-rubrics/) for the agent review gate loop, `max_review_rounds`, logging details and rubrics.

## Switching on the documentation step

The documentation step is optional and off by default in new workbenches created by `workbench init`. The `documenter` agent body (`.workbench/workflow/agents/documenter.body.md`), the `/document` command and the `docs` rubric (`.workbench/workflow/rubrics/docs.yml`, `name: docs`, `target: docs`) remain available in every workbench, including those created by `workbench init`; the step must be switched on in `.workbench/settings.yml` to run as a step, and can also be run directly with `/document`. `workbench init` removes `docs/`, the documentation step and the documentation-only `execute` condition from the new workbench's `.workbench/settings.yml`. See [Installation](/workbench/start-here/installation/) and [What is Workbench](/workbench/start-here/what-is-workbench/) for the cleanup, and [Slash commands](/workbench/using-it/slash-commands/) and [Agents](/workbench/using-it/agents/) for `/document` and the documenter.

Add a `document` step — recommended after `execute` and before `commit`, so code and documentation changes land in the same pull request. This is the Workbench repository's shipped `workflow` section with the `document` step in place:

```yaml
workflow:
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
    - name: execute
      agent: executer
      enabled: true
      manual_review: false
      status: implemented
      review:
        agent: reviewer
        rubric: code
        status: reviewed
    - name: document
      agent: documenter
      enabled: true
      manual_review: false
      instructions: docs/documentation-instructions.md
      status: documented
      review:
        agent: reviewer
        rubric: docs
        status: docs-reviewed
    - name: commit
      agent: committer
      enabled: true
      manual_review: false
```

The example adds the statuses `documented` and `docs-reviewed`: statuses are configured workflow values that must be unique across steps and must not be `needs-revision` or `decomposed`. See [The workflow](/workbench/using-it/workflow/) and [GitHub Issues](/workbench/configuring-it/github-issues/) and [Linear](/workbench/configuring-it/linear/) for status labels.

The `instructions` field is a repository-relative path to a file of repository-specific instructions, passed to the step's agent and its review gate; the `documenter` also resolves it when run directly. Flow validation requires the referenced file to exist, so create it before enabling the step. If a configured instructions file cannot be read at run time, the documenter stops and reports `failed` naming the path; omitting `instructions` is not a failure. A new workbench created by `workbench init` has `docs/` removed, so an adopter enabling the step must create their own instructions file, or omit `instructions`.

Store the instructions at a path that `workbench sync` does not overwrite — for example `docs/` (excluded from `sync.paths`) or another non-synced location. Storing it inside a managed sync path such as `.workbench/workflow` or `.opencode` risks overwrite by `workbench sync` (see the sync caveat in Custom agents). See [Syncing updates](/workbench/using-it/syncing-updates/) for `sync.paths` and what is safe to customise.

What to put in the instructions file, using the Workbench repository's own `docs/documentation-instructions.md` as a model:

- **Audience and scope** — who reads the documentation, and what is user documentation rather than contributor documentation.
- **Where documentation lives** — page structure and navigation, for example grouped sidebar sections and where new pages are registered.
- **Tone and language** — for example clear, direct prose and Australian English.
- **What counts as a user-facing change** — changes that need a documentation update (CLI commands, flags and prompts; workflow steps, statuses, settings keys, defaults and schema; agents and slash commands and their inputs or behaviour; supported project management tools; installation, prerequisites and upgrade behaviour; observable behaviour changes) and changes that do not (internal refactors, tests, CI configuration and build tooling alone).
- **Version notes** — describe the current `main` behaviour; avoid stating a specific version number unless the released version already shows the behaviour.
- **Placeholders and link checking** — how to handle unfinished pages, that internal links must resolve, and the verification command to run (for example a documentation build that validates internal links, such as `cd docs && npm run build`).

The documentation agent works from the ticket, plan, execution notes and actual changes, and may validly report `Nothing to update`. See [Agents](/workbench/using-it/agents/) and [Slash commands](/workbench/using-it/slash-commands/) for detail.

A documentation-only issue can skip the code `execute` step via its condition, as this repository does — see Step conditions; the condition is not present in new workbenches by default.

## Flow validation and common problems

### Flow validation

Flow validation runs before any agent is dispatched. A flow is valid when:

- step names are unique;
- statuses — every `status` and `review.status` across all configured steps, including disabled steps — are unique;
- no status is `needs-revision` or `decomposed`;
- every enabled step other than the last enabled step has a completion status (`status` or `review.status`);
- at least one step is enabled;
- a step declaring `review` also declares `review.rubric`;
- every referenced agent body file exists (step `agent` and review `review.agent`);
- every step's declared `instructions` file exists.

Flow validation does not check that a `review.rubric` file exists; the reviewer handles a missing rubric file. On failure, `/implement` stops before any dispatch and reports:

```text
Workflow validation failed
- Reason: <one line per failed rule>
- Remediation: fix the `workflow` section in .workbench/settings.yml, or remove it to use the default flow
```

Flow validation happens inside `/implement`; there is no CLI workflow-validation command. The settings schema lives at `.workbench/schemas/settings.json`; see [`settings.yml`](/workbench/reference/settings-yml/) for the full key reference, schema and defaults.

### Common problems

Common configuration problems and what to do:

| Message | Cause | What to do |
|---|---|---|
| `Workflow validation failed` | Step names are not unique (step-name rule) | Rename the steps uniquely. |
| `Workflow validation failed` | Statuses are not unique across configured steps, including disabled steps (status-uniqueness rule) | Assign distinct status values. |
| `Workflow validation failed` | `needs-revision` or `decomposed` is used as `status` or `review.status` (reserved-status rule) | Choose a different status value. |
| `Workflow validation failed` | An enabled step other than the last enabled step has no completion status (completion-status rule) | Add `status` or `review.status` to the step. |
| `Workflow validation failed` | No step is enabled (enabled-step rule) | Set `enabled: true` on at least one step or remove the `enabled: false` overrides. |
| `Workflow validation failed` | A review gate has no `review.rubric` (rubric rule; the schema also requires `review.rubric`) | Add `review.rubric` to the gate. |
| `Workflow validation failed` | A referenced agent body file does not exist (body-exists rule; also applies to `review.agent`) | Create `.workbench/workflow/agents/{agent}.body.md`. |
| `Workflow validation failed` | A step's declared `instructions` file does not exist (instructions-exists rule) | Create the repository-relative file or fix the path. |
| `Workflow validation failed` or a schema error | The `workflow` section is malformed or partial — a partial section is not merged with the default and must pass flow validation, and the schema requires `steps` and rejects unknown keys | Remove the section to use the default flow, or complete it correctly. |
| `Status-ticket validation failed` | An issue status is no longer in the allowed set after a step was removed (reason: `invalid value`) | Reset the issue's status to an allowed value, or restore a step with that status. |
| Documentation step not running | Off by default in new workbenches (removed by `workbench init`) or set `enabled: false` | Add the `document` step or set `enabled: true`, and create the instructions file. |

For general problems see [Troubleshooting](/workbench/reference/troubleshooting/); for rubric problems see [Review gates and rubrics](/workbench/configuring-it/review-gates-and-rubrics/).

## Related pages

- [The workflow](/workbench/using-it/workflow/) — how the flow, status model, resume and gates work.
- [Slash commands](/workbench/using-it/slash-commands/) — command arguments, options and examples.
- [Agents](/workbench/using-it/agents/) — the agent behind each step, and custom-agent detail.
- [Your first issue](/workbench/start-here/first-issue/) — a worked walkthrough of the default workflow.
- [Reverting an issue](/workbench/using-it/reverting-an-issue/) — rolling an issue back with `/revert`.
- [Syncing updates](/workbench/using-it/syncing-updates/) — keeping a workbench in step with its source.
- [Review gates and rubrics](/workbench/configuring-it/review-gates-and-rubrics/) — configuring review gates and rubrics.
- [Jev quality gate](/workbench/configuring-it/jev-quality-gate/) — the optional judge for reviews.
- [GitHub Issues](/workbench/configuring-it/github-issues/) — GitHub Issues setup and status labels.
- [Linear](/workbench/configuring-it/linear/) — Linear setup and status labels.
- [`settings.yml`](/workbench/reference/settings-yml/) — the settings file reference.
- [CLI commands](/workbench/reference/cli-commands/) — the `workbench` CLI reference.
- [Troubleshooting](/workbench/reference/troubleshooting/) — common problems and fixes.
- [Installation](/workbench/start-here/installation/) — installing Workbench.
