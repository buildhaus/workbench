---
title: Linear
---

Linear is one of the two `project_management` backends for Workbench. Workbench drives your issues, labels, documents and sub-issues through Linear MCP tools connected through your harness. The Linear issue is the source of truth: its description and its documents on the issue hold the workflow artefacts, and status is tracked with the `status-ticket` label group. Linear identifiers have the form `{PREFIX}-{NUMBER}`, for example `PAP-1234`, and are unique across the workspace, so Workbench needs no repository for them.

This page is the Linear companion to [GitHub Issues](/workbench/configuring-it/github-issues/) (the other backend) and [`settings.yml`](/workbench/reference/settings-yml/) (the full settings reference and schema). It owns choosing `project_management: linear`, the Linear MCP server and its authentication, the synced configuration and skill, documents on the issue, status labels and the status guard, labels, dependencies and sub-issues, issue references, and the differences from GitHub Issues. For the flow, status model, resuming and gate behaviour see [The workflow](/workbench/using-it/workflow/); for command syntax, argument parsing and command examples see [Slash commands](/workbench/using-it/slash-commands/); for agent roles, inputs and outputs see [Agents](/workbench/using-it/agents/); for step fields, conditions, statuses and flow validation see [Workflow steps](/workbench/configuring-it/workflow-steps/); for review gates and `Review:` documents see [Review gates and rubrics](/workbench/configuring-it/review-gates-and-rubrics/); for the optional judge see [Jev quality gate](/workbench/configuring-it/jev-quality-gate/); for revert planning, confirmation and document deletion consequences see [Reverting an issue](/workbench/using-it/reverting-an-issue/); for sync paths and what is safe to customise see [Syncing updates](/workbench/using-it/syncing-updates/); for the walkthrough see [Your first issue](/workbench/start-here/first-issue/); for installing the CLI and prerequisites see [Installation](/workbench/start-here/installation/); for the full CLI reference see [CLI commands](/workbench/reference/cli-commands/); for general problems see [Troubleshooting](/workbench/reference/troubleshooting/).

## Setup and authentication

### Choosing the backend

`.workbench/settings.yml` selects the backend with the `project_management` key: a required string, either `linear` or `github-issues`. The settings schema describes it as "The project management tool to use for issue tracking and workflow management". `github-issues` is the default that `workbench init` writes, so `linear` is an explicit choice.

```yaml
project_management: linear
```

- **`workbench init`** — the interactive setup wizard includes a "Select project management backend" screen, where `linear` is described as "Linear issues"; non-interactively, pass `--pm <github-issues|linear>`, which defaults to `github-issues`. `workbench init` writes `project_management` when it also sets up repositories; without repositories it finishes initialisation and prints the command to run `workbench setup`.
- **`workbench setup --pm <github-issues|linear>`** — sets the default choice in the setup menu.
- **Hand editing** — editing `.workbench/settings.yml` directly remains valid.

An invalid `--pm` value fails with `Invalid value for --pm. Expected one of: github-issues, linear` (exit code 2) and writes nothing. If `project_management` is missing from `.workbench/settings.yml`, Workbench stops with `` No project management tool configured. Add `project_management: <tool>` to `.workbench/settings.yml` ``.

See [Installation](/workbench/start-here/installation/) for `workbench init` and `workbench setup` options, [Workflow steps](/workbench/configuring-it/workflow-steps/) for the `workflow` section, and [`settings.yml`](/workbench/reference/settings-yml/) for the full settings reference and schema.

### Linear MCP server and authentication

All Linear project management operations use Linear MCP tools. The `linear` MCP server is preconfigured in your harness configuration at `https://mcp.linear.app/mcp`: under `mcp.servers` in `.opencode/opencode.json` for OpenCode, and under `mcpServers` in `.claude/settings.json` for Claude Code.

Authentication is an OAuth sign-in to Linear through your harness's MCP client:

