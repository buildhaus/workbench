---
title: Agents
---

Each workflow step runs a dedicated sub-agent. The agents' shared instructions live in `.workbench/workflow/agents/*.body.md`, so the same agents and behaviour are available in OpenCode and Claude Code.

`/implement` is not a workflow agent. It is the orchestrator command and implement skill that resolves and validates the flow, dispatches each step's `agent` (and its review gate's `review.agent`), owns status changes, runs gates and writes the `Implementation Report:`. See [The workflow](/workbench/using-it/workflow/) for the flow and status model, and [Slash commands](/workbench/using-it/slash-commands/) for command arguments and examples. This page owns agent detail: what each agent reads, produces and will and will not do.

## Agents at a glance

| Agent | Runs in | Role | Produces |
|---|---|---|---|
| `ticketer` | `ticket` step / `/ticket <issue-id>` | Turns the issue into a structured ticket | `Ticket:` document, local copy |
| `researcher` | `research` / `/research <issue-id>` | Investigates the codebase and context for the ticket | `Research:` document, local copy |
| `planner` | `plan` / `/plan <issue-id>` | Settles design decisions and writes a phased plan | `Plan:` document, local copy |
| `executer` | `execute` / `/execute <issue-id>` | Implements the plan in the working tree and records progress and deviations | `Execution Notes:` document, local copy, code changes |
| `reviewer` | Review gate / `/review <issue-id>` | Reviews the target against a rubric and returns a verdict | `Review:` document, local copy, report |
| `committer` | `commit` / `/commit [issue-id]` | Groups changes into atomic conventional commits after confirmation | Git commits with the `Delivers` trailer |
| `documenter` | Optional `document` step / `/document <issue-id>` | Updates the repository's documentation or reports `Nothing to update` | Report only |
| `reverter` | `/revert <issue-id> [state] [owner/repo]` (user-invoked only) | Rolls an issue back to an earlier or original state | No new document or file; removes later artefacts on confirmation |

## Workflow agents

### `ticketer`

**Role.** Turns an issue into a structured ticket through targeted questions and scope-boundary exploration.

**Inputs.** The issue ID (required), plus the issue's title, description, labels, parent and existing documents, including any earlier `Ticket:` documents. The issue description is original context, not the final ticket; parent content provides context but is not duplicated.

**Produces.** A `Ticket: {issue_id} - {subject}` project management document (follow-ups use `(part N)` and are complete on their own) and a local convenience copy at `thoughts/tickets/{issue_id}_{snake_case_subject}.md`.

**What to expect.** Asks numbered questions in rounds to find scope boundaries, then writes a structured ticket covering requirements, current and desired state, research context and success criteria. Never modifies the issue description or updates earlier documents, makes no code changes or commits, and does not change status.

### `researcher`

**Role.** Investigates the codebase and context for the ticket and synthesises its findings.

**Inputs.** The issue ID (required), the latest `Ticket:` document and the issue description — or the description alone when no `Ticket:` document exists. Never reads the ticket from local files.

**Produces.** A `Research: {issue_id} - {topic}` project management document and a local copy at `thoughts/research/{issue_id}_{topic}.md`; follow-ups add `(part N)` as new documents and files.

**What to expect.** Runs a three-phase helper pipeline — locate, pattern-find, analyze — when subagents are available, waiting after each phase and running same-type helpers in parallel without mixing types. When subagents are unavailable it performs the research directly and explains the fallback. Prioritises live code as the source of truth and cites file paths and line numbers. Makes no code changes or commits and does not change status.

### `planner`

**Role.** Settles design decisions and writes a phased implementation plan, confirming the approach with you before writing the detailed plan.

**Inputs.** The issue ID (required), the latest ticket and all issue documents. Never reads local `thoughts/` files as inputs.

**Produces.** A `Plan: {issue_id} - {descriptive_name}` project management document and a local copy at `thoughts/plans/{issue_id}_{descriptive_name}.md`; follow-ups use `(part N)`.

**What to expect.** May spawn helper agents for research and deeper investigation. Asks focused questions only where code investigation cannot answer them, presents an outline first and asks for feedback before writing the detailed plan, and follows the `clean-code` skill. Never updates earlier documents, makes no code changes or commits, and does not change status.

### `executer`

**Role.** Implements the latest `Plan:` document phase by phase in the working tree, verifies each phase and records deviations and decisions.

**Inputs.** The issue ID (required) and all issue documents. Requires a `Plan:` document — if none exists it stops and reports that `/plan` must run first. Uses the latest `Execution Notes:` to resume completed phases, and never reads local `thoughts/` files.

**Produces.** Code changes in the working tree, an `Execution Notes: {issue_id}` project management document (follow-ups use `(part N)`, each complete on its own) and a local copy at `thoughts/executions/{issue_id}_execution_notes.md`.

