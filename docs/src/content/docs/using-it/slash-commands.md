---
title: Slash commands
---

Workbench slash commands are the entry points for the workflow. Each command runs a dedicated agent for one step or, in the case of `/implement`, drives the whole flow. You run them from the workbench root, and the same commands, arguments and behaviour are available in OpenCode and Claude Code.

This page is the command reference companion to [The workflow](/workbench/using-it/workflow/). The workflow page explains how the flow works and how progress is tracked; this page covers each command's purpose, arguments and examples, how GitHub Issues and Linear issue IDs differ, and the harness comparison. For a worked walkthrough of the default workflow, see [Your first issue](/workbench/start-here/first-issue/).

## Conventions

- Required arguments are written in angle brackets, for example `<issue-id>`; optional arguments are in square brackets, for example `[stop-step]`. Usage lines show the full grammar.
- Command examples appear in `text` blocks and are illustrative. Examples use GitHub Issues numbers such as `54` (without a `#`) and Linear identifiers such as `PAP-1234`.
- The commands below are grouped as the orchestrator (`/implement`), stage commands (`/ticket`, `/research`, `/plan`, `/execute`, `/review`, `/commit`, `/document`) and supporting commands (`/revert`, `/context`). All ten Workbench workflow commands are covered.

## Slash commands at a glance

| Command | What it does | Arguments |
|---|---|---|
| `/implement <issue-id> [stop-step]` | Runs the remaining enabled workflow steps automatically from the issue's current status label | Issue ID (required); stop-step (optional) |
| `/ticket <issue-id>` | Turns the issue into a structured ticket through questions and scope exploration | Issue ID (required) |
| `/research <issue-id>` | Investigates the codebase and context and records its findings | Issue ID (required) |
| `/plan <issue-id>` | Settles design decisions and writes a phased implementation plan | Issue ID (required) |
| `/execute <issue-id>` | Implements the plan in the working tree and records progress and deviations | Issue ID (required) |
| `/review <issue-id>` | Reviews the execution against the plan using the `code` rubric | Issue ID (required) |
| `/commit [issue-id]` | Groups changes into atomic conventional commits after you confirm | Issue ID (optional) |
| `/document <issue-id>` | Updates the repository's documentation, or reports `Nothing to update` | Issue ID (required) |
| `/revert <issue-id> [state] [owner/repo]` | Rolls an issue back to an earlier or original workflow state | Issue ID (required); state and repository (optional) |
| `/context <issue-id> [issue-id ...]` | Builds context from one or more issues, their relations and linked documents | One or more issue IDs (required) |

## Issue IDs across project management tools

GitHub Issues and Linear take issue IDs in different forms, which affects whether you need to supply a repository.

| Project management tool | Issue ID form | Scope | Repository |
|---|---|---|---|
| GitHub Issues | numeric, for example `54` | unique within a repository | must be known; resolved from invocation input where accepted, then the current repository, then ask for `owner/repo` |
| Linear | `{PREFIX}-{NUMBER}`, for example `PAP-1234` | unique across the workspace | not needed |

With **GitHub Issues**, issue numbers are unique only within a repository, so Workbench needs to know which repository holds the issue. It resolves `owner/repo` from invocation input where the command accepts it — currently only `/revert`'s optional `owner/repo` argument — then from the current repository, and asks you for `owner/repo` if it cannot tell. `/implement` and the stage commands do not take an `owner/repo` argument; for those commands, GitHub repository resolution uses the current repository or asks you.

With **Linear**, identifiers of the form `{PREFIX}-{NUMBER}` are unique across the workspace, so no repository is needed. Write Linear identifiers as Linear displays them; Workbench normalises identifiers to uppercase where it handles them (for example `/context` turns `pap-123` into `PAP-123`).

See [GitHub Issues](/workbench/configuring-it/github-issues/) and [Linear](/workbench/configuring-it/linear/) for setup, authentication and status-label detail.

## Orchestrator

### /implement

```text
/implement <issue-id> [stop-step]
```

Resumes from the issue's current status label and runs the remaining enabled workflow steps automatically, applying step conditions, review gates and manual gates when configured.

**Arguments**

- `issue-id` (required) — the issue to drive.
- `stop-step` (optional) — the name of an enabled step or the alias `review`. It is case-insensitive, normalised to lowercase, validated before any agent runs, and must not be earlier than the issue's current progression. With the default flow, `plan` stops after `planned`, `execute` stops after `implemented` (before review), and `review` stops after `reviewed`.

