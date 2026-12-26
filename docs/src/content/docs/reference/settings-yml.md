---
title: settings.yml
---

`.workbench/settings.yml` is the per-repository YAML file that configures the project management backend, the workflow (steps, review loop and judge), orchestrator strategy and escalation, the source workbench's sync paths and ticketer settings. It is created and updated by `workbench init` and `workbench setup`, and can be edited in place. It is not a sync path and `workbench sync` does not modify it. It is distinct from `.workbench/config.yaml` (source repository and branch, GitHub organisation, code and resource repositories — see [Installation](/workbench/start-here/installation/) and [Syncing updates](/workbench/using-it/syncing-updates/)), from `.workbench/schemas/settings.json` (the JSON Schema contract, a managed file synced from the source workbench — see [Syncing updates](/workbench/using-it/syncing-updates/)), and from the files the settings point to (agent bodies, rubrics and instructions files — see [Agents](/workbench/using-it/agents/), [Review gates and rubrics](/workbench/configuring-it/review-gates-and-rubrics/) and [Workflow steps](/workbench/configuring-it/workflow-steps/)). For background on how the pieces fit together, see [What is Workbench](/workbench/start-here/what-is-workbench/).

This page is the settings reference companion to the pages that own configuration and procedure. It owns the key-by-key reference (path, type, requiredness, default, valid values and schema constraints, what each setting controls and where it is consumed), the schema contract summary, default and absence semantics, validation rules and messages, a complete example and what is not in the file. It links [Workflow steps](/workbench/configuring-it/workflow-steps/) (editing `workflow.steps`, the step fields and the documentation step), [Review gates and rubrics](/workbench/configuring-it/review-gates-and-rubrics/) (gate configuration and the review loop), [Jev quality gate](/workbench/configuring-it/jev-quality-gate/) (switching on `workflow.judge`, key storage and scoring), [GitHub Issues](/workbench/configuring-it/github-issues/) and [Linear](/workbench/configuring-it/linear/) (choosing a backend, authentication and status labels), [Syncing updates](/workbench/using-it/syncing-updates/) (the sync procedure and managed paths), [Installation](/workbench/start-here/installation/) (`workbench init` and `workbench setup`) and [CLI commands](/workbench/reference/cli-commands/) (the CLI reference).

## Top-level keys at a glance

