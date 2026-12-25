---
title: Your first issue
---

This page walks one issue from newly created to committed changes with `/implement`, following the default five-step workflow on a workbench created by `workbench init`: ticket, research, plan, execute with a code review, and commit.

Command output and the exact questions you are asked vary between issues and runs, so the excerpts below are illustrative. You can also run each step on its own; this walkthrough uses `/implement`, which orchestrates them. See [Slash commands](/workbench/using-it/slash-commands/) for the individual commands and [The workflow](/workbench/using-it/workflow/) for how the steps fit together.

## Before you start

- Workbench is installed and you have created a workbench with `workbench init` — see [Installation](/workbench/start-here/installation/) and [CLI commands](/workbench/reference/cli-commands/).
- You understand what a workbench is — see [What is Workbench](/workbench/start-here/what-is-workbench/).
- A project management tool is connected and authenticated: GitHub Issues or Linear — see [GitHub Issues](/workbench/configuring-it/github-issues/) and [Linear](/workbench/configuring-it/linear/).
- You have OpenCode or Claude Code available to run slash commands — see [Installation](/workbench/start-here/installation/).
- You run the commands from the workbench root.

## The example issue

For this walkthrough, imagine a newly created issue in the `acme/app` repository. It has no `status:` label yet:

```text
Title: Add a --dry-run flag to the import command

Description: Add a --dry-run flag to the import command so a run shows what
would be imported without writing anything. Update the help text to mention
the flag.

Labels: none
```

This is a small, language-neutral change. Use whatever issue you are actually working on in your own repository; the steps are the same.

## Run `/implement`

Start the workflow by running:

```text
/implement 42
```

`/implement` reads the issue's `status:` label to decide where to begin. Because issue 42 has no label yet, it starts at the `ticket` step and continues through the remaining steps. See [Slash commands](/workbench/using-it/slash-commands/) for the full command reference.

With GitHub Issues, Workbench also needs to know which GitHub repository holds the issue. It uses the current repository, and if it cannot tell which repository the issue belongs to it asks you for `owner/repo` — for this walkthrough, answer `acme/app`. See [GitHub Issues](/workbench/configuring-it/github-issues/) for setup detail.

With Linear, pass the issue identifier on its own, for example `/implement PAP-1234`. See [Linear](/workbench/configuring-it/linear/).

## What happens at each step

| Step | Agent | What it does | Status label |
|---|---|---|---|
| `ticket` | `ticketer` | Structures the issue into a ticket, asking about scope and acceptance criteria | `status:open` |
| `research` | `researcher` | Searches the codebase for the relevant code and records findings | `status:researched` |
| `plan` | `planner` | Writes a phased implementation plan and confirms the approach with you | `status:planned` |
| `execute` | `executer`, then `reviewer` | Implements the plan, then reviews the work against the plan | `status:implemented`, then `status:reviewed` |
| `commit` | `committer` | Creates conventional commits after you confirm | no status change |

Status labels are how `/implement` knows where to resume: the orchestrator sets them as steps complete, while running a single stage command on its own does not change them. See [The workflow](/workbench/using-it/workflow/) for the status model and [Agents](/workbench/using-it/agents/) for agent detail.

The default flow has five steps; a workflow can include optional steps too, such as a documentation step — the generic documentation agent is available in every workbench and the step is switched on in configuration. See [Workflow steps](/workbench/configuring-it/workflow-steps/).

### Ticket