- **OpenCode** — open `/mcps`, select the `linear` server and sign in, or run:

  ```bash
  opencode mcp auth linear
  ```

- **Claude Code** — run `/mcp`, select the server and sign in.

See [Linear MCP server](https://linear.app/docs/mcp), [OpenCode MCP servers](https://opencode.ai/docs/mcp-servers/) and [Claude Code MCP](https://code.claude.com/docs/en/mcp) for the official setup details.

There is no Linear API key, token or environment variable to put in `.workbench/settings.yml`: authentication stays with the MCP connection in your harness, and `workbench auth` has no Linear service. Never paste a Linear token into settings.

The Linear skill has no startup checks. It relies on the `linear` MCP connection being available.

### GitHub CLI prerequisite

Workbench's own repository setup still uses the [GitHub CLI](https://cli.github.com) (`gh`): `workbench init` uses `gh` for organisation and repository discovery and remote repository creation. `workbench setup` runs `gh auth status` and fails with the message below even when `project_management: linear`, because the workbench repository is hosted on GitHub.

```text
gh CLI is not authenticated. Run `gh auth login` first.
```

Install and authenticate `gh` with `gh auth login` as in [Installation](/workbench/start-here/installation/). This is separate from the Linear MCP authentication agents use at runtime. See [Installation](/workbench/start-here/installation/) and [GitHub Issues](/workbench/configuring-it/github-issues/) for `gh` setup detail.

### Synced configuration and skill

The Linear integration is the skill at `.workbench/workflow/skills/linear/SKILL.md`, linked into `.opencode` at `.opencode/skill/linear/SKILL.md` (the same file). `.workbench/workflow`, `.opencode` and `.claude` are synced paths, so customisations to the skill and to the Linear MCP entries in `.opencode/opencode.json` and `.claude/settings.json` are overwritten by `workbench sync`. Both harness configurations ship with the workbench. See [Syncing updates](/workbench/using-it/syncing-updates/).

### Setup checklist

1. Make sure the workbench is installed and the GitHub CLI is authenticated (`gh auth login`) — see [Installation](/workbench/start-here/installation/).
2. Confirm your Linear workspace and the issues you will work on.
3. Set `project_management: linear` in `.workbench/settings.yml`.
4. In your harness, connect and authenticate the `linear` MCP server.
5. Run `/ticket <issue-id>` or `/implement <issue-id>`, for example `/implement PAP-1234`.

## How issues, labels and documents are used

The Linear issue is the sole source of truth for the workflow: its description and its documents on Linear are the inputs agents read. Local files under `thoughts/` are convenience copies only — agents do not read them as inputs. Project management documents are append-only and never edited in place; Workbench uses the latest document of each type (or the latest part).

With Linear, issue IDs have the form `{PREFIX}-{NUMBER}`, such as `PAP-1234`. They are unique across the workspace, so no repository argument is needed. Write Linear identifiers as Linear displays them; Workbench normalises identifiers to uppercase where it handles them (for example `/context` turns `pap-123` into `PAP-123`). The issue URL is `https://linear.app/{workspace}/issue/{issue_id}/{slug}`. See [Slash commands](/workbench/using-it/slash-commands/) for argument syntax and the identifier comparison, and [GitHub Issues](/workbench/configuring-it/github-issues/) for the numeric and repository contrast.

### Documents on the issue

Workbench documents are native Linear documents attached to the issue, not comments. Each document uses the title format `{Prefix}: {issue_id} - {topic}` (for example `Research: PAP-7018 - Topic Name`) and one of these prefixes:

| Type | Prefix |
|---|---|
| Ticket | `Ticket:` |
| Research | `Research:` |
| Plan | `Plan:` |
| Execution Notes | `Execution Notes:` |
| Implementation Report | `Implementation Report:` |
| Review | `Review:` |

The Ticket document comes from ticket, Research from research, Plan from plan, Execution Notes from execute, Review from the review gate, and Implementation Report from every `/implement` run. See [The workflow](/workbench/using-it/workflow/) for the document flow and [Agents](/workbench/using-it/agents/) for the agent behind each step.

- **Follow-ups** — a follow-up document is a new document titled with `(part N)` and is complete on its own; an existing document is never updated.
- **Literal Markdown** — document content is literal Markdown with literal newlines and special characters, not escaped sequences.
- **Finding documents** — Workbench reads the documents attached to the issue and identifies each type by its title prefix. There are no comment markers or comment splitting on Linear, and no `Original PRD:` document type.
- **Append-only contract** — never edit or reuse an existing document; post a new document through the workflow.
- **Deletion** — Linear document deletion is not supported by the integration. Operations that require deleting documents such as `/revert` stop before making any change and report the limitation: on Linear, `/revert` stops before deleting anything, reports the limitation clearly and makes no changes — no document, label, description or relation mutation. See [Reverting an issue](/workbench/using-it/reverting-an-issue/) and [Slash commands](/workbench/using-it/slash-commands/).

### Status labels and the status guard

Status is tracked with the `status-ticket` label group in Linear. Values are always written in lowercase. The default lifecycle is:

```text
open → researched → planned → implemented → reviewed
```

`needs-revision` is set by the orchestrator when a review requests changes and is valid at any point in the flow. `decomposed` is the terminal state for a decomposed epic; no further workflow steps apply. A configured workflow extends the allowed status set with its own statuses; see [Workflow steps](/workbench/configuring-it/workflow-steps/) and [The workflow](/workbench/using-it/workflow/) for statuses and resuming.

The status guard runs before workflow operations and before label updates. Workbench inspects the issue's labels for the `status-ticket` group value. No `status-ticket` value is a valid start state; exactly one allowed value is valid. Multiple `status-ticket` values or a non-canonical value is invalid and a hard stop:

```text
Status-ticket validation failed
- Found: <values>
- Allowed: open, researched, planned, implemented, reviewed, needs-revision, decomposed
- Reason: multiple values | invalid value
- Remediation: keep exactly one allowed value, or remove all to reset to start state
```

The `Allowed:` line lists the workflow's allowed statuses; the default set is shown above. See [Workflow steps](/workbench/configuring-it/workflow-steps/) and [The workflow](/workbench/using-it/workflow/) for allowed values and reset behaviour.

A valid status that is not the one the operation expects produces a warning and waits for explicit confirmation:

```text
The `status-ticket` label is currently `{status}`, not `{expected}`. {Operation} is intended to run after {previous step}. Do you want to proceed anyway?
```

Updating status preserves labels: it removes only the existing `status-ticket` group value in the allowed set, keeps all non-status labels and appends the new status value. For example, an issue with labels `["researched", "Improvement"]` set to `planned` loses `researched`, keeps `Improvement` and gains `planned` — resulting labels `["Improvement", "planned"]` (for example on `PAP-7018`).

Before setting a status, Workbench checks the workspace for the status label and, if absent, creates it in the `status-ticket` label group. Custom workflow statuses and `needs-revision` may not exist yet, and a status label outside the `status-ticket` group would not be recognised as a status, so status labels must live in the `status-ticket` group.

`/revert` does not remove status on Linear because it stops before any change. To reset an issue to the start state, keep exactly one allowed `status-ticket` value or remove all status values, as the remediation line describes, while preserving non-status labels. See [Reverting an issue](/workbench/using-it/reverting-an-issue/) for the revert limitation.

### Labels

`Epic` is a type label, like `Feature` and `Improvement`, not a `status-ticket` label. It is a permanent marker of the issue's nature as an epic and is never removed by status transitions. `decomposed` is a `status-ticket` label and the terminal state for a decomposed epic.

Before applying `Epic` or `decomposed`, Workbench verifies the label exists in the workspace and, if absent, creates it, adding `decomposed` to the `status-ticket` group so it belongs to the status group.

Linear has no standard label colour or description table and no `priority:*` or `estimate:*` metadata label protocol. See [Workflow steps](/workbench/configuring-it/workflow-steps/) and [The workflow](/workbench/using-it/workflow/) for statuses and flow detail.

### Dependencies and sub-issues

Linear has native issue relations and dependencies. Workbench sets a dependency with `blockedBy` on the issue and reads related issues through the issue's relations. Sub-issues appear as the children of a parent issue.

Sub-issue creation links the new sub-issue to its parent with `parentId`. Sub-issues created for a decomposed epic never carry a `status-ticket` label: they start with no workflow status and you begin the workflow on each individually via `/implement`. See [The workflow](/workbench/using-it/workflow/) and [Workflow steps](/workbench/configuring-it/workflow-steps/) for status and flow detail.

Unlike GitHub Issues, there are no paired comment markers and no comment-based cycle detection on Linear.

### Issue references

Use the issue URL format `https://linear.app/{workspace}/issue/{issue_id}/{slug}` when referencing issues in documents and plans.

The first commit carries the trailer `Delivers {issue_id}` (for example `Delivers PAP-7018`), with no `#`. It creates bidirectional links in the Linear UI between the commit and the issue, and is included on the first commit only when an issue ID is associated with the changes. See [Agents](/workbench/using-it/agents/) and [The workflow](/workbench/using-it/workflow/) for when the trailer is applied.

Workbench extracts the issue ID from a branch name by matching the `{PREFIX}-{NUMBER}` segment and normalises it to uppercase (for example `feature/pap-7024-desc` → `PAP-7024`).

## Differences from GitHub Issues

| Area | GitHub Issues | Linear |
|---|---|---|
| Setup and authentication | The `gh` CLI and `gh auth status`, including the skill's startup checks | The preconfigured Linear MCP server at `https://mcp.linear.app/mcp` with OAuth sign-in in your harness, no token in settings, and no skill startup check; the workbench repository setup still uses `gh` |
| Issue IDs and repository | Numeric (`54`), unique within a repository, so `owner/repo` is needed | `{PREFIX}-{NUMBER}` (`PAP-1234`), unique across the workspace, so no repository is needed |
| Documents | Append-only issue comments with `<!-- workbench:document:{Type} -->` markers, headings `### {Prefix}: {issue_id} - {topic}`, `part=N/M` splitting and an `Original PRD:` type; `/revert` can delete them | Native documents on the issue with the six prefixes, no markers, no splitting and no `Original PRD:`; document deletion is not supported, so `/revert` stops before any change |
| Status labels | `status:`-prefixed labels with standard colours | The `status-ticket` label group with lowercase values, missing status labels created in the group, and the Linear-specific validation and warning wording |
| Dependencies and sub-issues | Paired comment markers with cycle detection and the GitHub sub-issues API | Native `blockedBy` relations and `parentId`/children with no comment markers or cycle detection |
| References | `Delivers #54`, `feature/{number}-{slug}` branch format and `https://github.com/{owner}/{repo}/issues/{number}` | `Delivers PAP-1234`, branch ID extraction `{PREFIX}-{NUMBER}` uppercased, and the generic Linear URL form |

`github-issues` remains the default backend, and Linear identifiers are passed on their own. See [GitHub Issues](/workbench/configuring-it/github-issues/) for GitHub detail and [Slash commands](/workbench/using-it/slash-commands/) for the identifier comparison.

## Common problems

| Message or symptom | Cause | What to do |
|---|---|---|
| `Status-ticket validation failed` with `Found: ...` and `Reason: multiple values \| invalid value` | The issue has multiple `status-ticket` labels or a non-canonical status value | Keep exactly one allowed `status-ticket` value, or remove all status values to reset the start state. See [Workflow steps](/workbench/configuring-it/workflow-steps/) and [The workflow](/workbench/using-it/workflow/). |
| ``The `status-ticket` label is currently `{status}`, not `{expected}`. {Operation} is intended to run after {previous step}. Do you want to proceed anyway?`` | The issue is not at the expected status for the operation | Confirm whether to proceed, or set the status to the expected value. See [The workflow](/workbench/using-it/workflow/). |
| Status not picked up / status label ignored | The label is outside the `status-ticket` label group, or is not a lowercase status | Create or move the label into the `status-ticket` label group. |
| A status from a custom workflow or `needs-revision` is missing from the workspace | Workbench checks for the label and creates it in the `status-ticket` group before setting status | Ensure the status label lives in the `status-ticket` label group. |
| ``gh CLI is not authenticated. Run `gh auth login` first.`` when running `workbench setup` with Linear | `workbench setup` requires `gh` authentication even when `project_management: linear`, because the workbench repository is on GitHub | Run `gh auth login` and retry. See [Installation](/workbench/start-here/installation/). |
| `/revert` stops and reports that document deletion is not supported | Linear document deletion is not supported by the integration, so `/revert` stops before making any change (no document, label, description or relation mutation) | Use the workflow to create documents; see [Reverting an issue](/workbench/using-it/reverting-an-issue/) for revert behaviour. |
| The Linear MCP server is not connected or not authenticated | Agents cannot read or update the issue | Connect and authenticate the `linear` MCP server in your harness and sign in again; see [Linear MCP server](https://linear.app/docs/mcp). |
| Passing `owner/repo` with a Linear issue, or an identifier that is not found | Linear identifiers are unique across the workspace and take no repository; `/revert` treats any argument containing `/` as `owner/repo` | Use the `PREFIX-NUMBER` identifier on its own, for example `/revert PAP-1234`; see [Slash commands](/workbench/using-it/slash-commands/). |
| A document cannot be edited, or a duplicate appears | Documents are append-only; follow-ups are new documents with `(part N)` | Post a new document through the workflow; do not edit or reuse an existing document. |
| `` No project management tool configured. Add `project_management: <tool>` to `.workbench/settings.yml` `` | `.workbench/settings.yml` is missing `project_management` | Add `project_management: linear`. See [`settings.yml`](/workbench/reference/settings-yml/). |

For general problems see [Troubleshooting](/workbench/reference/troubleshooting/). For problems owned by other pages see [Workflow steps](/workbench/configuring-it/workflow-steps/), [The workflow](/workbench/using-it/workflow/), [Slash commands](/workbench/using-it/slash-commands/), [Reverting an issue](/workbench/using-it/reverting-an-issue/) and [GitHub Issues](/workbench/configuring-it/github-issues/).

## Related pages

- [The workflow](/workbench/using-it/workflow/) — how the flow, status model, resume and gates work.
- [Slash commands](/workbench/using-it/slash-commands/) — command arguments, options and examples.
- [Agents](/workbench/using-it/agents/) — the agent behind each step, and reviewer detail.
- [Your first issue](/workbench/start-here/first-issue/) — a worked walkthrough of the default workflow.
- [Reverting an issue](/workbench/using-it/reverting-an-issue/) — rolling an issue back with `/revert`.
- [Syncing updates](/workbench/using-it/syncing-updates/) — keeping a workbench in step with its source.
- [Workflow steps](/workbench/configuring-it/workflow-steps/) — configuring steps, statuses, conditions and manual reviews.
- [Review gates and rubrics](/workbench/configuring-it/review-gates-and-rubrics/) — gate configuration, the review loop, rubric fields and the shipped rubrics.
- [Jev quality gate](/workbench/configuring-it/jev-quality-gate/) — the optional judge for review verdicts.
- [GitHub Issues](/workbench/configuring-it/github-issues/) — GitHub Issues setup and status labels.
- [`settings.yml`](/workbench/reference/settings-yml/) — the settings file reference.
- [CLI commands](/workbench/reference/cli-commands/) — the `workbench` CLI reference.
- [Troubleshooting](/workbench/reference/troubleshooting/) — common problems and fixes.
- [Installation](/workbench/start-here/installation/) — installing Workbench.