**Examples**

```text
/implement 54
/implement 54 plan
/implement PAP-1234
/implement PAP-1234 research
```

The orchestrator announces and runs each step in turn. It answers non-critical, high-confidence questions itself within the configured limit, and escalates blocking or critical decisions to you one at a time with concise options and a recommended default. It sets status labels, runs review gates and manual gates when configured, and writes a new `Implementation Report:` document on every run, including partial runs (the report has no local copy). It stops on a blocker, failure or escalated review and finishes with a Complete or Partial summary and a stop reason. See [The workflow](/workbench/using-it/workflow/) for the full explanation and rules.

## Stage commands

Stage commands each spawn one agent for one step and take a required issue ID, except `/commit`, where the issue ID is optional. They produce the same project management documents and local `thoughts/` copies as the matching workflow step where the agent produces them. They do not change the issue's status label, do not evaluate step conditions and ignore `manual_review`; only `/implement` drives statuses, resume, gates and the `Implementation Report:`. Stage commands are best run in a fresh session. See [The workflow](/workbench/using-it/workflow/) for the stage-command versus `/implement` comparison, and [Agents](/workbench/using-it/agents/) for agent detail.

### /ticket

```text
/ticket <issue-id>
```

The ticketer turns the issue into a structured ticket through targeted questions and scope-boundary exploration. It never modifies the issue description.

**Arguments:** `issue-id` (required).

**Produces:** a `Ticket:` document on the issue and a local convenience copy under `thoughts/tickets/`. Does not change the issue's status label.

```text
/ticket 54
/ticket PAP-1234
```

### /research

```text
/research <issue-id>
```

The researcher investigates the codebase and context for the ticket, recording findings, relevant files and what still needs investigating.

**Arguments:** `issue-id` (required).

**Produces:** a `Research:` document on the issue and a local copy under `thoughts/research/`; follow-ups add `(part N)`. Does not change status.

```text
/research 54
```

### /plan

```text
/plan <issue-id>
```

The planner settles design decisions and writes a phased implementation plan, confirming the approach with you.

**Arguments:** `issue-id` (required).

**Produces:** a `Plan:` document on the issue and a local copy under `thoughts/plans/`. Does not change status.

```text
/plan 54
```

### /execute

```text
/execute <issue-id>
```

The executer implements the plan phase by phase in the working tree, verifies each phase and records progress and deviations. If no `Plan:` document exists it stops and reports that `/plan` must run first.

**Arguments:** `issue-id` (required).

**Produces:** an `Execution Notes:` document on the issue, a local copy under `thoughts/executions/` and code changes in the working tree. Does not commit and does not change status.

In the manual flow, `/review` is run separately after `/execute`; under `/implement` the review gate is part of the `execute` step.

```text
/execute 54
```

### /review

```text
/review <issue-id>
```

The reviewer reviews the execution against the plan. When run directly it uses the defaults `Step: execute`, `Rubric: code`, `Round: 1` and `Post review document: yes`.

**Arguments:** `issue-id` (required).

**Produces:** a `Review:` document on the issue titled `Review: <issue-id> - execute (round 1)` and a local copy under `thoughts/reviews/`. Best run after execution is complete. Standalone `/review` does not set `reviewed` or `needs-revision` and does not change status; under `/implement` the review gate is part of the `execute` step.

```text
/review 54
```

### /commit

```text
/commit [issue-id]
```

The committer groups the changes into atomic conventional commits, shows the proposed commit plan and asks for explicit confirmation before committing.

**Arguments:** `issue-id` (optional). The committer resolves the issue ID from the prompt, then from the branch name (`{PREFIX}-{NUMBER}`, uppercased), asks you if it still cannot (`"Is there an issue associated with these changes?"`), and omits the trailer if no issue is associated.

The first commit carries the issue trailer — `Delivers #<n>` for GitHub Issues (for example `Delivers #54`) or `Delivers <issue-id>` for Linear (for example `Delivers PAP-1234`). The command produces no project management document, no local copy and sets no status.

```text
/commit
/commit 54
/commit PAP-1234
```

### /document

```text
/document <issue-id>
```

The documenter updates the repository's documentation for the issue, or reports `Nothing to update` when no documentation is needed — `Nothing to update` is a valid, successful outcome.

**Arguments:** `issue-id` (required).

