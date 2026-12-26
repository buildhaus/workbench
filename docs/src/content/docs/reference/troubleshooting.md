---
title: Troubleshooting
---

Troubleshooting is the general problem-and-fix entry point for engineers adopting Workbench. Workbench has two layers that need different diagnosis: the `workbench` CLI (`init`, `setup`, `sync`, `auth`, `judge` — see [CLI commands](/workbench/reference/cli-commands/)), and the harness slash commands with their agents (`/implement`, `/ticket`, `/revert` and the other commands — see [Slash commands](/workbench/using-it/slash-commands/) and [Agents](/workbench/using-it/agents/)). CLI problems are about commands, flags, terminal requirements, credentials and `gh`; workflow problems are about the issue's status label, the `Implementation Report:` and `Review:` documents, settings, agents, review gates and resume.

Start from the message or symptom, run the checks in [First checks](#first-checks), then go to [CLI errors](#cli-errors) or [Workflow problems](#workflow-problems). Each entry gives the cause and a fix, and links the page that owns the detail.

This page is the general troubleshooting companion to the pages that own configuration, procedure and full message tables. It links them instead of repeating them: [CLI commands](/workbench/reference/cli-commands/) (the CLI error reference, flags and exit codes), [Installation](/workbench/start-here/installation/) (installing the CLI, `init` and `setup`, and its troubleshooting list), [Syncing updates](/workbench/using-it/syncing-updates/) (the sync procedure and full message table), [Jev quality gate](/workbench/configuring-it/jev-quality-gate/) (switching Jev on, key storage and the Jev common-problems table), [Review gates and rubrics](/workbench/configuring-it/review-gates-and-rubrics/) (gate configuration, the review loop, rubrics and its common-problems table), [Workflow steps](/workbench/configuring-it/workflow-steps/) (editing `workflow.steps`, flow validation rules and its common-problems table), [GitHub Issues](/workbench/configuring-it/github-issues/) and [Linear](/workbench/configuring-it/linear/) (backend setup, status labels, documents and their common-problems tables), [Reverting an issue](/workbench/using-it/reverting-an-issue/), [The workflow](/workbench/using-it/workflow/), [Your first issue](/workbench/start-here/first-issue/), [`settings.yml`](/workbench/reference/settings-yml/) and [What is Workbench](/workbench/start-here/what-is-workbench/).

## First checks

1. **Identify the layer and capture the message.** Decide whether the failure is in a `workbench` CLI command or in a slash command and its agents, and note the exact command and message.
2. **Run from the workbench root.** The root is the directory containing `.workbench/`. Confirm the CLI is installed and on `PATH` with `workbench --version` (see [Installation](/workbench/start-here/installation/) and [CLI commands](/workbench/reference/cli-commands/)).
3. **Note the message, stream and exit code.** Normal output goes to stdout; errors and diagnostics go to stderr, and framework CLI errors print `Error: <message>`. Exit `0` is success, `1` a runtime error or abort, `2` a usage or validation error, and `workbench judge` adds verdicts `10` (revise) and `20` (escalate). See [CLI commands](/workbench/reference/cli-commands/) for the complete exit-code and CLI error reference.
4. **For a workflow problem, inspect the issue in the project management tool first.** Check the issue's status label, the latest `Implementation Report:` document (created on every `/implement` run, including partial runs) and the latest `Review:` document. The project management tool is the source of truth; local `thoughts/` copies are convenience copies only.
5. **For a backend problem, check authentication.** Run `gh auth status` for GitHub Issues; for Linear, check the Linear MCP server connection and sign-in (see [GitHub Issues](/workbench/configuring-it/github-issues/) and [Linear](/workbench/configuring-it/linear/)).
6. **Check the settings.** Confirm `.workbench/settings.yml` has `project_management` and a valid `workflow` section (see [`settings.yml`](/workbench/reference/settings-yml/) and [Workflow steps](/workbench/configuring-it/workflow-steps/)).
7. **If none of these resolves it**, collect the diagnostic details in [Where to get help](#where-to-get-help).

### Quick symptom routing

| Symptom | Go to |
|---|---|
| A `workbench` command fails, or prints a usage error | [CLI errors](#cli-errors) or the command in [CLI commands](/workbench/reference/cli-commands/) |
| The issue has a rejected or unexpected status label | [Invalid or unexpected statuses](#invalid-or-unexpected-statuses) |
| `/implement` stops with a Partial report, or a validation error | [Stopped runs and resuming](#stopped-runs-and-resuming), [Workflow validation failed](#workflow-validation-failed) or [Stop-step validation failed](#stop-step-validation-failed) |
| A review escalated, or the issue is at `needs-revision` | [Review escalation and needs-revision](#review-escalation-and-needs-revision) |
| A step, a review gate or the documentation step did not run | [Steps that did not run, were skipped, or nothing to do](#steps-that-did-not-run-were-skipped-or-nothing-to-do) |
| An agent stopped with `failed`, or asked a blocking question | [Agent failures and blockers](#agent-failures-and-blockers) |
| Work is on the wrong issue or repository | [Wrong repository or issue identifier](#wrong-repository-or-issue-identifier) |
| A sync, Jev, rubric, backend or settings problem | [Problems owned by other pages](#problems-owned-by-other-pages) |
| Where to ask or report a problem | [Where to get help](#where-to-get-help) |

## CLI errors

The tables below cover the common `workbench` failures symptom first. They quote fixed messages where one exists and describe the symptom where the shell or the flow supplies the wording. Every message, flag and exit code is listed in the [CLI commands](/workbench/reference/cli-commands/) error reference and exit-code tables; the pages for sync, Jev and the backends own their own message tables.

### Installing and running the CLI

| Message or symptom | Cause | What to do |
|---|---|---|
| `workbench: command not found` (shell message; there is no fixed CLI message) | The CLI is not installed, or its install directory is not on `PATH` | Install it with `npm install -g @buildhaus/workbench` (recommended), from JSR, or from a cloned repository with `bun link`, then reopen the terminal and confirm with `workbench --version`. See [Installation](/workbench/start-here/installation/) and [CLI commands](/workbench/reference/cli-commands/). |
| `Unknown command "<name>".` (`Error:` prefixed on stderr, exit `2`) | Mistyped command, or `workbench help` — there is no `help` subcommand | Use one of `init`, `setup`, `sync`, `auth` or `judge`, or add `--help`. See [CLI commands](/workbench/reference/cli-commands/). |
| `Unknown flag "<flag>"` (`Error:` prefixed, exit `2`) | A mistyped flag, a removed root form (`--init`, `--sync`, `--tui`, `--org`), or `--version` on a subcommand | Use the subcommand; `-v`/`--version` is a root option only, and the former `workbench --sync` is now `workbench sync`. See [CLI commands](/workbench/reference/cli-commands/) and [Syncing updates](/workbench/using-it/syncing-updates/). |
| `Missing required flag "--rubric"` or `Missing required flag "--state"`; `Missing value for flag "--name"`; `Unexpected positional argument: "foo"` (`Error:` prefixed, exit `2`) | A required flag is missing, a flag was given without a value, or there is an extra argument | Check the command's usage line (`workbench <command> --help`) and fix the arguments. See [CLI commands](/workbench/reference/cli-commands/). |
| `Invalid value for --pm. Expected one of: github-issues, linear` (`Error:` prefixed, exit `2`, writes nothing) | `--pm` was given an unsupported backend | Pass `github-issues` or `linear`. See [GitHub Issues](/workbench/configuring-it/github-issues/) and [Linear](/workbench/configuring-it/linear/). |
| `--org, --code-repository and --resource-repository only work with --no-tui. Add --no-tui, or remove them to use the menu.` (`Error:` prefixed, exit `2`) | `setup` flag misuse without `--no-tui` | Add `--no-tui` with the required flags, or remove the flags to use the menu. See [CLI commands](/workbench/reference/cli-commands/). |
| `organization is required (--org)` and `at least one repository required (--code-repository or --resource-repository)` (`Error:` prefixed, exit `2`) | `setup --no-tui` is missing required flags | Add `--org` and at least one `--code-repository` or `--resource-repository`. |
| `workbench init requires an interactive terminal. Pass --no-tui to run non-interactively.` and `workbench setup requires an interactive terminal. Pass --no-tui to run non-interactively.` (`Error:` prefixed, exit `1`) | `init` or `setup` was started in interactive mode without a terminal | Run it in an interactive terminal, or pass `--no-tui` with the required flags. See [Installation](/workbench/start-here/installation/) and [CLI commands](/workbench/reference/cli-commands/). |

### workbench init

| Message or symptom | Cause | What to do |
|---|---|---|
| `Invalid name "<name>". Use only alphanumeric characters, hyphens, dots, and underscores.` (stderr, exit `1`) | The folder name is invalid; names are 1–100 characters from letters, digits, hyphens, dots and underscores | Choose a valid folder name. See [Installation](/workbench/start-here/installation/). |
| `A folder named "<name>" already exists in the current directory.` (stderr, exit `1`) | The target folder already exists | Choose another name, or remove or rename the existing folder. See [Installation](/workbench/start-here/installation/). |
| `Invalid .workbench/settings.yml: expected a YAML mapping` or a YAML parser error (stderr, exit `1`; the cloned folder remains) | `workbench init` read or rewrote a corrupt or non-mapping source settings file during cleanup | Fix the source `.workbench/settings.yml` and retry; see [Settings and project management](#settings-and-project-management) below and [`settings.yml`](/workbench/reference/settings-yml/). |
| `gh repo create` failure, for example `Error: Command failed: gh repo create <org>/<name> --private` (`Error:` prefixed; non-interactive exits `1`) | Creating the private remote failed (with `--remote` or the interactive remote prompt) | Run `gh auth login` and check organisation permissions and the repository name. `Remote creation failed` is printed only when the error text is empty. See [GitHub Issues](/workbench/configuring-it/github-issues/) and [Installation](/workbench/start-here/installation/). |

### workbench setup

| Message or symptom | Cause | What to do |
|---|---|---|
| `.workbench/ already exists` (stderr without the `Error:` prefix, exit `1`) | `setup --no-tui` found an existing `.workbench/config.yaml` | Remove `.workbench/config.yaml` to re-initialise, or use the workbench as is. |
| `Already initialized. Remove .workbench/config.yaml to re-init.` (shown in the interactive `setup` menu) | Selecting init from the menu on an already configured workbench | Remove `.workbench/config.yaml` to re-initialise, or use the workbench as is. |
| `Not a valid workbench repo root (missing projects/ or resources/ directory).` (`Error:` prefixed, exit `1`) | Interactive `setup` was run outside a workbench root (`setup --no-tui` does not run this check) | Run `setup` from the workbench root, and create `projects/` and `resources/` if needed. See [Installation](/workbench/start-here/installation/). |
| ``gh CLI is not authenticated. Run `gh auth login` first.`` (`Error:` prefixed, exit `1`) | `workbench setup` found `gh auth status` failing — in both interactive and non-interactive mode, even with `--pm linear`, because the workbench repository is on GitHub | Run `gh auth login` and retry. See [GitHub Issues](/workbench/configuring-it/github-issues/) and [Linear](/workbench/configuring-it/linear/). |

`workbench init` does not run that `gh` authentication check: it uses `gh` for organisation and repository discovery and for remote creation, so `gh` failures there show up as a `gh` error or a remote creation failure rather than the `setup` message. Workflow agents check `gh` themselves and report a different string: ``GitHub CLI is not authenticated. Run `gh auth login` first.`` See [GitHub Issues](/workbench/configuring-it/github-issues/).

Remote creation in `workbench init --remote` prints the underlying `gh` error (for example `Error: Command failed: gh repo create <org>/<name> --private`) and exits `1` non-interactively; interactive `init` shows the error and continues. `Remote creation failed` is the fallback when the error text is empty. Run `gh auth login` and check organisation permissions and the repository name.

### workbench auth

`workbench auth` manages TypeSafe/Jev credentials only, and stores no GitHub or Linear credentials — those authenticate through `gh` and the harness MCP connection (see [GitHub Issues](/workbench/configuring-it/github-issues/) and [Linear](/workbench/configuring-it/linear/)). `TYPESAFE_API_KEY` takes precedence over the stored credential.

| Message or symptom | Cause | What to do |
|---|---|---|
| `Unknown service "<name>". Available services: TypeSafe (typesafe)` (`Error:` prefixed, exit `2`) | Unknown service name | Use `typesafe`, or omit the service to pick from the list. See [CLI commands](/workbench/reference/cli-commands/). |
| `Authentication requires an interactive terminal (stdin is not a TTY).` (`Error:` prefixed, exit `1`) | `auth login` (any form) or an interactive `auth logout` was run without a terminal | Run it in an interactive terminal, or supply `TYPESAFE_API_KEY` for non-interactive runs. See [CLI commands](/workbench/reference/cli-commands/) and [Jev quality gate](/workbench/configuring-it/jev-quality-gate/). |
| `API key cannot be empty.` (stderr, exit `1`) | The key entered at the login prompt was empty or whitespace | Enter a key. See [Jev quality gate](/workbench/configuring-it/jev-quality-gate/). |
| `Login cancelled. No credentials were saved.` and `Logout cancelled.` (stderr, exit `1`) | The prompt or picker was cancelled | Rerun the command when ready. |
| `No stored credentials to remove.` (stdout, exit `0`) | `auth logout` with no service name and no stored credentials | Nothing to do; store a key with `workbench auth login typesafe` if needed. |
| `Credentials file <path> has overly permissive permissions. Restrict it with: chmod 600 <path>`, `Credentials file <path> is not valid JSON. Fix or remove it.`, `Credentials file <path> has an unexpected format. Expected {"version": 1, "services": { "<name>": { "apiKey": "..." } }}.`, `Credentials file <path> has an unsupported version. Expected version 1.`, or a `Cannot read credentials file <path>: <error>` / `Cannot create credentials directory <path>: <error>` / `Cannot write credentials file <path>: <error>` / `Cannot delete credentials file <path>: <error>` error (`Error:` prefixed, exit `1`) | The credentials file has permission, syntax, shape or version problems, or the store cannot be accessed | Restrict permissions with `chmod 600 <path>`, or fix or remove the file. Store keys through `workbench auth login typesafe` rather than editing the file by hand. See [CLI commands](/workbench/reference/cli-commands/) and [Jev quality gate](/workbench/configuring-it/jev-quality-gate/). |

### Settings and project management

| Message or symptom | Cause | What to do |
|---|---|---|
| `Invalid .workbench/settings.yml: expected a YAML mapping` (non-interactive, stderr, exit `1`) | The settings file parses to a non-mapping value, such as a list or scalar | Rewrite the file as a YAML mapping. See [`settings.yml`](/workbench/reference/settings-yml/). |
| A YAML parser error for `.workbench/settings.yml` (non-interactive, stderr, exit `1`) | The settings file is not valid YAML | Fix the YAML syntax, or remove or regenerate the file as described in [Installation](/workbench/start-here/installation/). See [`settings.yml`](/workbench/reference/settings-yml/). |
| ``No project management tool configured. Add `project_management: <tool>` to `.workbench/settings.yml` `` (from the harness workflow start-up, also when the settings file is missing) | `project_management` is absent, or the settings file is missing | Add `project_management: github-issues` or `project_management: linear`. See [`settings.yml`](/workbench/reference/settings-yml/), [GitHub Issues](/workbench/configuring-it/github-issues/) and [Linear](/workbench/configuring-it/linear/). |

These settings errors surface from `workbench init` and `workbench setup` when they read or write `.workbench/settings.yml`: non-interactive commands print the message on stderr and exit `1`, and interactive flows show an error naming the message. Fix the YAML, or remove or regenerate the file as described in [Installation](/workbench/start-here/installation/).

Workbench does not load `.workbench/schemas/settings.json` at runtime, so there is no schema validation error to diagnose; runtime enforcement comes from `init`/`setup` settings parsing, the workflow start-up check for `project_management`, and `/implement` flow validation. The missing-`project_management` message comes from the harness workflow start-up, not the CLI. See [`settings.yml`](/workbench/reference/settings-yml/).

### workbench sync

`workbench sync` reports its failures and warnings with its own messages. Start with these checks, then see [Syncing updates](/workbench/using-it/syncing-updates/) for the complete message table:

- Run from the workbench root so `.workbench/config.yaml` is found, readable, and has `source.repository` and `source.branch`.
- Commit or stash changes so the git working tree is clean — untracked files count too.
- Make sure the source is reachable over HTTPS at `source.branch`, and that its `.workbench/settings.yml` declares `sync.paths`.
- Confirm the prompt. Declining prints `Sync aborted.` on stdout and exits `1`; every other sync error is printed as an `Error:` message on stderr and exits `1`.

### workbench judge

`workbench judge` exit codes `10` (revise) and `20` (escalate) are verdicts, not failures, and `0` is pass. Exit `1` is an error — a missing `TYPESAFE_API_KEY` and no stored credential, an invalid or unreadable rubric, a rubric without a `jev` block, an unreadable state file, or an API or transport error — and exit `2` is a usage error. The most common message is ``TYPESAFE_API_KEY is not set and no stored credential was found. Export TYPESAFE_API_KEY or run `workbench auth login typesafe`; the key is never read from settings.yml.`` See [Jev quality gate](/workbench/configuring-it/jev-quality-gate/) for key, API and rubric problems and the full message table, [Review gates and rubrics](/workbench/configuring-it/review-gates-and-rubrics/) for rubric rules, and [CLI commands](/workbench/reference/cli-commands/) for the flags.

### Exit codes

| Code | Meaning | Notes |
|---|---|---|
| `0` | Success | `--help`, `--version`, successful commands, `judge` pass |
| `1` | Runtime error or abort | Terminal guard, failed command, declined prompt, `judge` error |
| `2` | Usage or validation error | Unknown command or flag, missing or invalid flag value, unknown auth service |
| `10` | `judge` revise verdict | Not a failure |
| `20` | `judge` escalate verdict | Not a failure |

Normal output goes to stdout; errors and diagnostics go to stderr. Framework errors print `Error: <message>` on stderr; messages printed directly — `init` name and folder validation, `.workbench/ already exists`, `auth` cancellation and empty-key messages, and sync errors — appear without the framework prefix. With `--json`, framework errors are emitted as JSON objects on stderr and exit codes are unchanged. See [CLI commands](/workbench/reference/cli-commands/) for the complete exit-code and CLI error reference.

## Workflow problems

Workflow problems are diagnosed from the project management issue, not local files. `/implement` is the orchestrator: it validates the flow, sets status labels, runs gates, creates the `Implementation Report:` and resumes from the issue's status. Stage commands (`/ticket`, `/research`, `/plan`, `/execute`, `/review`, `/commit`, `/document`) do not set status, evaluate conditions or enforce `manual_review`; only `/implement` does, plus a confirmed `/revert`, which restores or removes the status label as part of the revert. See [The workflow](/workbench/using-it/workflow/), [Slash commands](/workbench/using-it/slash-commands/) and [Agents](/workbench/using-it/agents/).

### Invalid or unexpected statuses

Allowed status values are computed from every `status` and `review.status` in the configured steps (including disabled steps), plus `needs-revision` and `decomposed`. A step's completion status is `review.status` when present, otherwise `status`. Status is read from the project management issue: `status:`-prefixed labels on GitHub Issues, and the `status-ticket` label group on Linear. Zero status labels is a valid start state, and exactly one allowed value is valid. `needs-revision` is valid at any point; `decomposed` is terminal. See [The workflow](/workbench/using-it/workflow/) and [Workflow steps](/workbench/configuring-it/workflow-steps/).

**Malformed status.** Multiple status labels, or a status label outside the allowed set, hard-stops `/implement` before dispatch with:

```text
Status-ticket validation failed
- Found: <values>
- Allowed: <computed allowed set>
- Reason: multiple values | invalid value
- Remediation: keep exactly one allowed value, or remove all to reset to start state
```

On GitHub Issues the block reads `Found: <values from status: labels>` and `Remediation: keep exactly one status: label with an allowed value, or remove all status: labels to reset to start state`. The `Allowed:` line lists the resolved workflow's allowed set; the default set appears in the backend pages.

| Cause | What to do |
|---|---|
| Multiple status labels on the issue | Keep exactly one allowed status label, or remove all status labels to reset to the start state, preserving non-status labels. |
| A status label is no longer in the allowed set, for example after a step or gate was removed or the workflow changed | Reset the status to an allowed value, or restore the step or gate that declared it. |

Change labels with the backend's label UI or commands (GitHub `status:` labels; Linear `status-ticket` group) rather than editing documents or code. There is no automated status-repair command. Removing or disabling a step does not change an issue's existing status label by itself. See [GitHub Issues](/workbench/configuring-it/github-issues/), [Linear](/workbench/configuring-it/linear/) and [Workflow steps](/workbench/configuring-it/workflow-steps/).

**Valid but unexpected status.** When the issue's status is valid but not the one the operation expects, the status guard warns and waits for explicit confirmation:

```text
The `status:` label is currently `{status}`, not `{expected}`. {Operation} is intended to run after {previous step}. Do you want to proceed anyway?
```

On Linear the warning names the `status-ticket` label instead:

```text
The `status-ticket` label is currently `{status}`, not `{expected}`. {Operation} is intended to run after {previous step}. Do you want to proceed anyway?
```

Confirm only if you intend to continue from that status, or set the status to the expected value first. `/revert` treats this warning as satisfied by its plan and confirmation. See [The workflow](/workbench/using-it/workflow/), [GitHub Issues](/workbench/configuring-it/github-issues/), [Linear](/workbench/configuring-it/linear/) and [Reverting an issue](/workbench/using-it/reverting-an-issue/).

**Stale status after a workflow change.** Removing a step's `status` or a gate's `review.status` leaves an issue on a value that is no longer allowed; the next operation stops with `Status-ticket validation failed` and `Reason: invalid value`. Reset the issue's status to an allowed value, or restore the step or gate. See [Workflow steps](/workbench/configuring-it/workflow-steps/).

**Backend label specifics.** On GitHub Issues, the issue's open or closed state is ignored for workflow status — only the `status:` labels count, so change the label rather than closing or reopening the issue. On Linear, only labels in the `status-ticket` group count as status; Workbench creates a missing status label in the group before setting status, and a status label outside the group is not recognised as a status. See [GitHub Issues](/workbench/configuring-it/github-issues/) and [Linear](/workbench/configuring-it/linear/).

### Workflow validation failed

`/implement` validates the resolved flow before any agent is dispatched and hard-stops on any failure:

```text
Workflow validation failed
- Reason: <one line per failed rule>
- Remediation: fix the `workflow` section in .workbench/settings.yml, or remove it to use the default flow
```

The eight rules, in short (see [Workflow steps](/workbench/configuring-it/workflow-steps/) for the full rules and common-problems table):

- step names are unique;
- statuses — every `status` and `review.status` across all configured steps, including disabled steps — are unique;
- no status is `needs-revision` or `decomposed`;
- every enabled step other than the last enabled step has a completion status (`status` or `review.status`);
- at least one step is enabled;
- a step declaring `review` also declares `review.rubric`;
- every referenced agent body file exists (step `agent` and `review.agent`, resolving `.workbench/workflow/agents/{agent}.body.md`);
- every declared `instructions` file exists.

A partial `workflow` section is not merged with the default flow: fix the section, or remove it to use the built-in default. Flow validation runs inside `/implement` (and `/revert` reuses it before doing anything); there is no CLI workflow-validation command. Flow validation does not check that a `review.rubric` file exists — the reviewer handles a missing rubric at run time. See [Workflow steps](/workbench/configuring-it/workflow-steps/), [Agents](/workbench/using-it/agents/), [Review gates and rubrics](/workbench/configuring-it/review-gates-and-rubrics/) and [`settings.yml`](/workbench/reference/settings-yml/).

### Stop-step validation failed

`/implement <issue-id> [stop-step]` validates the optional stop step against the resolved flow before any agent runs. It must name an enabled step or the alias `review` (which resolves to the first enabled step declaring `review.status`, provided no step is literally named `review`), and must not be at or before the issue's current status point. On failure it stops with:

```text
Stop-step validation failed
- Current status: <status-ticket>
- Requested step: <normalized_stop_step>
- Reason: requested step is earlier than current progression | unknown step
- Allowed: <enabled step names, plus `review` when the alias applies>
- Next valid step: <computed_next_step>
```

Causes: the named step is unknown, is disabled (disabled steps are not valid stop-step names), or its stop point is at or before the current progression. Use a step from the `Allowed` line, use the `review` alias, or omit the stop step. With the default flow, `/implement 54 execute` stops after `implemented` (before review) and `/implement 54 review` stops after `reviewed`. See [Slash commands](/workbench/using-it/slash-commands/) and [Workflow steps](/workbench/configuring-it/workflow-steps/).

### Stopped runs and resuming

A run that stops early finishes with a Partial report and leaves the issue's status where it stopped. Recognise it from:

- the final summary: `Report Version: v1`, `Report Status: Complete|Partial`, and on partial runs `Final Stop Reason: <reason>`, along with the issue ID, the start status and entry step, per-step outcomes (`success`, `blocked`, `failed`, `skipped`), per-step summaries, questions and answers, artefacts and gates, and `Workflow outcome: completed or first failure/blocker`;
- the latest `Implementation Report: <ISSUE_ID> - YYYY-MM-DDTHH-MM-SSZ` document on the issue. Every `/implement` run, including a partial run, creates a new report and never overwrites an earlier one. The report has no local copy.

Stop conditions — any of these stops the run immediately and runs no subsequent agent:

| Stop condition | What it means | What to do |
|---|---|---|
| Workflow validation fails | The resolved flow is invalid | Fix the `workflow` section or remove it; see [Workflow validation failed](#workflow-validation-failed). |
| A workflow agent returns `failed` | The step's agent reported a failure or an invalid output | Read the failing step, reason and diagnostic summary, address the cause, then rerun. |
| A blocking question is escalated and cannot be resolved | A critical or blocking decision needs you | Answer the pending decision, then rerun. |
| `status-ticket` is `decomposed` | The issue is an epic split into sub-issues | Run `/implement` on each sub-issue individually; see [Decomposed issues](#decomposed-issues). |
| `status-ticket` validation fails | Multiple or invalid status labels | Fix the status label; see [Invalid or unexpected statuses](#invalid-or-unexpected-statuses). |
| Stop-step validation fails | Unknown stop step, or a stop point earlier than the current progression | Use a valid stop step; see [Stop-step validation failed](#stop-step-validation-failed). |
| A review verdict is `escalate` | The reviewer escalated | Address the findings and rerun; see [Review escalation and needs-revision](#review-escalation-and-needs-revision). |
| A review requests revision after `max_review_rounds` revisions in the run | The revision budget for this run was used | Address the findings and rerun; the budget resets each run. |

Skipping a step whose condition is clearly not satisfied is normal dispatch, not a stop condition; see [Steps that did not run, were skipped, or nothing to do](#steps-that-did-not-run-were-skipped-or-nothing-to-do).

**How to resume.** Fix the cause of the stop, then rerun `/implement <issue-id>` with no stop step. Resume is status-driven from the issue's status label in the project management tool — never from local files:

| Issue status | Where `/implement` resumes |
|---|---|
| No status label | First enabled step whose condition is not clearly false |
| A step's completion status | Next enabled step whose condition is not clearly false |
| A two-stage step's `status` (for example `implemented`) | That step's review gate, then its manual gate when configured |
| `needs-revision` | The step named in the latest `Review:` document |
| `decomposed` | Stops and lists the sub-issues; run `/implement` on each sub-issue individually |
| No remaining enabled step | Finishes with a Complete report |

- **Revision budget** — `max_review_rounds` resets for each `/implement` run; round numbering continues from existing `Review:` documents of the same kind.
- **Resuming from `needs-revision`** — the review gate re-runs first at round `Round + 1`; findings go back to the producing agent only if that review still requests changes.
- **Conditions** — step conditions are not evaluated when resuming from `needs-revision`; they resume for subsequent forward dispatch.
- **Manual gates** — a run that ended while waiting at a manual gate re-runs the step and its review gate, if any, and prompts you again.
- **Completed steps** — completed steps are not re-run.
- **Reports** — each run writes a new `Implementation Report:` document.
- **No `Review:` document** — with `log_review_documents: false` there is no `Review:` document to name the revised step, so `/implement` asks which reviewed step to revise; set `log_review_documents: true` to keep the route deterministic.

See [The workflow](/workbench/using-it/workflow/), [Your first issue](/workbench/start-here/first-issue/), [Review gates and rubrics](/workbench/configuring-it/review-gates-and-rubrics/) and [Agents](/workbench/using-it/agents/).

### Review escalation and needs-revision

The review gate returns `pass`, `revise` or `escalate`:

- `pass` — the completion status is set and `/implement` continues.
- `revise` — `/implement` sets `needs-revision` and sends the findings to the producing agent, up to `max_review_rounds` revisions in the run (default `2`).
- `escalate`, or `revise` at the revision cap — the review stops, leaving `needs-revision` in place, and the run reports Partial with `Final Stop Reason: review escalated at {step} round {N}`.

On escalation, `/implement` presents the findings, the options (rerun `/implement` after addressing them, or adjust manually) and a `Recommended default:`. To recover:

1. Read the latest `Review:` document on the issue for the findings, and the `Implementation Report:` for the run summary.
2. Address the findings — edit the output yourself, or leave them for the producing agent — and rerun `/implement <issue-id>`.
3. On resume, the review gate re-runs first at the next round; only if it still requests changes does `/implement` send findings to the producing agent.

If `log_review_documents` is `false`, no `Review:` document was written, so `/implement` asks which reviewed step to revise when resuming from `needs-revision`. Set `log_review_documents: true` (the default) to keep the route deterministic. See [Review gates and rubrics](/workbench/configuring-it/review-gates-and-rubrics/) for the full loop, round numbering, findings and common problems, and [Jev quality gate](/workbench/configuring-it/jev-quality-gate/) when `workflow.judge` is `jev`.

### Manual review gates

When a step sets `manual_review: true`, `/implement` pauses after the step's agent and, if declared, its review gate, and asks you to approve or give feedback:

- **Blocking prompt** — the gate is a synchronous user interaction inside the run; it is never auto-answered and does not count towards `max_auto_answers_per_step`.
- **No waiting status label** — the previous or intermediate status stays in place while the run waits, and the completion status is set only when you approve.
- **Ended while waiting** — if the run ends while waiting, the next `/implement <issue-id>` re-runs the step and its review gate, if any, and prompts you again.
- **Uncapped manual rounds** — manual feedback rounds have no cap; `max_review_rounds` governs agent review rounds only.
- **Logging and routing** — feedback is logged as a `Review: {issue_id} - {step} (manual round {N})` document when `log_review_documents` is true, sets `needs-revision` when the step has a status, and is routed to the producing agent. Approval sets the deferred completion status.
- **Stage commands** — stage commands ignore `manual_review`; only `/implement` enforces it.

See [Workflow steps](/workbench/configuring-it/workflow-steps/) for configuring manual review, and [Review gates and rubrics](/workbench/configuring-it/review-gates-and-rubrics/) for the manual gate in the review loop.

### Steps that did not run, were skipped, or nothing to do

- **Disabled steps** — a step with `enabled: false` runs no agent, gate, condition or status. Its status stays a valid resume point. Check `.workbench/settings.yml`.
- **Conditions** — a step's `condition` is evaluated by `/implement` at forward dispatch and fails open: the step is skipped only when the condition is clearly not satisfied, and an ambiguous condition runs it. A skip announces `Skipping {step}: condition not satisfied.`, spawns no agent, runs no gate, sets no status and posts no document; the step is recorded as `skipped`. Conditions are not evaluated when resuming from `needs-revision`, and direct stage commands ignore them.
- **Documentation step** — the `document` step is off by default: `workbench init` removes it (and `docs/`) from new workbenches, and it must be switched on in `.workbench/settings.yml`; if the step declares `instructions`, that file must exist. The `documenter` agent, `/document` command and `docs` rubric are available in every workbench, so `/document` works without the step. `Nothing to update` is a valid, successful documenter outcome.
- **Review gate did not run** — the gate does not run when the step is disabled or was skipped by its condition, when the step has no `review` key, or when a stage command other than `/implement` or `/review` runs.
- **No-op `Complete`** — when no enabled step remains, or the remaining enabled steps are skipped or clearly not applicable, `/implement` finishes with a Complete report and nothing more to run; this is not an error.

See [Workflow steps](/workbench/configuring-it/workflow-steps/), [Review gates and rubrics](/workbench/configuring-it/review-gates-and-rubrics/), [Agents](/workbench/using-it/agents/) and [The workflow](/workbench/using-it/workflow/).

### Agent failures and blockers

When an agent stops, read the failing step and concise reason in the final summary and the latest `Implementation Report:`, address the cause, and rerun `/implement <issue-id>` (or the stage command). `/implement` never continues to subsequent agents after a failure or unresolved blocker.

| Symptom | Cause | What to do |
|---|---|---|
| `/execute` stops and reports that `/plan` must run first | There is no `Plan:` document on the issue | Run `/plan <issue-id>` (or `/implement <issue-id>`) to create the plan first. |
| `failed: rubric not found` | The review gate's rubric file `.workbench/workflow/rubrics/{rubric}.yml` is missing, for any rubric other than `code` | Create the rubric file or correct `review.rubric`. For `code`, the reviewer uses the built-in code review process. See [Review gates and rubrics](/workbench/configuring-it/review-gates-and-rubrics/). |
| A review step fails after switching to a custom `review.agent` | The custom reviewer's output lacked a valid `Verdict`/`Step`/`Round` header | Make the custom reviewer return the exact header block, and check its rubric file exists. See [Review gates and rubrics](/workbench/configuring-it/review-gates-and-rubrics/) and [Agents](/workbench/using-it/agents/). |
| Documenter stops and reports `failed` naming a path | The configured `instructions` path cannot be read | Fix the path or create the file; flow validation checks that declared `instructions` files exist before dispatch. See [Workflow steps](/workbench/configuring-it/workflow-steps/) and [Agents](/workbench/using-it/agents/). |
| Flow stops before dispatch with `Workflow validation failed` | A referenced agent body file or declared `instructions` file is missing, or another flow rule failed | See [Workflow validation failed](#workflow-validation-failed). |
| With `judge: jev`, the review step fails | `workbench` is not on `PATH`, `TYPESAFE_API_KEY` is not set, or `workbench judge` exited `1`/`2` (the step reports the stderr message) | Install the CLI on `PATH`, export `TYPESAFE_API_KEY`, and read the judge message. See [Jev quality gate](/workbench/configuring-it/jev-quality-gate/). |
| A blocking question stops the run | A blocking or critical question was escalated and not answered | Answer the pending decision, then rerun. Non-critical, high-confidence questions are auto-answered up to `max_auto_answers_per_step`; stage commands relay agent questions to you. |

Agents end with an outcome statement (`completed successfully`, `awaiting user input`, or `failed: <reason>`), and `/implement` records the per-step outcome in its summary and report. See [Agents](/workbench/using-it/agents/), [Review gates and rubrics](/workbench/configuring-it/review-gates-and-rubrics/), [Workflow steps](/workbench/configuring-it/workflow-steps/), [Jev quality gate](/workbench/configuring-it/jev-quality-gate/) and [The workflow](/workbench/using-it/workflow/).

### Wrong repository or issue identifier

**GitHub Issues.** Issue numbers are unique only within a repository. Workbench resolves `owner/repo` from invocation input where the command accepts it — currently only `/revert`'s optional `owner/repo` argument — then from the current repository, and asks if it still cannot tell:

```text
No repo specified. Provide as `{owner}/{repo}` or run `gh repo set-default {owner}/{repo}`
```

- **Wrong repository symptoms** — the issue is not found, or documents are posted to another repository. Run `gh repo set-default` with the right `owner/repo`, or confirm the prompt value. See [GitHub Issues](/workbench/configuring-it/github-issues/).
- **Issue ID form** — commands take the bare issue number without a `#` prefix, for example `/implement 54`. `/implement` and the stage commands do not take `owner/repo`; only `/revert` accepts it. See [Slash commands](/workbench/using-it/slash-commands/).

**Linear.** Identifiers use the form `{PREFIX}-{NUMBER}` (for example `PAP-1234`), are unique across the workspace and need no repository, so do not pass `owner/repo`. Workbench normalises Linear identifiers to uppercase where it handles them (for example `/context` turns `pap-123` into `PAP-123`). Passing `owner/repo` with a Linear issue, or an identifier that is not found, usually means a GitHub-style argument was given: use the identifier on its own. `/revert` treats any argument containing `/` as `owner/repo`, so a Linear identifier must not contain `/`. See [Linear](/workbench/configuring-it/linear/) and [Slash commands](/workbench/using-it/slash-commands/).

### Decomposed issues

`decomposed` is terminal. When the issue's status is `decomposed`, `/implement` stops and lists the issue's sub-issues, directing you to run `/implement` on each sub-issue individually. Sub-issues start with no status label, so they resume from the start of the flow. `decomposed` is not a valid workflow `status` or `review.status` value and fails flow validation if used in settings.

`/revert` refuses a decomposed issue and asks that the sub-issues be reverted individually. There is no automated un-decompose path. See [Agents](/workbench/using-it/agents/), [Workflow steps](/workbench/configuring-it/workflow-steps/), [GitHub Issues](/workbench/configuring-it/github-issues/), [Linear](/workbench/configuring-it/linear/) and [Reverting an issue](/workbench/using-it/reverting-an-issue/).

### Documents, reviews and local copies

- **Append-only documents** — project management documents are append-only and never updated in place. Follow-ups are new documents titled with `(part N)` and are complete on their own; on GitHub Issues a long document is split across comments with `part=N/M` markers.
- **`Implementation Report:`** — a new `Implementation Report: <ISSUE_ID> - YYYY-MM-DDTHH-MM-SSZ` document is created on every `/implement` run, including partial runs, and is never overwritten. It has no local copy.
- **`Review:` documents** — review rounds are logged as `Review: {issue_id} - {step} (round {round})`; manual rounds as `Review: {issue_id} - {step} (manual round {N})`. Both are skipped when `log_review_documents` is false, so a missing `Review:` document is expected in that case.
- **Do not edit documents by hand** — post a new document through the workflow, or use `/revert` to roll an issue back. On GitHub Issues, `/revert` deletes only workbench document comments, including split parts and `(part N)` follow-ups, and keeps human comments, dependency markers and `Original PRD` documents. If an earlier action fails, `/revert` stops before changing anything further, reports what succeeded and failed, and does not set the target status. On Linear, document deletion is not supported, so `/revert` stops before making any change.
- **Local `thoughts/` copies** — where an agent writes one, it is a convenience copy only and may be stale. The project management issue is the source of truth; do not resume or diagnose from local files.

See [GitHub Issues](/workbench/configuring-it/github-issues/), [Linear](/workbench/configuring-it/linear/), [Reverting an issue](/workbench/using-it/reverting-an-issue/) and [Review gates and rubrics](/workbench/configuring-it/review-gates-and-rubrics/).

### Problems owned by other pages

| Page | Owns |
|---|---|
| [CLI commands](/workbench/reference/cli-commands/) | CLI command flags, exit codes and the CLI error reference. |
| [Installation](/workbench/start-here/installation/) | Installing the CLI, `init` and `setup` walkthroughs, and its troubleshooting list. |
| [Syncing updates](/workbench/using-it/syncing-updates/) | The sync procedure, merge rules and the full sync message table. |
| [Jev quality gate](/workbench/configuring-it/jev-quality-gate/) | Switching Jev on, key storage, scoring and the Jev common-problems table. |
| [Review gates and rubrics](/workbench/configuring-it/review-gates-and-rubrics/) | Gate configuration, the review loop, escalation, rubrics and its common-problems table. |
| [Workflow steps](/workbench/configuring-it/workflow-steps/) | Editing `workflow.steps`, conditions, manual review, the documentation step, flow validation rules and its common-problems table. |
| [GitHub Issues](/workbench/configuring-it/github-issues/) | GitHub Issues setup, `gh` authentication, status labels, documents, dependencies and its common-problems table. |
| [Linear](/workbench/configuring-it/linear/) | Linear setup, MCP authentication, status labels, documents, identifiers and its common-problems table. |
| [Reverting an issue](/workbench/using-it/reverting-an-issue/) | Revert validation, plan, confirmation, failure behaviour and what is deleted or kept. |
| [`settings.yml`](/workbench/reference/settings-yml/) | Key-by-key settings reference, schema contract and validation messages. |

Backend-specific failures — for example GitHub Issues `Sub-issues API not available for this repo — enable it at https://github.com/{owner}/{repo}/settings/features`, or label creation and permission failures — are covered with their fixes in the common-problems tables on [GitHub Issues](/workbench/configuring-it/github-issues/) and [Linear](/workbench/configuring-it/linear/).

## Where to get help

- **Self-help first** — work through this page and the related pages; run `workbench --help` or `workbench <command> --help` for flags and choices; check the issue's status label and its latest `Implementation Report:` and `Review:` documents; and use `/context <issue-id>` to read an issue's documents and relations from the project management tool (see [Slash commands](/workbench/using-it/slash-commands/)).
- **Reporting problems with Workbench** — open an issue at [github.com/buildhaus/workbench/issues](https://github.com/buildhaus/workbench/issues). Use the [bug report template](https://github.com/buildhaus/workbench/issues/new?template=bug_report.md) for bugs and the [feature request template](https://github.com/buildhaus/workbench/issues/new?template=feature_request.md) for improvements.
- **What to include** — mirror the bug report template and add the context that helps reproduce the problem: a clear description; the exact steps to reproduce, including the exact command; the expected and actual behaviour with the full terminal output or message; your operating system; the workbench version (`workbench --version`), Bun version (`bun --version`) and `gh` CLI version (`gh --version`); whether you use GitHub Issues or Linear; and the issue ID, the latest `Implementation Report:` title and a redacted snippet of `.workbench/settings.yml` if it is relevant.
- **Keep secrets out** — never paste `TYPESAFE_API_KEY`, credentials-file contents, tokens, private repository code or personal data into a public issue; redact them before posting.
- **Security vulnerabilities** — do not report security vulnerabilities through public GitHub issues. Open a private [GitHub Security Advisory](https://github.com/buildhaus/workbench/security/advisories/new) as described in `SECURITY.md`, including the type of vulnerability, steps to reproduce, affected versions and any potential impact.

## Related pages

- [The workflow](/workbench/using-it/workflow/) — how the flow, status model, resume and gates work.
- [Slash commands](/workbench/using-it/slash-commands/) — command arguments, options and examples.
- [Agents](/workbench/using-it/agents/) — the agent behind each step, and reviewer detail.
- [Your first issue](/workbench/start-here/first-issue/) — a worked walkthrough of the default workflow.
- [Reverting an issue](/workbench/using-it/reverting-an-issue/) — rolling an issue back with `/revert`.
- [Syncing updates](/workbench/using-it/syncing-updates/) — keeping a workbench in step with its source.
- [Workflow steps](/workbench/configuring-it/workflow-steps/) — configuring steps, statuses, conditions and manual reviews.
- [Review gates and rubrics](/workbench/configuring-it/review-gates-and-rubrics/) — gate configuration, the review loop, rubric fields and the shipped rubrics.
- [Jev quality gate](/workbench/configuring-it/jev-quality-gate/) — the optional judge for reviews.
- [GitHub Issues](/workbench/configuring-it/github-issues/) — GitHub Issues setup and status labels.
- [Linear](/workbench/configuring-it/linear/) — Linear setup and status labels.
- [`settings.yml`](/workbench/reference/settings-yml/) — the settings file reference.
- [CLI commands](/workbench/reference/cli-commands/) — the `workbench` CLI reference.
- [Installation](/workbench/start-here/installation/) — installing Workbench.
- [What is Workbench](/workbench/start-here/what-is-workbench/) — background on Workbench and what a workbench contains.
