---
title: The workflow
---

Workbench moves an issue through a sequence of steps, each run by a dedicated agent. Progress is recorded as a status label on the issue, so a run can stop at any point and resume later from where it left off.

You can run the whole workflow with `/implement`, or run one step at a time with the stage commands. This page explains how the flow works and how progress is tracked. For a walked example of the default workflow, see [Your first issue](/workbench/start-here/first-issue/); for command arguments and options, see [Slash commands](/workbench/using-it/slash-commands/).

## The default workflow

A new workbench created by `workbench init` starts with a five-step workflow and a review gate on the `execute` step:

| Step | Agent | What it does | Status | Produces |
|---|---|---|---|---|
| `ticket` | `ticketer` | Turns the issue into a structured ticket through questions and scope exploration | `open` | `Ticket:` document |
| `research` | `researcher` | Investigates the codebase and context and records its findings | `researched` | `Research:` document |
| `plan` | `planner` | Settles design decisions and writes a phased implementation plan | `planned` | `Plan:` document |
| `execute` | `executer`, then `reviewer` | Implements the plan, then reviews the work in a review gate | `implemented`, then `reviewed` | `Execution Notes:` and `Review:` documents; code changes |
| `commit` | `committer` | Creates conventional commits after you confirm | none | Git commits with the `Delivers` trailer |

In a little more detail:

- **`ticket`** — `ticketer` turns the issue into a structured ticket through questions about the problem, expected behaviour, acceptance criteria and scope. When it succeeds, the status becomes `open` and it records a `Ticket:` document on the issue.
- **`research`** — `researcher` investigates the codebase and context for the ticket, recording findings, relevant files and what still needs investigating. It sets `researched` and records a `Research:` document.
- **`plan`** — `planner` settles design decisions and writes a phased implementation plan, confirming the approach with you. It sets `planned` and records a `Plan:` document.
- **`execute`** — `executer` implements the plan and records progress and deviations in execution notes, setting `implemented`. A review gate then runs the `reviewer` agent against the `code` rubric; when the review passes, the status becomes `reviewed` and a `Review:` document is logged.
- **`commit`** — `committer` groups the changes into atomic conventional commits after you confirm, with the `Delivers` trailer on the first commit. This step sets no status and produces no project management document.

See [Agents](/workbench/using-it/agents/) for detail on each agent.

