---
title: Reverting an issue
---

`/revert` rolls an issue back to an earlier workflow state, or to its original state when no state is given, by removing the artefacts later steps produced, resetting code when the target precedes code implementation, and restoring or removing the status label. It is user-invoked only and never run by `/implement`.

A revert is destructive, so it always presents a complete plan and waits for explicit confirmation (`Proceed with this revert?`) before changing anything; anything other than an affirmative confirmation cancels with no changes. It is flow-agnostic: steps, statuses and artefacts are derived at run time from the resolved workflow and the agent bodies.

This page is the procedure companion to [The workflow](/workbench/using-it/workflow/), which explains the flow and status model, [Slash commands](/workbench/using-it/slash-commands/), which is the command reference for arguments, options and examples, and [Agents](/workbench/using-it/agents/), which covers reverter agent detail. This page owns the revert procedure.

## When to use /revert

- **Go back to a previous status** after later steps have run — for example after a review asks for changes and you would rather return to an earlier step.
- **Discard later step documents and local copies** and re-run from a clean state.
- **Return an issue to its original state** before any workflow artefacts.
- **Remove already-produced artefacts** for an issue with no status label (with an omitted state).
- **Not for moving forward** — to continue the workflow use `/implement`; to sync managed files use `workbench sync`. See [Syncing updates](/workbench/using-it/syncing-updates/).

A few rules always apply:

- `/revert` is user-invoked only and never run by `/implement`. It is outside the orchestrator and is unaffected by step conditions.
- It is destructive: it always presents a complete plan and asks `Proceed with this revert?` before changing anything; anything other than an affirmative cancels with no changes.
- Reverting when nothing would change is a no-op and makes no changes (the target equals the current status, or reverting to original when no artefacts exist).
- It never modifies the issue title or description.

## What /revert deletes, resets and keeps

| Artefact | On reverting | Notes |
|---|---|---|
| Project management documents | Deletes documents from reverted status points, no-status steps and orchestrator artefacts | Keep artefacts at or before the target and `Original PRD:` documents |
| Local `thoughts/` files | Deletes files matching the reverted steps' patterns for the exact issue ID | Only existing files; other issues untouched |
| Code and commits | Resets only when the target precedes code implementation | Kept at or after the code-producing step's status point |
| Status label | Restores the target status label, or removes all status labels for original | Non-status labels always preserved |
| Always kept | Issue title and description, non-status labels, human comments, dependency markers, `Original PRD:` documents | Never deleted or edited |

### Project management documents

- Deletes the workbench documents belonging to the reverted status points, including `(part N)` follow-up titles and multi-comment split parts, using the PM skill's deletion mechanics (full-body, paginated listing; each follow-up or split part is deleted separately).
- Every actual revert also treats orchestrator-produced artefacts (the `Implementation Report:` document) as reverted and removes non-code artefacts of steps without a status. Artefacts belonging to steps whose status point lies at or before the target are kept.
- Reverting to original deletes every step's artefacts, including the `Ticket:` document(s) and their local copies.
- **Never deletes:** `Original PRD:` documents; document types not attributable to a step or orchestrator artefact; dependency marker comments (`workbench:blocked-by` / `workbench:blocks`); human comments.
- It never updates or edits existing documents — deletion is the documented append-only exception for `/revert`, and no new document is posted.
- **PM capability limit:** on Linear, document deletion is not supported, so `/revert` stops before deleting anything, reports the limitation clearly and makes no changes (no document, label, description or relation mutation). See [Linear](/workbench/configuring-it/linear/) for setup and status-label detail.

### Local files

- Deletes files under `thoughts/` from the directories and naming patterns declared by the reverted steps' agent bodies, scoped to the exact `{issue_id}_` prefix (so `88` never matches `880`).
- Deletes only files that exist. Files belonging to other issues are untouched.
- Includes the ticket's local copy when reverting to original.
- In the default flow the shipped agent bodies declare `thoughts/tickets/`, `thoughts/research/`, `thoughts/plans/`, `thoughts/executions/` and `thoughts/reviews/`, but the reverter derives the patterns at run time rather than from a fixed list.

### Code and commits