The command and the documenter agent are available in every workbench, including new workbenches created by `workbench init`. The documentation workflow step is off by default in new workbenches and must be enabled in settings — see [Workflow steps](/workbench/configuring-it/workflow-steps/). When run directly, the agent resolves its instructions from the configured documenter step when present.

It edits documentation files only and never commits; it produces no project management document or local copy and does not change status.

```text
/document 54
```

## Supporting commands

### /revert

```text
/revert <issue-id> [state] [owner/repo]
```

The reverter rolls an issue back to an earlier workflow state, or to its original state when `state` is omitted (no status label and no agent artefacts). It is user-invoked only and is never run by `/implement`.

**Arguments**

- `issue-id` (required).
- `state` (optional) — case-insensitive and normalised to lowercase; omitted means original; validated by the reverter against the issue's resolved flow.
- `owner/repo` (optional, for GitHub Issues) — any argument containing `/` is treated as `owner/repo`. For example, `/revert 54 reviewed buildhaus/workbench` parses as issue `54`, state `reviewed` and repository `buildhaus/workbench`. Extra or unrecognised arguments fail with the usage message.

`/revert` is destructive: it always presents a complete plan and waits for explicit confirmation before deleting project management documents and local copies, resetting issue commits and restoring or removing the status label. Anything other than an affirmative cancels with no changes; reverting to the current state, or to original with no artefacts, is a no-op. It posts no new project management document or local file, preserves non-status labels and never modifies the issue title or description.

Linear does not support document deletion, so `/revert` stops before making any change and reports the limitation; see [Linear](/workbench/configuring-it/linear/). See [Reverting an issue](/workbench/using-it/reverting-an-issue/) for the procedure.

```text
/revert 54
/revert 54 reviewed
/revert 54 reviewed buildhaus/workbench
/revert PAP-1234 researched
```

### /context

```text
/context <issue-id> [issue-id ...]
```

The context builder takes one or more space-separated issue IDs, normalised to uppercase (for example `pap-123` → `PAP-123`), fetches each issue with its parent, sub-issues (one level) and linked documents from the project management tool, summarises the context, and then answers your questions from it, fetching additional detail if needed.

It is read-only: no status changes, no documents written, no code edits and no commits. It works entirely from the project management tool and does not read local `thoughts/` files.

```text
/context 54
/context 123 124
/context PAP-1234
```

## Claude Code and OpenCode

Workbench ships the same ten workflow slash commands in OpenCode (`.opencode/command/`) and Claude Code (`.claude/commands/`), with the same names, arguments and behaviour. Both load the shared agent bodies from `.workbench/workflow/agents/*.body.md` and the shared skills from `.workbench/workflow/skills/`.

Any differences between the harnesses are internal mechanics — such as agent dispatch and session resume — and do not change how you invoke the commands or what they produce. Slash-menu descriptions can differ slightly in wording for some commands, without changing invocation or behaviour.

OpenCode also includes `/opentui`, a development helper for building terminal interfaces that is not part of the Workbench issue workflow and has no Claude Code counterpart.

## Related pages

- [The workflow](/workbench/using-it/workflow/) — how the flow, status model, resume and gates work.
- [Your first issue](/workbench/start-here/first-issue/) — a worked walkthrough of the default workflow.
- [Agents](/workbench/using-it/agents/) — the agent behind each step.
- [Reverting an issue](/workbench/using-it/reverting-an-issue/) — rolling an issue back with `/revert`.
- [Syncing updates](/workbench/using-it/syncing-updates/) — keeping a workbench in step with its source.
- [Workflow steps](/workbench/configuring-it/workflow-steps/) — configuring steps, statuses, conditions and manual reviews.
- [Review gates and rubrics](/workbench/configuring-it/review-gates-and-rubrics/) — configuring review gates and rubrics.
- [Jev quality gate](/workbench/configuring-it/jev-quality-gate/) — the optional judge for reviews.
- [GitHub Issues](/workbench/configuring-it/github-issues/) — GitHub Issues setup and status labels.
- [Linear](/workbench/configuring-it/linear/) — Linear setup and status labels.
- [`settings.yml`](/workbench/reference/settings-yml/) — the settings file reference.
- [CLI commands](/workbench/reference/cli-commands/) — the `workbench` CLI reference.
- [Troubleshooting](/workbench/reference/troubleshooting/) — common problems and fixes.
- [Installation](/workbench/start-here/installation/) — installing Workbench.
