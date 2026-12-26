---
title: GitHub Issues
---

GitHub Issues is the default `project_management` backend for Workbench. Workbench drives your issues, labels, comments and sub-issues through the [GitHub CLI](https://cli.github.com) (`gh`). The GitHub issue is the source of truth: its description and its document comments hold the workflow artefacts, and status is tracked with `status:` labels. GitHub issue numbers are unique only within a repository, so Workbench also needs to know which repository holds the issue (`owner/repo`).

This page is the GitHub Issues companion to [Linear](/workbench/configuring-it/linear/) (the other backend) and [`settings.yml`](/workbench/reference/settings-yml/) (the full settings reference and schema). It owns choosing the backend, `gh` CLI authentication and the startup checks, the default repository, documents stored as issue comments, status and other labels, dependencies and sub-issues, issue references, passing `owner/repo`, and GitHub Issues-specific problems. For the flow, status model, resuming and gate behaviour see [The workflow](/workbench/using-it/workflow/); for command syntax, argument parsing and command examples see [Slash commands](/workbench/using-it/slash-commands/); for agent roles, inputs and outputs see [Agents](/workbench/using-it/agents/); for step fields, conditions, statuses and flow validation see [Workflow steps](/workbench/configuring-it/workflow-steps/); for review gates and `Review:` documents see [Review gates and rubrics](/workbench/configuring-it/review-gates-and-rubrics/); for the optional judge see [Jev quality gate](/workbench/configuring-it/jev-quality-gate/); for revert planning, confirmation and document deletion consequences see [Reverting an issue](/workbench/using-it/reverting-an-issue/); for sync paths and what is safe to customise see [Syncing updates](/workbench/using-it/syncing-updates/); for the walkthrough see [Your first issue](/workbench/start-here/first-issue/); for installing the CLI and prerequisites see [Installation](/workbench/start-here/installation/); for the full CLI reference see [CLI commands](/workbench/reference/cli-commands/); for general problems see [Troubleshooting](/workbench/reference/troubleshooting/).

## Setup and authentication

### Choosing the backend

`.workbench/settings.yml` selects the backend with the `project_management` key: a required string, either `linear` or `github-issues`. The settings schema describes it as "The project management tool to use for issue tracking and workflow management". `github-issues` is the default that `workbench init` writes.

```yaml
project_management: github-issues
```

- **`workbench init`** — the interactive setup wizard includes a "Select project management backend" screen; non-interactively, pass `--pm <github-issues|linear>`, which defaults to `github-issues`.
- **`workbench setup --pm <github-issues|linear>`** — sets the default choice in the setup menu.
- **Hand editing** — editing `.workbench/settings.yml` directly remains valid.

An invalid `--pm` value fails with `Invalid value for --pm. Expected one of: github-issues, linear` (exit code 2) and writes nothing. If `project_management` is missing from `.workbench/settings.yml`, Workbench stops with `` No project management tool configured. Add `project_management: <tool>` to `.workbench/settings.yml` ``.

See [Installation](/workbench/start-here/installation/) for `workbench init` and `workbench setup` options, [Workflow steps](/workbench/configuring-it/workflow-steps/) for the `workflow` section, and [`settings.yml`](/workbench/reference/settings-yml/) for the full settings reference and schema.

### `gh` CLI and authentication

Install the [GitHub CLI](https://cli.github.com) (`gh`) and authenticate with `gh auth login`. It is the same prerequisite as [Installation](/workbench/start-here/installation/). Every GitHub Issues project management operation — reading and editing issues, comments, labels, sub-issues and dependencies — is performed with the `gh` CLI, so every agent that touches the issue uses your authenticated `gh` session.

There is no API key, token or GitHub-specific environment variable to put in `.workbench/settings.yml`: authentication stays with the `gh` CLI, and the `workbench auth` store is for TypeSafe/Jev only. Never paste a GitHub token into settings.

`workbench setup` runs `gh auth status` (both interactive and non-interactive) and fails with:

```text
gh CLI is not authenticated. Run `gh auth login` first.
```

`workbench init` does not run that check; it uses `gh` for organisation and repository discovery and for remote repository creation (`Remote creation failed` when creating the remote fails). See [Installation](/workbench/start-here/installation/) and [Troubleshooting](/workbench/reference/troubleshooting/) for CLI setup.

### Startup checks

Every workflow agent loads the synced GitHub Issues skill before acting on an issue. At skill load time it checks:

- **Authentication** — it runs `gh auth status` and, when that fails, stops with:

  ```text
  GitHub CLI is not authenticated. Run `gh auth login` first.
  ```

  This wording differs slightly from the CLI's `gh CLI is not authenticated...` message reported by `workbench setup`.

- **Standard GitHub Issues** — it runs `gh api repos/{owner}/{repo} --jq '.has_issues'`. When that is `false` (Issues disabled, or a GitHub Projects V2 repository) it stops with:

  ```text
  GitHub Projects V2 is not supported by the github-issues PM skill.
  The target repo '{owner}/{repo}' has GitHub Issues disabled.
  Switch to a repo with Issues enabled, or configure a different project management tool.
  ```

  Workbench requires standard GitHub Issues, not Projects V2. Enable Issues in the repository's Settings → Features page (`https://github.com/{owner}/{repo}/settings/features`), or configure a different `project_management` tool.

### Default repository

`gh repo set-default {owner}/{repo}` sets the default repository that Workbench's current-repository fallback reads through `gh repo view --json nameWithOwner --jq '.nameWithOwner'`. Without a default repository, Workbench asks you for `owner/repo`; see [Passing the repository with an issue number](#passing-the-repository-with-an-issue-number).

### Synced skill

The GitHub Issues integration is the skill at `.workbench/workflow/skills/github-issues/SKILL.md`, linked into `.opencode` at `.opencode/skill/github-issues/SKILL.md` (the same file). `.workbench/workflow` and `.opencode` are synced paths, so customisations to the skill are overwritten by `workbench sync`. See [Syncing updates](/workbench/using-it/syncing-updates/).

### Setup checklist

1. Run `gh auth login` and authenticate.
2. Confirm GitHub Issues is enabled on the repository (Settings → Features).
3. Set `project_management: github-issues` in `.workbench/settings.yml`.
4. Optionally run `gh repo set-default {owner}/{repo}`.
5. Run `/ticket <issue-id>` or `/implement <issue-id>`.

## How issues, labels and documents are used

The GitHub issue is the sole source of truth for the workflow: its description and its document comments on GitHub are the inputs agents read. Local files under `thoughts/` are convenience copies only — agents do not read them as inputs. Project management documents are append-only and never edited in place; Workbench uses the latest document of each type (or the latest part).

With GitHub Issues, issue IDs are numeric, such as `54`. Write them without a `#` in commands, even though GitHub displays `#54`. The issue URL is `https://github.com/{owner}/{repo}/issues/{number}`. See [Slash commands](/workbench/using-it/slash-commands/) for argument syntax and the identifier comparison, and [Linear](/workbench/configuring-it/linear/) for the other identifier form.

### Documents as issue comments

GitHub Issues has no native document type, so each Workbench document is posted as a GitHub issue comment. The comment carries the human-readable heading `### {Prefix}: {issue_id} - {topic}` and a machine-parseable marker on its own line:

```text
<!-- workbench:document:{Type} -->
```

| Type | Prefix | Marker |
|---|---|---|
| Ticket | `Ticket:` | `<!-- workbench:document:Ticket -->` |
| Research | `Research:` | `<!-- workbench:document:Research -->` |
| Plan | `Plan:` | `<!-- workbench:document:Plan -->` |
| Execution Notes | `Execution Notes:` | `<!-- workbench:document:ExecutionNotes -->` |
| Implementation Report | `Implementation Report:` | `<!-- workbench:document:ImplementationReport -->` |
| Review | `Review:` | `<!-- workbench:document:Review -->` |
| Original PRD | `Original PRD:` | `<!-- workbench:document:OriginalPRD -->` |

The Ticket document comes from ticket, Research from research, Plan from plan, Execution Notes from execute, Review from the review gate, Implementation Report from every `/implement` run (including partial runs), and Original PRD from epic decomposition. See [The workflow](/workbench/using-it/workflow/) for the document flow and [Agents](/workbench/using-it/agents/) for the agent behind each step.

- **Follow-ups** — a follow-up document is a new comment titled with `(part N)` and is complete on its own; an earlier document is never updated. The only exception is `/revert`, which may delete workbench document comments.
- **Large documents** — documents over 65536 characters are split across comments with markers such as `<!-- workbench:document:{Type} part=1/3 -->` (`part=N/M`). All parts share the same type and are assembled in part order.
- **Finding documents** — Workbench reads the issue's comments and selects documents by their marker.
- **Deletion** — `/revert` is the exception: it deletes workbench document comments (each split part and each `(part N)` follow-up is a separate comment) and never deletes human comments, dependency marker comments or `Original PRD` documents. A 404 on delete is treated as already deleted. See [Reverting an issue](/workbench/using-it/reverting-an-issue/) for revert planning, confirmation and consequences.
- **Comments are visible** — because documents are comments, they are visible and searchable in the issue's comment thread. Editing or deleting a document comment by hand breaks the append-only contract and the marker; post new documents through the workflow or `/revert`, and do not edit comment bodies by hand.

### Status labels and the status guard

Status is tracked with `status:`-prefixed labels. The default lifecycle is:

```text
status:open → status:researched → status:planned → status:implemented → status:reviewed
```

`status:needs-revision` is set by the orchestrator when a review requests changes and is valid at any point in the flow. `status:decomposed` is the terminal state for a decomposed epic; no further workflow steps apply. A configured workflow extends the allowed status set with its own statuses; see [Workflow steps](/workbench/configuring-it/workflow-steps/) and [The workflow](/workbench/using-it/workflow/) for statuses and resuming.

The status guard runs before workflow operations and before label updates. Zero `status:` labels is a valid start state; exactly one allowed value is valid. Multiple `status:` labels or a non-canonical value is invalid and a hard stop:

```text
Status-ticket validation failed
- Found: <values from status: labels>
- Allowed: open, researched, planned, implemented, reviewed, needs-revision, decomposed
- Reason: multiple values | invalid value
- Remediation: keep exactly one status: label with an allowed value, or remove all status: labels to reset to start state
```

The `Allowed:` line lists the workflow's allowed statuses; the default set is shown above. See [Workflow steps](/workbench/configuring-it/workflow-steps/) and [The workflow](/workbench/using-it/workflow/) for allowed values and reset behaviour.

A valid status that is not the one the operation expects produces a warning and waits for explicit confirmation:

```text
The `status:` label is currently `{status}`, not `{expected}`. {Operation} is intended to run after {previous step}. Do you want to proceed anyway?
```

`/revert` treats this warning as satisfied by its reverting plan and confirmation; see [Reverting an issue](/workbench/using-it/reverting-an-issue/).

GitHub's issue open/closed `state` field is ignored by the status guard: the `status:` labels are the only status signal, so change the label rather than closing or reopening the issue.

Updating status preserves labels: it removes only labels matching `/^status:/` and adds `status:{new}`, leaving all non-status labels (type and metadata) in place. For example, an issue with `["status:researched", "Improvement", "priority:high"]` set to `planned` loses `status:researched`, gains `status:planned`, and keeps `Improvement` and `priority:high`. `/revert` to the original state removes all `status:` labels and adds none, preserving every non-status label; see [Reverting an issue](/workbench/using-it/reverting-an-issue/).

### Labels and colours

Before applying a workbench-managed label, Workbench checks that the label exists (`gh label list --repo {owner}/{repo} --search "{label}"`) and creates it with `gh label create` when absent, using the standard colour and a `Workbench: {category}` description. Existing repository labels keep their own colours; the table shows the standard Workbench creates.

| Label group | Pattern | Colour | Hex | Example |
|---|---|---|---|---|
| Status | `status:{state}` | Blue | `#3172d9` | `status:researched` |
| Priority | `priority:{level}` | Orange | `#d9730d` | `priority:high` |
| Estimate | `estimate:{n}` | Grey | `#6b7280` | `estimate:3` |
| Epic (type) | `Epic` | Purple | `#8250df` | `Epic` |
| Decomposed (status) | `status:decomposed` | Dark grey | `#4a4a4a` | `status:decomposed` |
| Needs revision (status) | `status:needs-revision` | Blue | `#3172d9` | `status:needs-revision` |
| Feature/Improvement | `Feature`, `Improvement` | Green | `#0e8a16` | `Feature` |

Type labels (`Epic`, `Feature`, `Improvement`) and metadata labels (`priority:*`, `estimate:*`) do not use the `status:` prefix and are never removed by status transitions. `Epic` is a permanent type marker; `status:decomposed` is a terminal status for a decomposed epic with no further workflow steps. Sub-issues created by decomposition start with no `status:` label.

Priority levels are `urgent`, `high`, `medium`, `low`, and estimates are any integer. Both are metadata labels managed by the skill: agents read and set them, replacing the old label when it changes. Workflow steps do not read them.

### Dependencies and sub-issues

GitHub Issues has no native blocking relationship. Dependencies are tracked with paired comment markers, each on its own line within a standard issue comment: `<!-- workbench:blocked-by:#42 -->` on the blocked issue and `<!-- workbench:blocks:#42 -->` on the blocking issue. Before a dependency is applied, cycle detection runs and hard-stops if it finds a loop:

```text
Cycle detected: #{A} → #{B} → ... → #{A}
Cannot set #{B} as blocker for #{A} — this would create a circular dependency.
```

Epics can be decomposed into GitHub sub-issues by the ticketer:

1. Save the original issue body as an `Original PRD:` document comment (`### Original PRD: {issue_id}`).
2. Replace the issue body with the epic template: `## Purpose`, `## Scope`, a `## Sub-Issues` table with columns `# | Issue | Depends On`, `## Implementation Order` and `## Notes`.
3. Apply the `Epic` label and `status:decomposed`.
4. Create each sub-issue and link it to the parent with the sub-issues API.
5. Post dependency comments from the `Depends On` column of the table.

Sub-issues start with no `status:` label, so the workflow begins on each individually, and the decomposed issue stops at `status:decomposed`. See [The workflow](/workbench/using-it/workflow/) and [Workflow steps](/workbench/configuring-it/workflow-steps/) for status and flow detail.

The repository must have sub-issues enabled. When the sub-issues API returns 404 or 422, the skill surfaces:

```text
Sub-issues API not available for this repo — enable it at https://github.com/{owner}/{repo}/settings/features
```

### Issue references

Use the issue URL format `https://github.com/{owner}/{repo}/issues/{number}` when referencing issues in documents and plans.

The first commit carries the trailer `Delivers #{number}` (for example `Delivers #42`). `Delivers` deliberately avoids GitHub's auto-close keywords (`Closes`, `Fixes`, `Resolves`) so closing an issue stays a manual step after review. See [Agents](/workbench/using-it/agents/) and [The workflow](/workbench/using-it/workflow/) for when the trailer is applied.

Branch names use the format `feature/{number}-{slug}` with the bare issue number and no `#` (for example `feature/42-add-github-skill`), avoiding shell and git escaping issues.

## Passing the repository with an issue number

GitHub issue numbers are unique only within a repository, unlike Linear identifiers (`{PREFIX}-{NUMBER}`, for example `PAP-1234`) that are unique across the workspace. A bare issue number such as `54` is therefore ambiguous without a repository. See [Linear](/workbench/configuring-it/linear/) and [Slash commands](/workbench/using-it/slash-commands/) for the identifier comparison.

Workbench resolves the repository once at agent startup and passes the `owner/repo` tuple to every subsequent `gh` command for that issue. Resolution is three-tier:

1. **Invocation input** (primary) — the `owner/repo` supplied with the command, where the command accepts it; currently only `/revert`'s optional `owner/repo` argument.
2. **Current repository fallback** — `gh repo view --json nameWithOwner --jq '.nameWithOwner'`, which returns the default repository set by `gh repo set-default {owner}/{repo}`.
3. **Ask the user** — if neither source provides `owner/repo`, Workbench asks with:

   ```text
   No repo specified. Provide as `{owner}/{repo}` or run `gh repo set-default {owner}/{repo}`
   ```

Which commands accept `owner/repo`:

| Command | Accepts `owner/repo`? |
|---|---|
| `/revert <issue-id> [state] [owner/repo]` | Yes — optional `owner/repo`; any argument containing `/` is treated as `owner/repo`. |
| `/implement <issue-id> [stop-step]` | No — uses the current repository or asks. |
| `/ticket <issue-id>`, `/research <issue-id>`, `/plan <issue-id>`, `/execute <issue-id>`, `/review <issue-id>`, `/document <issue-id>` | No — uses the current repository or asks. |
| `/commit [issue-id]` | No — uses the current repository or asks. |

None of the other commands accept an `owner/repo` argument; their repository resolution uses the current repository or asks. `/revert` fails with `Usage: /revert <issue-id> [state] [owner/repo]` for missing, extra or unrecognised arguments. See [Reverting an issue](/workbench/using-it/reverting-an-issue/) for revert behaviour and [Slash commands](/workbench/using-it/slash-commands/) for the parsing rules.

For example, set a default repository and then use the commands without a repository:

```bash
gh repo set-default acme/app
```

```text
/implement 54
```

Or pass the repository directly to `/revert`, where it is accepted:

```text
/revert 54 reviewed buildhaus/workbench
/revert 54 acme/app
```

When Workbench asks for the repository, answer with `acme/app`.

Some older documentation shows `owner/repo` after `/implement`. Current `/implement` takes an issue ID and an optional stop-step, and only `/revert` accepts `owner/repo`. This page describes current behaviour.

## Common problems

| Message or symptom | Cause | What to do |
|---|---|---|
| ``GitHub CLI is not authenticated. Run `gh auth login` first.`` | The workflow agent's skill startup check found `gh auth status` failing | Run `gh auth login` and retry. |
| ``gh CLI is not authenticated. Run `gh auth login` first.`` | `workbench setup` found `gh` not logged in | Run `gh auth login` and retry. See [Installation](/workbench/start-here/installation/). |
| `GitHub Projects V2 is not supported by the github-issues PM skill.` / `The target repo '{owner}/{repo}' has GitHub Issues disabled.` / `Switch to a repo with Issues enabled, or configure a different project management tool.` | The repository has Issues disabled or uses Projects V2 | Enable Issues in the repository Settings → Features page, or switch `project_management`. |
| `` No repo specified. Provide as `{owner}/{repo}` or run `gh repo set-default {owner}/{repo}` `` | No repository supplied and no default repository | Run `gh repo set-default {owner}/{repo}`, pass `owner/repo` where accepted (`/revert`), or answer the prompt. |
| Wrong repository selected: issue not found, or documents posted to another repository | `gh repo set-default` or the current repository points at another repository | Run `gh repo set-default {owner}/{repo}` or confirm the prompt value. |
| `Status-ticket validation failed` with `Found: ...` and `Reason: multiple values \| invalid value` | The issue has multiple `status:` labels or a non-canonical status label | Keep exactly one allowed `status:` label, or remove all `status:` labels to reset to the start state. See [Workflow steps](/workbench/configuring-it/workflow-steps/) and [The workflow](/workbench/using-it/workflow/). |
| ``The `status:` label is currently `{status}`, not `{expected}`. {Operation} is intended to run after {previous step}. Do you want to proceed anyway?`` | The issue is not at the expected status for the operation | Confirm whether to proceed, or set the status to the expected value. See [The workflow](/workbench/using-it/workflow/). |
| Label creation fails when setting a label | The label does not exist and `gh label create` cannot create it (for example, missing permissions) | Create the label in the repository, or fix the `gh` token permissions. |
| `Sub-issues API not available for this repo — enable it at https://github.com/{owner}/{repo}/settings/features` | The repository's sub-issues feature is not enabled | Enable it on the linked settings page. |
| The issue is closed but the workflow still reads a status label, or the status looks wrong | Status is labels only; GitHub's `open`/`closed` state is ignored | Change the `status:` label rather than the issue state. |
| A document cannot be edited, or a duplicate appears | Documents are append-only comments; follow-ups are new comments with `(part N)` | Post a new document through the workflow or use `/revert`; do not edit comment bodies by hand. |
| `/revert` left a comment in place | Only workbench document comments (including split parts and `(part N)` follow-ups) are deleted; human comments, dependency markers and `Original PRD` documents are kept | See [Reverting an issue](/workbench/using-it/reverting-an-issue/) for what `/revert` deletes and keeps. |
| Dependency cycle error (`Cycle detected: ...` / `Cannot set ... as blocker ...`) | An existing dependency path creates a cycle | Remove the conflicting dependency. |
| `` No project management tool configured. Add `project_management: <tool>` to `.workbench/settings.yml` `` | `.workbench/settings.yml` is missing `project_management` | Add the key with `github-issues` (or another tool). See [`settings.yml`](/workbench/reference/settings-yml/). |

For general problems see [Troubleshooting](/workbench/reference/troubleshooting/). For problems owned by other pages see [Workflow steps](/workbench/configuring-it/workflow-steps/), [The workflow](/workbench/using-it/workflow/), [Slash commands](/workbench/using-it/slash-commands/) and [Reverting an issue](/workbench/using-it/reverting-an-issue/).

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
- [Linear](/workbench/configuring-it/linear/) — Linear setup and status labels.
- [`settings.yml`](/workbench/reference/settings-yml/) — the settings file reference.
- [CLI commands](/workbench/reference/cli-commands/) — the `workbench` CLI reference.
- [Troubleshooting](/workbench/reference/troubleshooting/) — common problems and fixes.
- [Installation](/workbench/start-here/installation/) — installing Workbench.