- The reverter identifies the code-producing step(s) from the agent bodies. In the default flow the `execute` step produces code and the `commit` step records it, and a commit-making step's commits attach to the code-producing step.
- **Keep working tree and commits untouched** when the target is at or after the code-producing step's `status` point (in the default flow, target `implemented` or later).
- **Revert code** when the target is original or strictly before the code-producing step's `status` point:
  - Find issue-associated commits reachable from `HEAD` on the current branch whose message contains an exact `Delivers {issue_id}` trailer line (for numeric GitHub IDs, accept `Delivers #{issue_id}`; exact trailer matching so `88` never matches `880`; never treat `Relates to` or other reference styles as issue commits).
  - If at least one exists, the base commit is the first parent of the earliest such commit. `git reset --hard <base>` resets to that base and discards every commit after it, including interleaved non-issue commits. Every discarded commit is listed in the plan.
  - If no issue-associated commit exists on the current branch, there is no base commit. If tracked working-tree changes exist, they are discarded with `git reset --hard HEAD` only after confirmation.
  - `git reset --hard` does not remove untracked files. Untracked files from `git status --porcelain` are listed in the plan and deleted only when you explicitly confirm each path. It never runs an unscoped `git clean`.
  - It never touches `projects/` or `resources/` submodules, never creates or switches branches, never commits and never pushes.
- With multiple code-producing steps, the plan warns prominently, lists every discarded commit and requires explicit confirmation; declining cancels with no changes.

### Status label

- For a state target, the label is ensured (created if absent), the current `status:` label(s) are removed and the target status label is added, preserving all non-status labels.
- For original (omitted state), all status labels are removed and none is added; all non-status labels are preserved; the ensure-label step is skipped since no label is applied.
- The status label is set last; if an earlier action fails, the target status is not set.

### What is always kept

- The issue title and description (never modified).
- Non-status labels.
- Human comments.
- Dependency markers (`workbench:blocked-by` / `workbench:blocks`).
- `Original PRD:` documents.
- Artefacts at or before the target state.
- Code and commits at or after the code-producing step's status point.

What `/revert` never does: it does not modify the title or description; posts no new project management document or comment and writes no new local file; never commits or pushes; never creates or switches branches; never touches `projects/` or `resources/` submodules; never runs an unscoped `git clean`.

## How a revert runs

### Target and state validation

The reverter validates the issue's current status and the requested target before building any plan:

| Current state | What `/revert` accepts |
|---|---|
| Malformed status (multiple `status:` labels or a value outside the allowed set) | Stops with the status-validation error and makes no changes |
| `decomposed` | Refused — the issue has sub-issues and must be reverted individually — and makes no changes |
| `needs-revision` | Accepted; the revised step comes from the latest review document's `Step` header (asks which reviewed step if it cannot tell); valid targets are progression points strictly earlier than that step's completion status, plus original |
| No status label | Only original (omitted `state`) is valid; an explicit `state` is refused. Omitted state removes any agent artefacts present or reports a no-op when none exist |
| A normal status | Valid explicit targets are progression points strictly earlier than the current status point, plus original; a target equal to the current status is a no-op and makes no changes |
| A status belonging to a disabled step | Its position comes from the full configured flow order including disabled steps; valid targets are the enabled progression points strictly earlier than that position, plus original (only original if none lie earlier) |

- A target later than the current status, a step name, `needs-revision`, `decomposed` or any other unrecognised value is refused with a clear error listing the valid targets for the issue and noting that omitting the state reverts to original.
- Any invalid input makes no changes.
- The PM skill's status guard does not block an intentional backward revert — its valid-but-unexpected warning is satisfied by the explicit revert plan and confirmation.

### The plan

Before changing anything, `/revert` presents a complete plan containing:

- the issue ID and title;
- the current status and target state (or original);
- the resolved flow and the derived artefact mapping — which steps/points are reverted and which are kept;
- every project management document to delete, with its title and comment/document ID;
- every local file to delete;
- the git base commit and the full list of commits to discard (including interleaved non-issue commits), or the no-base-commit case;
- uncommitted/untracked working-tree warnings;
- the label change (the target status label, or removal of all status labels for original).

The plan's shape is illustrative, for example:

```text
Revert issue 54 — Add widget caching (reviewed → implemented)
Flow: default (ticket → research → plan → execute [review] → commit)
Reverted points: reviewed (execute review gate)
Delete documents:
  - Review: 54 - execute (round 1) (comment 123456)
Delete local files:
  - thoughts/reviews/54_execute_round1_review.md
Code and commits: kept (target is at or after implemented)
Status label: status:reviewed → status:implemented
Proceed with this revert?
```

### Confirmation, execution and failure

The reverter asks exactly **`Proceed with this revert?`** and waits. Anything other than an affirmative confirmation cancels with no changes and reports that the revert was cancelled.

After confirmation it executes in this order:

1. Delete the confirmed project management documents.
2. Delete the confirmed local files (explicit paths only).
3. Perform the confirmed git reset, tracked-change discard and any explicitly confirmed untracked-file deletions.
4. Set the status label last.