**What to expect.** Derives a todo list, implements phases sequentially, and runs each phase's success criteria (usually `bun run check` where applicable), fixing issues before proceeding. When reality differs from the plan it presents a mismatch block and asks `How should I proceed?`. Records deviations (original plan, actual implementation, reason and impact), follows the `clean-code` skill and handles review feedback. Does not commit and does not change status.

### `reviewer`

**Role.** Runs in the review gate to validate the review target against a rubric and return a verdict with findings. Also runnable directly via `/review`.

**Inputs.** Prompt fields and defaults: `Step: execute`, `Rubric: code`, `Round: 1`, `Post review document: yes`, `Instructions: none`; missing fields use the defaults. Reads `.workbench/workflow/rubrics/{rubric}.yml` and selects the target from the rubric's target — `code` for the implementation, `docs` for changed documentation files, `Ticket` for the latest `Ticket:` against the issue description, `Plan` for the latest `Plan:` against `Ticket:` and `Research:`, `Research` for a light confirmation, and another document type for the latest document of that type against `Ticket:`.

**Produces.** A `Review: {issue_id} - {step} (round {round})` project management document when `Post review document` is `yes`, and a local copy at `thoughts/reviews/{issue_id}_{step}_round{round}_review.md`. Always returns the full report in its output.

**What to expect.** The verdict is exactly one of `pass`, `revise` or `escalate`. The report starts with `- Verdict:`, `- Step:` and `- Round:` lines and `### Findings`; `code` reviews add a validation report with implementation status, automated verification results, findings, manual testing and recommendations, while document rubrics add checklist results (and reviewed files for `docs`). May spawn `codebase-locator` and `codebase-analyzer` for discovery only, keeping all review judgement in the main context. Makes no edits and does not change status — the orchestrator reacts to its verdict. See [Review gates and rubrics](/workbench/configuring-it/review-gates-and-rubrics/) for rubric configuration.

### `committer`

**Role.** Groups working-tree changes into atomic conventional commits and shows the proposed commit plan.

**Inputs.** An optional issue ID, resolved from the prompt, then the branch name (`{PREFIX}-{NUMBER}`, normalised to uppercase). If it still cannot tell, it asks `Is there an issue associated with these changes?`, and omits the trailer if no issue is associated.

**Produces.** Git commits using conventional prefixes, imperative titles of at most 50 characters and 1–5 body bullets wrapped at 72, staged with specific file paths. The first commit carries `Delivers #<n>` for GitHub Issues or `Delivers <issue-id>` for Linear. It shows `git log --oneline -n [N]` and no project management document, local copy or status change.

**What to expect.** Presents the files per commit and full messages, then asks exactly `I plan to create [N] commit(s) with these changes. Shall I proceed?`. Commits only after your explicit confirmation, does not rewrite history unless explicitly asked, and reworks the plan or reports existing commit state on feedback.

### `documenter`

**Role.** Updates the repository's documentation for an issue, or reports `Nothing to update` — a valid, successful outcome. The documentation step is optional and off by default in new workbenches. The `documenter` agent, `/document` command and `docs` rubric are available in every workbench, including those created by `workbench init`, and must be enabled in settings to run as a step.

**Inputs.** `Instructions`, a repository-relative path to repository-specific documentation instructions. When omitted (for example via `/document`) it resolves from the first enabled `documenter` step in `.workbench/settings.yml` (falling back to any `documenter` step). Reads the issue, the latest `Ticket:`, `Research:`, `Plan:` and `Execution Notes:` documents, and the actual changes. If a configured instructions file cannot be read, it stops and reports `failed` naming the path.

**Produces.** A report only — the decision (`updated` or `Nothing to update`), files changed or reviewed, rationale and any verification run — with no project management document, no local copy, no commits and no status change.

**What to expect.** When the ticket or plan asks for documentation, writing it is the work even when there are no working-tree changes; otherwise it updates documentation only where the changes call for it. Follows the instructions file and the existing structure and tone, updates internal links, runs verification where applicable and never commits.

### `reverter`

**Role.** User-invoked only via `/revert` and never run by `/implement`. Rolls an issue back to an earlier workflow state or its original state. It is flow-agnostic, deriving the steps, statuses and artefacts to remove at run time from the resolved workflow and agent bodies.

**Inputs.** `issue_id` (required); optional target `state` — a status from the resolved flow, case-insensitive and normalised to lowercase, where omitting `state` means the original state; and optional `owner/repo` for GitHub Issues.

**Produces.** No new project management document and no new local file. After confirmation it deletes later project management documents and local copies, resets issue commits, and restores the target status label or removes all status labels for the original state (label set last), preserving non-status labels and the issue title and description.

**What to expect.** Validates the current and target state: reverting to the current state is a no-op, `decomposed` is refused, `needs-revision` resolves the reviewed step, and with no status label only the original state is allowed. Because it is destructive, it always presents a complete plan and asks exactly `Proceed with this revert?`, waiting for explicit confirmation; anything other than an affirmative cancels with no changes. It never commits or pushes. See [Reverting an issue](/workbench/using-it/reverting-an-issue/) for the procedure.