| Key | Type | Required | Default or absence | Section |
|---|---|---|---|---|
| `project_management` | string (enum) | Yes | No schema default; `workbench init` and `workbench setup` write `github-issues` | [project_management](#project_management) |
| `workflow` | object | No | Absent: built-in default flow applies; a partial section is not merged with it; the schema requires `steps` when present | [workflow](#workflow) |
| `orchestrator` | object | No | Absent: schema defaults apply | [orchestrator](#orchestrator) |
| `sync` | object | No | Absent locally: no local effect; sync reads `sync.paths` from the fetched source workbench | [sync](#sync) |
| `ticketer` | object | No | Absent: no runtime effect (no shipped consumer) | [ticketer](#ticketer) |

`project_management` is the only required top-level key. `additionalProperties: false` at the root means unknown top-level keys are not allowed by the schema.

## project_management

- **Path and type** — `project_management`; string; required at the root; valid values `linear` and `github-issues`; no schema default.
- **Schema description** — "The project management tool to use for issue tracking and workflow management".
- **Default written by the CLI** — `workbench init` and `workbench setup` write `github-issues` unless `--pm linear` is chosen.
- **Editing by hand** — editing `.workbench/settings.yml` directly is valid. `workbench init` writes `project_management` only when setup also runs, and `workbench setup` always writes settings. See [Installation](/workbench/start-here/installation/) and [CLI commands](/workbench/reference/cli-commands/).

If `project_management` is missing, the workbench context and PM start-up check stops with:

```text
No project management tool configured. Add `project_management: <tool>` to `.workbench/settings.yml`
```

See [GitHub Issues](/workbench/configuring-it/github-issues/) and [Linear](/workbench/configuring-it/linear/) for choosing the backend, authentication, status labels and documents.

There are no credentials, tokens or API keys in `settings.yml`. GitHub authentication stays with `gh`, Linear authentication is the harness MCP connection, and Jev's `TYPESAFE_API_KEY` is in the environment or stored credentials. See [Jev quality gate](/workbench/configuring-it/jev-quality-gate/), [GitHub Issues](/workbench/configuring-it/github-issues/), [Linear](/workbench/configuring-it/linear/) and [CLI commands](/workbench/reference/cli-commands/).

## workflow

`workflow` is an optional object. When the section is absent, the built-in default flow applies; a partial `workflow` section is not merged with the default — the remaining configuration is resolved and flow validation applies. When `workflow` is present, `steps` is required (`required: ["steps"]`) and unknown keys are not allowed.

The schema description reads: "Ordered workflow steps run by /implement. The shipped .workbench/settings.yml includes the default workflow; when the section is absent, the built-in default flow in .workbench/workflow/skills/implement/SKILL.md applies. Every enabled step except the last must declare `status` (or `review.status`)." The flow validation rule is the last enabled step, covered under [Flow validation in /implement](#flow-validation-in-implement). See [Workflow steps](/workbench/configuring-it/workflow-steps/) for the default flow block and how to edit the flow.

### max_review_rounds

- **Path and type** — `workflow.max_review_rounds`; integer; optional; minimum `0`; default `2`.
- **Schema description** — "Maximum number of revisions after a `revise` review verdict before the orchestrator escalates."

See [Review gates and rubrics](/workbench/configuring-it/review-gates-and-rubrics/) for the revise loop and escalation.

### log_review_documents

- **Path and type** — `workflow.log_review_documents`; boolean; optional; default `true`.
- **Schema description** — "When true, each review round is saved as a `Review:` PM document."

See [Review gates and rubrics](/workbench/configuring-it/review-gates-and-rubrics/).

### judge

- **Path and type** — `workflow.judge`; string; optional; valid values `none` and `jev`; default `none`.
- **Schema description** — "Quality gate used to decide review verdicts. jev requires TYPESAFE_API_KEY in the environment and the workbench CLI on PATH."

This is one workflow-level setting for the whole workflow, not a per-gate field; `review` rejects extra keys. See [Jev quality gate](/workbench/configuring-it/jev-quality-gate/) for switching it on, storing the key and scoring. The key is never stored in or read from `settings.yml`.

### steps

`workflow.steps` is an ordered array; it is required when `workflow` is present and has `minItems: 1`. Each item is a step object with required `name` and `agent`, and unknown keys in a step are not allowed. Steps run in order. See [Workflow steps](/workbench/configuring-it/workflow-steps/) for adding, removing, reordering and disabling steps, custom agents, conditions, manual review and the documentation step, and [The workflow](/workbench/using-it/workflow/) for the flow and status behaviour.

### Step fields

| Field | Required | Type | Default | Constraint | What it controls |
|---|---|---|---|---|---|
| `name` | Yes | string | — | Pattern `^[a-z][a-z0-9-]*$`; unique | "Unique step name. Also accepted as the /implement stop-step." |
| `agent` | Yes | string | — | Pattern `^[a-z][a-z0-9-]*$` | "Agent body file name: .workbench/workflow/agents/{agent}.body.md". See [Agents](/workbench/using-it/agents/). |
| `enabled` | No | boolean | `true` | — | When `false`, `/implement` skips the step; its status stays valid. |
| `manual_review` | No | boolean | `false` | — | "When true, /implement pauses after the step (and its review gate, when declared) for user approval or feedback; ignored by direct commands; no effect on disabled steps." |
| `condition` | No | string | `""` | — | "Freeform natural-language condition describing when the step should run; evaluated by /implement at dispatch time; fail-open (the step is skipped only when the condition is clearly not satisfied); absent, empty or whitespace-only means unconditional; ignored on disabled steps and by direct stage commands." |
| `instructions` | No | string | — | `minLength: 1` | "Repository-relative path to a file of repository-specific instructions passed to the step's agent." Flow validation requires the file to exist. |
| `status` | No | string | — | Pattern `^[a-z][a-z0-9-]*$`; must not be `needs-revision` or `decomposed`; unique across configured steps including disabled | "Status set on success. Must not be needs-revision or decomposed." A step's completion status is `review.status` when present, otherwise `status`; every enabled step other than the last enabled step must have one. |
| `review` | No | object | — | `required: ["rubric"]`; unknown keys not allowed | "Review gate run after the step succeeds." |
| `review.agent` | No | string | `reviewer` | Pattern `^[a-z][a-z0-9-]*$` | "Agent body file name of the review agent." |
| `review.status` | No | string | — | Pattern `^[a-z][a-z0-9-]*$`; same reserved-status and uniqueness rules as `status` | "Status set when the review passes." |
| `review.rubric` | Yes (when `review` is present) | string | — | Pattern `^[a-z][a-z0-9-]*$` | "Rubric name: .workbench/workflow/rubrics/{rubric}.yml". Required in both the schema and flow validation; flow validation does not check that the rubric file exists — the reviewer handles a missing rubric. See [Review gates and rubrics](/workbench/configuring-it/review-gates-and-rubrics/). |

- **Names** — `name` and `agent` use the lowercase pattern `^[a-z][a-z0-9-]*$`, and step names must be unique.
- **Statuses** — all configured `status` and `review.status` values, across every step including disabled steps, must be unique and must not be `needs-revision` or `decomposed`.
- **Unknown keys** — rejected by the settings schema at `.workbench/schemas/settings.json`.

### Review fields

The `review` object configures the review gate run after the step succeeds. Its fields are `agent` (string, default `reviewer`, pattern `^[a-z][a-z0-9-]*$`; agent body name of the review agent), `status` (string, pattern `^[a-z][a-z0-9-]*$`; status set when the review passes) and `rubric` (string, required when `review` is present, pattern `^[a-z][a-z0-9-]*$`; rubric name resolving to `.workbench/workflow/rubrics/{rubric}.yml`). Unknown keys are not allowed. `review.rubric` is required in both the schema and flow validation; flow validation does not check that the rubric file exists. See [Review gates and rubrics](/workbench/configuring-it/review-gates-and-rubrics/) for gate configuration, round numbering, the review loop and the shipped rubrics.

## orchestrator

`orchestrator` is an optional object; unknown keys are not allowed and the schema defines a default object. Its description is "Settings for workflow orchestration behaviour". `/implement` reads `orchestrator.strategy` and `orchestrator.escalation`; when `orchestrator` is absent, the schema defaults apply as behavioural defaults. See [The workflow](/workbench/using-it/workflow/) and [Agents](/workbench/using-it/agents/) for the question policy, and [Review gates and rubrics](/workbench/configuring-it/review-gates-and-rubrics/) for the distinction from review escalation.

### strategy

`strategy` is an optional object; unknown keys are not allowed and the schema defines a default object. Its description is "Default strategy used when answering non-critical sub-command questions".

| Setting | Type | Default | Description |
|---|---|---|---|
| `name` | string | `minimum-changes-expandability` | No schema description; the default strategy intent is "minimum changes, maximum expandability, do not deliver what is not needed". |
| `principles` | array of strings, `minItems: 1` | `["minimum changes", "maximum expandability", "do not deliver what is not needed"]` | No schema description. |

The strategy is applied first when handling non-critical agent questions.

### escalation

`escalation` is an optional object; unknown keys are not allowed and the schema defines a default object. Its description is "Controls when the orchestrator escalates questions to the user".

| Setting | Type | Default | Description |
|---|---|---|---|
| `escalate_on_blocking` | boolean | `true` | No schema description. |
| `escalate_on_critical` | boolean | `true` | No schema description. |
| `max_auto_answers_per_step` | integer, minimum `0` | `2` | No schema description. |

These settings control when agent questions are escalated to the user. `max_auto_answers_per_step` bounds auto-answers for agent questions; the manual review gate is outside this policy and is not counted. Review escalation (`max_review_rounds` and review verdicts) is separate — see [Review gates and rubrics](/workbench/configuring-it/review-gates-and-rubrics/).

## sync

`sync` is an optional object; unknown keys are not allowed and the schema defines a default object. Its description is "Controls which files and directories are synced from the source workbench". `paths` is the only key.

### paths

- **Path and type** — `sync.paths`; array; optional in the schema (no `required`); `minItems: 1`; items are strings with `minLength: 1`.
- **Schema description** — "Paths to sync from the source workbench (directories are merged, files are overwritten)".
- **Default, in order** —

  ```yaml
  sync:
    paths:
      - .opencode
      - .claude
      - CLAUDE.md
      - AGENTS.md
      - .workbench/schemas
      - README.md
      - .workbench/workflow
  ```

`workbench sync` reads `sync.paths` from the **fetched source workbench's** `.workbench/settings.yml`, not this local file: changing `sync.paths` locally does not change what sync pulls. If the source has no `sync.paths` (or it is empty), sync fails with:

```text
Error: No sync.paths found in the source workbench's .workbench/settings.yml. The source workbench may not support syncing yet.
```

A path declared in the source that does not exist in the fetched source logs a warning and sync continues:

```text
  ⚠  Source path "<path>" does not exist in the fetched source. Skipping.
```

`.workbench/settings.yml` itself is not synced and is not one of the managed paths; `.workbench/schemas` is a managed directory. See [Syncing updates](/workbench/using-it/syncing-updates/) for the procedure, merge rules and managed paths table.

## ticketer

`ticketer` is an optional object; unknown keys are not allowed and the schema defines a default object, `{ allow_decomposition: true }`. Its description is "Settings for the ticketer workflow agent behaviour".

- **`allow_decomposition`** — boolean; optional; default `true`. Schema description: "When true, the ticketer may suggest breaking large issues into sub-issues during ticket creation".

```yaml
ticketer:
  allow_decomposition: true
```

No shipped agent body, workflow skill, PM skill or CLI currently reads `ticketer.allow_decomposition`, so setting it has no runtime effect today. It is declared in the schema as a reserved setting for ticketer decomposition behaviour. See the epic decomposition material on [GitHub Issues](/workbench/configuring-it/github-issues/) and [Linear](/workbench/configuring-it/linear/), and [Agents](/workbench/using-it/agents/).

## Defaults and absence

Defaults come from four layers: the `default` fields in the schema, the built-in default flow used when `workflow` is absent, the values written by `workbench init` and `workbench setup`, and the settings file shipped in this repository (which is not the schema default).

| Setting | Default |
|---|---|
| `project_management` | No schema default; `workbench init` and `workbench setup` write `github-issues` |
| `workflow.max_review_rounds` | `2` |
| `workflow.log_review_documents` | `true` |
| `workflow.judge` | `none` |
| `workflow.steps[].enabled` | `true` |
| `workflow.steps[].manual_review` | `false` |
| `workflow.steps[].condition` | `""` (absent, empty or whitespace-only means unconditional) |
| `workflow.steps[].review.agent` | `reviewer` (when `review` is present) |
| `orchestrator.strategy.name` | `minimum-changes-expandability` |
| `orchestrator.strategy.principles` | `["minimum changes", "maximum expandability", "do not deliver what is not needed"]` |
| `orchestrator.escalation.escalate_on_blocking` | `true` |
| `orchestrator.escalation.escalate_on_critical` | `true` |
| `orchestrator.escalation.max_auto_answers_per_step` | `2` |
| `sync.paths` | the seven-path list under [paths](#paths) |
| `ticketer.allow_decomposition` | `true` |

Absence rules:

- **`workflow` absent** — the built-in default five-step flow applies: `ticket`, `research`, `plan`, `execute` (with its `code` review gate) and `commit`. A partial `workflow` section is not merged with the default and must pass flow validation. See [Workflow steps](/workbench/configuring-it/workflow-steps/) for the default flow block and how to edit it.
- **`orchestrator` absent** — the schema defaults apply as behavioural defaults.
- **`sync` absent** — no local effect; sync reads the fetched source's `sync.paths`.
- **`ticketer` absent** — no runtime effect (no shipped consumer).

### What workbench init and setup write

- **New or empty settings document** — `project_management` (the chosen backend, `--pm` defaulting to `github-issues`) followed by the default `workflow`.
- **Existing document** — `project_management` is replaced while every other key, value and key order is preserved. `workflow` is not added to an existing document that lacks one, and unknown top-level keys are preserved by the CLI write.
- **Which command writes** — `workbench setup` writes settings; `workbench init` writes `project_management` only when setup also runs.
- **Documentation-step cleanup** — `workbench init` removes the `documenter` step (matched by `agent`) and the documentation-only `execute` condition, preserves other keys, steps and order, and prints `Removed the documentation step from .workbench/settings.yml`.
- **Errors** — corrupt YAML or a non-mapping document errors; see [Runtime checks and messages](#runtime-checks-and-messages).

See [Installation](/workbench/start-here/installation/), [CLI commands](/workbench/reference/cli-commands/) and [Workflow steps](/workbench/configuring-it/workflow-steps/) for the procedures.

This repository's shipped `.workbench/settings.yml` is not the schema default: it adds the `document` step and the documentation-only `execute` condition, sets `orchestrator.escalation.max_auto_answers_per_step: 50` (schema default `2`), and omits `ticketer`. The defaults on this page are `2` and the five-step flow, not this repository's values.

## Validation

### Settings schema

The schema lives at `.workbench/schemas/settings.json` and is a managed file synced from the source workbench (see [Syncing updates](/workbench/using-it/syncing-updates/)). It is JSON Schema draft-07, title `Workbench Settings`, description "Configuration for workbench project management and tooling".

| Constraint | Where it applies |
|---|---|
| `required` | `project_management` (root); `workflow.steps`; step `name` and `agent`; `review.rubric` |
| `additionalProperties: false` | every object level: root, `workflow`, each step, `review`, `orchestrator`, `strategy`, `escalation`, `sync`, `ticketer` — unknown keys are not allowed |
| `type` | every key |
| `enum` | `project_management` (`linear`, `github-issues`); `workflow.judge` (`none`, `jev`) |
| `pattern: ^[a-z][a-z0-9-]*$` | step `name`, `agent`, `status`, `review.agent`, `review.status`, `review.rubric` |
| `minimum: 0` | `max_review_rounds`; `max_auto_answers_per_step` |
| `minLength: 1` | `instructions`; `sync.paths` items |
| `minItems: 1` | `steps`; `strategy.principles`; `sync.paths` |

The schema is the contract describing a valid file and is checked against the shipped settings and default flow in Workbench's own test suite. Workbench does not load the schema at runtime, so there is no load-time schema rejection. Runtime enforcement comes from the checks described below.

### Flow validation in /implement

Flow validation runs inside `/implement` before any agent is dispatched, and covers the resolved flow. It hard-stops when any of the following holds:

1. step names are not unique;
2. statuses — every `status` and `review.status` across all configured steps, including disabled steps — are not unique;
3. any status equals `needs-revision` or `decomposed`;
4. any enabled step other than the last enabled step lacks a completion status (`review.status` when present, otherwise `status`);
5. no step is enabled;
6. a step declaring `review` also lacks `review.rubric`;
7. a referenced agent body file does not exist (step `agent` and `review.agent`, resolving `.workbench/workflow/agents/{agent}.body.md`);
8. a step's declared `instructions` file does not exist.

On failure, `/implement` stops with:

```text
Workflow validation failed
- Reason: <one line per failed rule>
- Remediation: fix the `workflow` section in .workbench/settings.yml, or remove it to use the default flow
```

Flow validation does not check that a `review.rubric` file exists — the reviewer handles a missing rubric. There is no CLI workflow-validation command. See [Workflow steps](/workbench/configuring-it/workflow-steps/) for the procedure and troubleshooting detail, and [Review gates and rubrics](/workbench/configuring-it/review-gates-and-rubrics/) for missing rubric behaviour and allowed statuses.

### Runtime checks and messages

These are the verified runtime checks; schema validation is not among them.

| Message or situation | When it occurs | What to do |
|---|---|---|
| `` No project management tool configured. Add `project_management: <tool>` to `.workbench/settings.yml` `` | `project_management` is missing | Add the key with `github-issues` or `linear`; see [GitHub Issues](/workbench/configuring-it/github-issues/) and [Linear](/workbench/configuring-it/linear/). |
| `Invalid .workbench/settings.yml: expected a YAML mapping` | The settings file parses to a non-mapping value (for example a list or scalar) when `workbench init` or `workbench setup` reads or writes settings; the command reports an error and exits `1` | Fix the file to be a YAML mapping; see [CLI commands](/workbench/reference/cli-commands/) and [Installation](/workbench/start-here/installation/). |
| Corrupt YAML | `workbench init` or `workbench setup` settings read/write fails with the YAML parser error (non-interactive prints the message on stderr and exits `1`; the interactive flow shows `--- Error: <error> ---`) | Fix the YAML syntax. |
| `Invalid value for --pm. Expected one of: github-issues, linear` | An invalid `--pm` value (exit `2`, nothing written) | Pass `github-issues` or `linear`; see [GitHub Issues](/workbench/configuring-it/github-issues/) and [Linear](/workbench/configuring-it/linear/). |
| `Error: No sync.paths found in the source workbench's .workbench/settings.yml. The source workbench may not support syncing yet.` | `workbench sync` found no or empty `sync.paths` in the fetched source's settings (exit `1`) | Declare `sync.paths` in the source workbench's settings; see [Syncing updates](/workbench/using-it/syncing-updates/). |
| `  ⚠  Source path "<path>" does not exist in the fetched source. Skipping.` | `workbench sync` found a declared path missing from the fetched source (warning; sync continues) | Check the source's `sync.paths` and managed paths; see [Syncing updates](/workbench/using-it/syncing-updates/). |

For general problems see [Troubleshooting](/workbench/reference/troubleshooting/); for workflow-step problems see [Workflow steps](/workbench/configuring-it/workflow-steps/); for gate and rubric problems see [Review gates and rubrics](/workbench/configuring-it/review-gates-and-rubrics/); for Jev problems see [Jev quality gate](/workbench/configuring-it/jev-quality-gate/); for backend problems see [GitHub Issues](/workbench/configuring-it/github-issues/) and [Linear](/workbench/configuring-it/linear/); and for sync problems see [Syncing updates](/workbench/using-it/syncing-updates/).

## Complete example

A complete `.workbench/settings.yml` using the default five-step flow and schema-default values for every setting:

```yaml
project_management: github-issues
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
orchestrator:
  strategy:
    name: minimum-changes-expandability
    principles:
      - minimum changes
      - maximum expandability
      - do not deliver what is not needed
  escalation:
    escalate_on_blocking: true
    escalate_on_critical: true
    max_auto_answers_per_step: 2
sync:
  paths:
    - .opencode
    - .claude
    - CLAUDE.md
    - AGENTS.md
    - .workbench/schemas
    - README.md
    - .workbench/workflow
ticketer:
  allow_decomposition: true
```

The example uses only schema-default values and the five-step default flow; the documentation step and its instructions file are an optional addition covered in [Workflow steps](/workbench/configuring-it/workflow-steps/).

## What is not in settings.yml

- **`.workbench/config.yaml`** — source repository and branch, GitHub organisation, code and resource repositories — see [Installation](/workbench/start-here/installation/) and [Syncing updates](/workbench/using-it/syncing-updates/).
- **Credentials and secrets** — `TYPESAFE_API_KEY` (environment or stored credentials) and the stored `typesafe` credential; GitHub authentication via `gh`; Linear authentication via the harness MCP connection. No tokens or keys belong in `settings.yml`; see [Jev quality gate](/workbench/configuring-it/jev-quality-gate/), [GitHub Issues](/workbench/configuring-it/github-issues/), [Linear](/workbench/configuring-it/linear/) and [CLI commands](/workbench/reference/cli-commands/).
- **Referenced files** — agent bodies (`.workbench/workflow/agents/{agent}.body.md`), rubrics (`.workbench/workflow/rubrics/{rubric}.yml`) and repository-specific instructions files (the path given by `instructions`) — see [Agents](/workbench/using-it/agents/), [Review gates and rubrics](/workbench/configuring-it/review-gates-and-rubrics/) and [Workflow steps](/workbench/configuring-it/workflow-steps/).
- **The schema file** — `.workbench/schemas/settings.json` is the separate JSON Schema contract and is a managed sync path; `settings.yml` itself is not synced and `workbench sync` does not modify it — see [Syncing updates](/workbench/using-it/syncing-updates/).
- **Local `sync.paths` does not control sync** — `workbench sync` reads `sync.paths` from the fetched source workbench's `.workbench/settings.yml`, not this local file — see [Syncing updates](/workbench/using-it/syncing-updates/).

## Related pages

- [The workflow](/workbench/using-it/workflow/) — how the flow, status model, resume and gates work.
- [Slash commands](/workbench/using-it/slash-commands/) — command arguments, options and examples.
- [Agents](/workbench/using-it/agents/) — the agent behind each step, and reviewer detail.
- [Your first issue](/workbench/start-here/first-issue/) — a worked walkthrough of the default workflow.
- [Reverting an issue](/workbench/using-it/reverting-an-issue/) — rolling an issue back with `/revert`.
- [Syncing updates](/workbench/using-it/syncing-updates/) — keeping a workbench in step with its source.
- [Workflow steps](/workbench/configuring-it/workflow-steps/) — configuring steps, statuses, conditions and manual reviews.
- [Review gates and rubrics](/workbench/configuring-it/review-gates-and-rubrics/) — gate configuration, the review loop, rubric fields and the shipped rubrics.
- [Jev quality gate](/workbench/configuring-it/jev-quality-gate/) — the Jev judge, scoring, thresholds and common problems.
- [GitHub Issues](/workbench/configuring-it/github-issues/) — GitHub Issues setup and status labels.
- [Linear](/workbench/configuring-it/linear/) — Linear setup and status labels.
- [CLI commands](/workbench/reference/cli-commands/) — the `workbench` CLI reference.
- [Troubleshooting](/workbench/reference/troubleshooting/) — common problems and fixes.
- [Installation](/workbench/start-here/installation/) — installing Workbench.
