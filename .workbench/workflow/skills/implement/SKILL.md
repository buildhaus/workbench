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

1. Read the `workflow` key from `.workbench/settings.yml`.
2. If it is absent, use the Default Flow below.
3. Apply field defaults to every step: `enabled: true`, and `review.agent: reviewer` when `review` is present.

The result is the **resolved flow**: the ordered list of steps. Each workflow step runs in a dedicated subagent.

### Default Flow

This is the shipped default. It reproduces the classic flow `ticket -> research -> plan -> execute -> review -> commit`.

<!-- workbench:default-workflow:start -->
```yaml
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
      status: reviewed
  - name: commit
    agent: committer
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
- a referenced agent body file does not exist

On failure, stop with:

```text
Workflow validation failed
- Reason: <one line per failed rule>
- Remediation: fix the `workflow` section in .workbench/settings.yml, or remove it to use the default flow
```

## Status Model

- A step's **completion status** is `review.status` when present, otherwise `status`.
- `status` is set when the step's agent succeeds.
- `review.status` (optional) is set when the step's review gate succeeds.
- **Allowed status values** are every `status` and `review.status` in the configured steps (including disabled steps), plus `decomposed`.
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
| `status` of a step that also declares `review.status` | that step's review gate |
| completion status of step X | the next enabled step after X |

- Disabled steps are skipped, but their statuses remain valid dispatch inputs.
- Terminal: when no enabled step remains after the current status (the completion status of the last enabled step, or of a step after which no enabled steps remain), there is nothing to do. Report and stop.
- The last enabled step is terminal for the orchestrator flow; with the default flow that is `commit`.

## Stop-Step

- A valid `stop_step` is the name of an enabled step, or the alias `review`.
- The alias `review` resolves to the first enabled step that declares `review.status`, provided no step is literally named `review`.
- The run stops at the point where the named step's `status` is set (or, for the last step without a status, after it completes). For the alias, the run stops where that step's `review.status` is set.
- Progression is the ordered list of status points in the resolved flow (each step's `status`, then its `review.status` when present). If the requested stop point is at or before the current status point, it is earlier than current progression and must fail fast with:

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
6. On `success`, set status per "Setting Status".
7. Never expose raw agent output that contains internal tool calls or debugging.
8. Record artifacts mentioned by the agent, questions asked, answers given, and runtime where available.
9. Announce step completion state.

### Review Gate

When a step declares `review`, after the step succeeds (and its `status` is set), spawn `review.agent` for the issue. Infer `success|blocked|failed` as for any step. On `success`, set `review.status` when present.

## Setting Status

- Stage agents never set status. The orchestrator sets it after each successful step and review gate, as defined in the Status Model.
- Use the PM skill's Label Preservation Protocol. For GitHub, apply its Ensure-Label-Exists Protocol first (custom statuses may not exist yet).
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
- Freeform overrides must never change workflow order or status-transition semantics.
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

Do not continue to subsequent steps after a stop condition.

## Completion Contract

A successful orchestrator run includes:

- All required remaining steps ran in order from computed start point
- Per-step status updates were shown
- Final summary includes `Report Version: v1`
- Final summary includes `Report Status: Complete|Partial`
- Partial runs include `Final Stop Reason: <reason>`
- Final summary includes per-step outcomes and summaries
- Final summary includes notable artifacts created by agents
- A new PM document is created on every run with title `Implementation Report: <ISSUE_ID> - YYYY-MM-DDTHH-MM-SSZ`
- Document content is the full human-readable markdown implementation report

## Maintenance Guidance

To change workflow behavior:

1. For one project, change the `workflow` section in `.workbench/settings.yml`.
2. For the shipped default, change the Default Flow block in this file. Keep its statuses aligned with the PM status lifecycle.
3. Keep `/implement` command wrappers generic: no step names, no status lists, no sequence outside this skill.