If any earlier action fails, the reverter stops, reports what succeeded and what failed, and does not set the target status. On success it prints a concise summary of what was deleted and reset and the resulting status. It posts no new project management document or comment and writes no new local file, leaving the issue exactly as it would have been at the target state.

The `/revert` command relays reverter questions to you and resumes it until completion. It works in a fresh session: session context may be used as supplementary evidence, but every claim is verified against project management state and git state.

The possible outcomes are:

- **Completed** — the plan was confirmed and executed.
- **Cancelled** — anything other than an affirmative confirmation; no changes.
- **No-op** — the target equals the current status, or original with no artefacts; no changes.
- **Failed** — an action failed; the reverter reports what succeeded and what failed and does not set the target status.

### Flow-agnostic behaviour

- The reverter resolves the workflow from `.workbench/settings.yml`, falling back to the default flow when it is absent. It reads the relevant agent bodies and derives document prefixes and markers, local file patterns and which steps change code or create commits at run time. Do not treat any one list of statuses or documents as fixed.
- The progression is built from the enabled steps' `status` points followed by each step's `review.status` when present, with original below the first. Steps without a status have no progression point (their non-code artefacts are removed on every actual revert).
- A status point strictly after the target is reverted; the target and earlier points are kept. A step's own agent artefacts belong to its `status` point; a review gate's artefacts belong to its `review.status` point.
- See [Workflow steps](/workbench/configuring-it/workflow-steps/) for configuration and [Agents](/workbench/using-it/agents/) for agent detail.

For the default flow, the progression is:

```text
original → open (ticket) → researched (research) → planned (plan) → implemented (execute) → reviewed (execute review gate)
```

The default `commit` step has no status, and its commits attach to the code-producing `execute` step.

## Examples

The command form is:

```text
/revert <issue-id> [state] [owner/repo]
```

- `issue-id` (required) — the issue to revert. Claude Code normalises it to uppercase, for example `pap-123` → `PAP-123`.
- `state` (optional) — case-insensitive and normalised to lowercase, validated by the reverter against the issue's resolved flow. Omitted means revert to the original state.
- `owner/repo` (optional, for GitHub Issues) — any argument containing `/` is treated as `owner/repo`.
- Extra or unrecognised arguments fail with `Usage: /revert <issue-id> [state] [owner/repo]` and do not spawn the agent. The wrapper does not validate `state`.

```text
/revert 54
/revert 54 reviewed
/revert 54 reviewed buildhaus/workbench
/revert PAP-1234 researched
```

See [Slash commands](/workbench/using-it/slash-commands/) for the full command reference.

### GitHub Issues and Linear

With **GitHub Issues**, issue IDs are numeric, such as `54`, and Workbench needs `owner/repo`. It resolves the repository from the invocation input (`/revert`'s optional `owner/repo`), then from the current repository, then by asking you for `owner/repo`:

```text
/revert 54 reviewed buildhaus/workbench
```

With **Linear**, identifiers such as `PAP-1234` are unique across the workspace, so no repository is needed. Remember Linear's document-deletion limitation: `/revert` stops before changing anything and reports it. See [GitHub Issues](/workbench/configuring-it/github-issues/) and [Linear](/workbench/configuring-it/linear/) for setup and status-label detail.

### Reverting reviewed to implemented

The following are illustrations for the default flow; the reverter derives the actual steps, statuses and artefacts from the resolved flow.

Reverting from `reviewed` to `implemented` (for example `/revert 54 implemented`):

- Keeps code, commits and execution-step artefacts.
- Deletes review-gate artefacts (the `Review:` document(s) and local review copies).
- Sets `status:implemented`.

### Reverting to an earlier status

Reverting to an earlier status such as `researched` (for example `/revert 54 researched`):

- Deletes plan, execution and review artefacts and reports.
- Resets to the parent of the earliest `Delivers` commit.
- Sets `status:researched`.

### Reverting to the original state

Reverting to the original state with no state (`/revert 54`):

- Deletes all workbench documents including `Ticket:` documents.
- Deletes all `thoughts/` copies for the issue.
- Resets code.
- Removes all status labels.
- Leaves the original title/description, non-status labels, human comments and dependency markers.

## Related pages

- [The workflow](/workbench/using-it/workflow/) — how the flow, status model, resume and gates work.
- [Slash commands](/workbench/using-it/slash-commands/) — command arguments, options and examples.
- [Agents](/workbench/using-it/agents/) — the agent behind each step.
- [Your first issue](/workbench/start-here/first-issue/) — a worked walkthrough of the default workflow.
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