## What to expect from any agent

- **Questions and escalation** — agents may ask questions during a step. `/implement` auto-answers non-critical, high-confidence questions within the configured limit and escalates blocking or critical decisions to you one at a time with options and a recommended default; stage commands relay agent questions. See [The workflow](/workbench/using-it/workflow/) and [Slash commands](/workbench/using-it/slash-commands/).
- **Documents and local copies** — project management documents are append-only; follow-ups add `(part N)` and are complete on their own. Local `thoughts/` copies are convenience copies only: the project management tool is the source of truth, and agents do not read local copies as inputs.
- **Status ownership** — workflow step agents never change status. Only `/implement` sets status labels, evaluates step conditions, enforces `manual_review` and runs review and manual gates; stage commands produce the same documents and local copies without changing status. The user-invoked `reverter` restores or removes the status label only as part of a confirmed revert. See [The workflow](/workbench/using-it/workflow/) for statuses, gates and resume rules and [Slash commands](/workbench/using-it/slash-commands/) for the command list.

## Helper agents

| Helper | What it does | Used by |
|---|---|---|
| `codebase-locator` | Finds where code lives; returns files and directories grouped by purpose, not analysis | `researcher`, `planner`, `reviewer` (discovery) |
| `codebase-analyzer` | Analyses how code works: implementation details, data flow and `file:line` references | `researcher`, `planner`, `reviewer` (discovery) |
| `codebase-pattern-finder` | Finds similar implementations, usage examples and existing patterns to model after | `researcher`, `planner` |
| `thoughts-locator` | Discovers relevant documents in `thoughts/` (and `resources/` in configured mode) and categorises them by type | `researcher`, `planner` |
| `thoughts-analyzer` | Extracts high-value, actionable insights from `thoughts/` documents and filters out noise | `researcher`, `planner` |
| `web-search-researcher` | Performs web research and analyses the results; the only helper with web search and fetch permissions | Available helper for web research |

Helper agents are internal subagents, not user-invoked slash commands. They are hidden subagents in OpenCode and mapped in `CLAUDE.md` for Claude Code. They are read-only (the `web-search-researcher` may search and fetch the web) and write no project management documents, local copies or status. Workflow agents use them for discovery and analysis — the researcher's locate → pattern-find → analyze pipeline, the planner's research, and the reviewer for discovery only — and the researcher falls back to direct research when subagents are unavailable.

## Using a custom agent

In `.workbench/settings.yml`, a step's `agent` value and a review gate's `review.agent` value name a body file at `.workbench/workflow/agents/{agent}.body.md`. To use a custom agent, add a body file such as `.workbench/workflow/agents/my-planner.body.md` and point the step's `agent` at `my-planner`. A custom agent can replace a shipped agent without editing the shipped body files:

```yaml
workflow:
  steps:
    - name: plan
      agent: my-planner
      status: planned
```

Flow validation runs before any agent is dispatched. A referenced body file that does not exist fails validation before any agent runs; a review gate's `review.agent` is validated the same way, and a step's `instructions` file must exist too. The failure looks like this:

```text
Workflow validation failed
- Reason: <one line per failed rule>
- Remediation: fix the `workflow` section in .workbench/settings.yml, or remove it to use the default flow
```

In OpenCode, `/implement` uses `.opencode/agent/{agent}.md` when that wrapper exists and otherwise the built-in general-purpose subagent, prompted to load the `workbench-context` skill and read and follow `.workbench/workflow/agents/{agent}.body.md`. In Claude Code, workflow agents are spawned through the Agent tool with the body path in the prompt, and `CLAUDE.md` maps shipped agents and helpers in its Sub-Agent Dispatch Table. A custom agent needs only its body file for the workflow to resolve it; add a wrapper under `.opencode/agent/` if you need to change its OpenCode permissions.

A step's `instructions` field passes a repository-relative file of repository-specific instructions to the step's agent and its review gate; the `documenter` also resolves it when run directly. See [Workflow steps](/workbench/configuring-it/workflow-steps/) for configuration and [`settings.yml`](/workbench/reference/settings-yml/) for the settings reference.

The sync caveat: `.workbench/workflow` and `.opencode` are managed sync paths (`sync.paths`), so `workbench sync` merges source files over same-named local files. A custom file that reuses a shipped name can be overwritten, while a distinct name (like `my-planner.body.md`) survives. `.workbench/settings.yml` is not a sync path. See [Syncing updates](/workbench/using-it/syncing-updates/).

## Related pages

- [The workflow](/workbench/using-it/workflow/) — how the flow, status model, resume and gates work.
- [Slash commands](/workbench/using-it/slash-commands/) — command arguments, options and examples.
- [Your first issue](/workbench/start-here/first-issue/) — a worked walkthrough of the default workflow.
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