The review gate is part of `execute`, not a separate step in the default flow. (`review` is also accepted as a stop-step alias — see [Stopping at a step](#stopping-at-a-step).)

The default review settings are `max_review_rounds: 2` (up to two revisions per run), `log_review_documents: true` (review documents are logged) and `judge: none` (the optional Jev judge is off). See [Review gates and rubrics](/workbench/configuring-it/review-gates-and-rubrics/) and [Jev quality gate](/workbench/configuring-it/jev-quality-gate/) for what these control.

## What each step produces

**Project management documents.** The project management tool is the source of truth for the workflow. Each step except `commit` records a document on the issue: `Ticket:`, `Research:`, `Plan:`, `Execution Notes:`, and a `Review:` document from the review gate when `log_review_documents` is true (the default). Documents are append-only and titled with the issue ID and a subject; follow-ups add `(part N)` and are complete on their own. On GitHub Issues they are stored as issue comments; on Linear they are stored as documents on the issue. See [GitHub Issues](/workbench/configuring-it/github-issues/) and [Linear](/workbench/configuring-it/linear/).

Every `/implement` run also creates an `Implementation Report: <ISSUE_ID> - YYYY-MM-DDTHH-MM-SSZ` document recording per-step outcomes, questions and answers, artefacts and gates. It is created on every run, including partial runs, and is never overwritten.

**Local convenience copies.** Each step also saves a copy under `thoughts/` — `tickets/`, `research/`, `plans/`, `executions/` and `reviews/`. These are convenience copies only: downstream commands read the documents on the issue, not these files. The `Implementation Report:` has no local copy.

**Code changes and commits.** `execute` changes code in the working tree. `commit` creates atomic conventional commits after your explicit confirmation; the first commit carries the issue trailer — `Delivers #42` for GitHub Issues, or `Delivers <issue-id>` for Linear (for example `Delivers PAP-7018`). `Delivers` is deliberate: it avoids auto-closing keywords, so closing an issue stays a manual step after review. The commit step has no status and no project management document.

## Statuses and resuming

Status labels record how far an issue has progressed, and `/implement` reads them to decide where to start.

### Status labels

A step's `status` is set when the step succeeds; a step with a review gate may also have a `review.status`, set when its review passes. In the default flow, `execute` is two-stage: `implemented` after the executer, then `reviewed` after the code review passes.

The default progression is none → `open` → `researched` → `planned` → `implemented` → `reviewed`. `commit` has no status, so it does not change the label after the review passes.

Statuses come from the configured workflow; `needs-revision` is a special status valid at any point, and `decomposed` is terminal.

Status is stored as labels on the project management issue: GitHub Issues uses `status:`-prefixed labels (`status:open`, `status:researched` and so on), while Linear uses the `status-ticket` label group with the same lowercase values. Non-status labels are always preserved. See [GitHub Issues](/workbench/configuring-it/github-issues/) and [Linear](/workbench/configuring-it/linear/).

### How /implement resumes

`/implement` reads the issue's status label — not local files — to decide where to start:

| Current status | What `/implement` does |
|---|---|
| none | Starts at the first enabled step |
| A step's completion status | Continues at the next enabled step, skipping disabled steps and steps whose condition is clearly false |
| A two-stage step's `status` (for example `implemented`) | Runs that step's review gate |
| `needs-revision` | Resumes at the step named in the latest `Review:` document |
| `decomposed` | Stops and lists the sub-issues, directing you to run `/implement` on each individually |
| No remaining enabled step | Finishes with a Complete report |

Only `/implement` sets status labels; stage commands do not. Disabled steps are skipped, and a disabled step's status still acts as a valid resume point.

### Step conditions

A step can carry an optional natural-language condition that `/implement` evaluates at forward dispatch, before running the step. Conditions fail open — a step is skipped only when its condition is clearly not satisfied, and an ambiguous condition runs the step. A skipped step runs no agent or gate, sets no status and creates no documents; the skip is recorded in the run report. Conditions are not evaluated when resuming from `needs-revision`, and direct stage commands ignore them. See [Workflow steps](/workbench/configuring-it/workflow-steps/) for how to configure conditions.

### Reviews and needs-revision

The default `execute` review gate runs the `reviewer` agent against the `code` rubric and returns `pass`, `revise` or `escalate`.

- On `pass`, the completion status (`reviewed`) is set and the run continues to `commit`.
- On `revise`, `/implement` sets `needs-revision`, sends the findings back to the producing agent and reviews again, up to `max_review_rounds` revisions per run (default 2).
- At the revision cap or on `escalate`, `/implement` stops and asks you, leaving `needs-revision` in place and reporting a Partial run with a stop reason.

Address the findings yourself and run `/implement` again. The revision budget resets on each run while review round numbering continues from the existing `Review:` documents. Resuming from `needs-revision` re-runs the review first at the next round, and sends findings back to the producing agent only if that review still requests changes. Review documents are logged when `log_review_documents` is true (the default). See [Review gates and rubrics](/workbench/configuring-it/review-gates-and-rubrics/) and [Jev quality gate](/workbench/configuring-it/jev-quality-gate/).

### Manual review gates

A step can be configured with `manual_review: true` to pause `/implement` for your approval after the step's agent and, when the step has one, its review gate. There is no cap on manual rounds, and the step's completion status is held back until you approve. There is no waiting status label while a run waits at a manual gate. Only `/implement` enforces manual review; stage commands ignore it. See [Review gates and rubrics](/workbench/configuring-it/review-gates-and-rubrics/) and [Workflow steps](/workbench/configuring-it/workflow-steps/) for how to configure it.

## Running everything with /implement

`/implement` resumes from the issue's current status label and runs the remaining enabled steps automatically:

```text
/implement <issue-id> [stop-step]
```

For example, with GitHub Issues:

```text
/implement 54
/implement 54 plan
```

With Linear, pass the issue identifier on its own:

```text
/implement PAP-1234
```

With GitHub Issues, Workbench resolves the repository from the current repository, and if it cannot tell which repository holds the issue it asks you for `owner/repo`. See [GitHub Issues](/workbench/configuring-it/github-issues/) and [Linear](/workbench/configuring-it/linear/).

### Stopping at a step

The optional second argument is the name of an enabled step or the alias `review`. It is case-insensitive, normalised to lowercase and validated before any agent runs, and it must not be earlier than the issue's current progression. With the default flow, `/implement 54 plan` stops after `planned`, `/implement 54 execute` stops after `implemented` (before review), and `/implement 54 review` stops after `reviewed`. See [Slash commands](/workbench/using-it/slash-commands/) for the full reference.

The orchestrator announces and runs each step in turn. It answers non-critical, high-confidence questions itself within the configured limit; escalates blocking or critical decisions to you one at a time with concise options and a recommended default; and records questions and answers in the run report. It sets status labels, runs review gates and manual gates when configured, writes the `Implementation Report:`, and stops on a blocker, failure or escalated review. The final summary reports Complete or Partial with a stop reason. See [Agents](/workbench/using-it/agents/), [Slash commands](/workbench/using-it/slash-commands/) and [Troubleshooting](/workbench/reference/troubleshooting/).

To roll an issue back to an earlier state, use `/revert`; it is user-invoked and never run by `/implement`. See [Reverting an issue](/workbench/using-it/reverting-an-issue/).

## Running one step at a time

The stage commands — `/ticket`, `/research`, `/plan`, `/execute`, `/review`, `/commit` (and `/document` when configured) — each spawn the matching agent for one step and produce the same project management documents and local copies. In the manual flow, `/review` is run separately after `/execute`:

```text
/ticket 54
/research 54
/plan 54
/execute 54
/review 54
/commit 54
```

Each takes an issue ID and is best run in a fresh session. See [Slash commands](/workbench/using-it/slash-commands/) for argument details and examples, including repository context for GitHub Issues.

Stage commands do not change the issue's status label, do not evaluate step conditions and ignore `manual_review`; only `/implement` drives statuses and resume. Running stage commands manually therefore does not move the status label, so a later `/implement` starts from the issue's current status label rather than from the steps you ran manually.

Use `/implement` for the normal path with status-driven resume, gates and reporting; use the stage commands to take one step at a time and inspect or steer the work between steps.

## Making the workflow your own

Steps, agents, statuses, review gates, manual gates and step conditions are all configurable in `.workbench/settings.yml`; the default flow is a starting point. See [Workflow steps](/workbench/configuring-it/workflow-steps/), [Review gates and rubrics](/workbench/configuring-it/review-gates-and-rubrics/), [Jev quality gate](/workbench/configuring-it/jev-quality-gate/), [Agents](/workbench/using-it/agents/) and [`settings.yml`](/workbench/reference/settings-yml/). See [Syncing updates](/workbench/using-it/syncing-updates/) to keep a workbench's managed files in step with its source, and [CLI commands](/workbench/reference/cli-commands/) for the CLI that creates and sets up a workbench.

As an example of a configurable extra step, the Workbench repository itself adds a `document` step that runs the `documenter` agent with a `docs` review gate; new workbenches created by `workbench init` do not include it. See [Workflow steps](/workbench/configuring-it/workflow-steps/) and [Agents](/workbench/using-it/agents/).

## Related pages

- [Your first issue](/workbench/start-here/first-issue/) — a worked walkthrough of the default workflow.
- [Slash commands](/workbench/using-it/slash-commands/) — command arguments, options and examples.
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