`/implement` announces the step and runs the `ticketer` agent on issue 42. You will see a brief step announcement and possibly a few questions about the problem, the expected behaviour, acceptance criteria and scope. The orchestrator answers non-critical questions itself; blocking or critical ones come to you (see [Where you may be asked for input](#where-you-may-be-asked-for-input)). It then shows a summary of the structured ticket.

The step produces a `Ticket:` document on the issue and a local convenience copy under `thoughts/tickets/`.

**Status label:** none → `status:open`

### Research

The `researcher` agent searches the codebase for the `import` command, its flags, help text and tests, and records what it finds and what still needs investigating. You will see the step announcement and a short summary of the areas searched and the key findings. The agent may ask a clarification question.

The step produces a `Research:` document on the issue and a local copy under `thoughts/research/`.

**Status label:** `status:open` → `status:researched`

### Plan

The `planner` agent turns the ticket and research into a phased implementation plan and asks you to confirm the plan's structure. A question might look like this (illustrative; questions vary by issue):

```text
Planner: Should the --dry-run flag go in the shared CLI options or only on the
import command?

You: Only on the import command — the other commands don't write data.
```

The step produces a `Plan:` document on the issue and a local copy under `thoughts/plans/`.

**Status label:** `status:researched` → `status:planned`

### Execute and code review

The `executer` agent implements the plan, changing code in the working tree and recording execution notes. When it succeeds, `/implement` sets `status:implemented` and runs the review gate: the `reviewer` agent checks the work against the plan using the `code` rubric.

You will see the execute announcement and progress, then the review round. If the reviewer passes the work, the run continues to commit. If it requests revisions (up to `max_review_rounds`, default 2), the executer is asked to fix the findings and the review runs again. If it escalates or reaches the revision cap, the status becomes `status:needs-revision` and the run stops (see [Where you may be asked for input](#where-you-may-be-asked-for-input)). See [Review gates and rubrics](/workbench/configuring-it/review-gates-and-rubrics/) for how gates work. Workbench also writes an `Implementation Report:` document for the run, covered in [What is produced along the way](#what-is-produced-along-the-way).

The step produces `Execution Notes:` and `Review:` documents on the issue, local copies under `thoughts/executions/` and `thoughts/reviews/`, and code changes in the working tree.

**Status label:** `status:planned` → `status:implemented` (after implementation) → `status:reviewed` (after the review passes)

### Commit

The `committer` agent groups the changes into logical commits with conventional commit messages and shows you the plan. You will see the proposed commits and a confirmation question such as `I plan to create 1 commit(s) with these changes. Shall I proceed?`. The committer never commits without your explicit confirmation.

The step produces git commits; the first commit carries the `Delivers #42` trailer. This step is statusless, so the `status:` label stays `status:reviewed`.

**Status label:** `status:reviewed` (unchanged; `commit` has no status)

## What is produced along the way

- **Project management documents recorded on the issue:** `Ticket:`, `Research:`, `Plan:`, `Execution Notes:`, `Review:`, and the `Implementation Report:` created on every `/implement` run (including partial runs). Documents are append-only; follow-ups add `(part N)`. On GitHub Issues they appear as issue comments.
- **Status-label updates on the issue:** `status:open`, `status:researched`, `status:planned`, `status:implemented` and `status:reviewed`, plus `status:needs-revision` when a review asks for changes. `commit` changes no status.
- **Local convenience copies:** under `thoughts/tickets/`, `thoughts/research/`, `thoughts/plans/`, `thoughts/executions/` and `thoughts/reviews/`. The project management tool remains the source of truth; agents read documents from the issue, not these files.
- **Code changes** in the working tree.
- **Git commits** created by the commit step, with conventional commit messages and `Delivers #42` on the first commit.

## Where you may be asked for input

### Agent questions and escalations

Workflow agents may ask questions during a step. The orchestrator auto-answers non-critical questions when it is confident and within the configured limit, and escalates blocking or critical decisions to you one at a time with concise options and a recommended default. An escalation might look like this (illustrative; messages vary by issue):

```text
The plan can add --dry-run to the shared option parser (affecting import and
export) or only to the import command.

1. Add --dry-run to the import command only (Recommended default)
2. Add --dry-run to the shared option parser

Which would you like?
```

You can answer with a number or describe what you prefer. See [Agents](/workbench/using-it/agents/) for agent detail.

### Review gate

After `execute`, the reviewer checks the work against the plan and returns `pass`, `revise`, or `escalate`. A `revise` sends the findings back to the executer for up to `max_review_rounds` rounds (default 2). On an `escalate` verdict or once the revision cap is reached, the status becomes `status:needs-revision`, the run stops, and you address the findings and run `/implement 42` again. On resume, `/implement` re-runs the review first and only asks the executer to revise if the new review still requests changes. See [Review gates and rubrics](/workbench/configuring-it/review-gates-and-rubrics/).

### Manual review gates

A workflow step can set `manual_review: true` to pause for your explicit approval. See [Review gates and rubrics](/workbench/configuring-it/review-gates-and-rubrics/) and [Workflow steps](/workbench/configuring-it/workflow-steps/).

## Stopping early and resuming

`/implement <issue-id> [stop-step]` stops after a named enabled step or the `review` alias, which stops after the code review passes. For example:

```text
/implement 42 plan
```

stops after the plan step with `status:planned`. Stop-step names are case-insensitive and validated before any agent runs; a stop point earlier than the current status fails fast with an error. See [Slash commands](/workbench/using-it/slash-commands/).

Running `/implement 42` again resumes from the issue's status label — for example, `status:planned` resumes at `execute`. A run that stops because a step is blocked or a review escalates resumes the same way: address what was asked, then run `/implement 42` again. See [Troubleshooting](/workbench/reference/troubleshooting/).

## What next

- Review the commits and open a pull request. The pull request template includes a "Docs updated, or not needed" checkbox.
- If the issue needs rolling back, use `/revert` — see [Reverting an issue](/workbench/using-it/reverting-an-issue/).
- Start the next issue by running `/implement` on it — see [The workflow](/workbench/using-it/workflow/).
