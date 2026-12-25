---
title: Jev quality gate
---

Jev is the optional quality gate for review verdicts, built on TypeSafe's "System One" model (see the [Jev introduction](https://docs.typesafe.ai/introduction)). It is off by default: the shipped `.workbench/settings.yml` sets `workflow.judge: none`. When `workflow.judge` is `jev`, each review gate whose rubric has a `jev` block runs the judge, and the judge verdict replaces the reviewer's verdict. The reviewer still runs with its rubric and writes its report.

This page is the Jev companion to [Review gates and rubrics](/workbench/configuring-it/review-gates-and-rubrics/) (gate configuration, the review loop, rounds and escalation, and the rubric field reference, validation and shipped rubrics) and [The workflow](/workbench/using-it/workflow/) (the flow, status model, resuming and gate behaviour). It owns what Jev adds and when it is worth using, switching `workflow.judge` on, storing the TypeSafe API key, what is sent to Jev, how answers become a score and verdict, and the Jev-specific behaviour of `workbench judge`. For step configuration see [Workflow steps](/workbench/configuring-it/workflow-steps/); for adjacent material see [Agents](/workbench/using-it/agents/), [Slash commands](/workbench/using-it/slash-commands/), [CLI commands](/workbench/reference/cli-commands/), [`settings.yml`](/workbench/reference/settings-yml/), [Syncing updates](/workbench/using-it/syncing-updates/), [Installation](/workbench/start-here/installation/) and [Troubleshooting](/workbench/reference/troubleshooting/).

Review gates run only under `/implement`, so the judge runs only there. Standalone `/review <issue-id>` runs the reviewer with its defaults and does not run the gate or the judge; see [Slash commands](/workbench/using-it/slash-commands/).

## What it adds and when it is worth using

- **Off by default** — `.workbench/settings.yml` sets `workflow.judge: none`. Nothing extra is needed, no judge CLI call is made, and the `jev` blocks in rubrics are inert.
- **With `judge: jev`** — the reviewer still runs with its rubric and writes its report. When the gate's rubric has a `jev` block, `/implement` runs `workbench judge` against the review state and the rubric's Jev questions. The judge returns `pass`, `revise` or `escalate`, and that verdict replaces the reviewer's. The judge score and confidence are recorded in the run report. If the judge says `revise` but the reviewer listed no findings, the low-scoring question answers are used as the findings.
- **What is judged** — the rubric's `jev` questions: weighted `score` questions (ordered level descriptions) and `noul` questions (true/false criteria), each with `instructions` and `criteria`, asked against the review state. Jev answers each question; it does not write or edit the review report, code or documents.
- **When it is worth using** — switch it on when you want the review verdict decided by a weighted, rubric-scored judgement across the gates whose rubrics define Jev questions (all five shipped rubrics do) and you have a TypeSafe API key and network access to the Jev API. Leave it off (`none`, the default) when you want the reviewer's verdict only, when you do not want an external API call, or when you do not have a key. It is one workflow-level setting for all gates: there is no per-gate toggle or per-gate judge, and a rubric without a `jev` block keeps the reviewer's verdict even when `judge: jev`.
- **Prerequisites and limits** — a TypeSafe API key and network access to the Jev API; for the `/implement` gate, `workbench` on PATH and `TYPESAFE_API_KEY` set in the environment (see the note in [Storing the key](#storing-the-key)); the rubric must have a `jev` block; and `workflow.judge` must be `jev`. Rubrics are workbench-owned and synced, and per-project overrides are not supported yet; a distinct-named custom rubric with a `jev` block works when referenced. See [Review gates and rubrics](/workbench/configuring-it/review-gates-and-rubrics/) and [Syncing updates](/workbench/using-it/syncing-updates/). The judge replaces the review verdict only; it does not edit code, documents or the reviewer's report.
- **What is sent to TypeSafe** — with `judge: jev`, the gate writes the review state to temporary files, and `workbench judge` posts their contents and the rubric's Jev questions to the TypeSafe Jev API at `https://api.typesafe.ai/v1/systemone` (model `jev-latest`) using the API key as a bearer token. Review content therefore leaves the machine to TypeSafe's API.

## Switching it on

`workflow.judge` is a workflow-level setting in `.workbench/settings.yml`: a string, either `none` or `jev`, defaulting to `none`. The settings schema describes it as: "Quality gate used to decide review verdicts. jev requires TYPESAFE_API_KEY in the environment and the workbench CLI on PATH." The shipped `.workbench/settings.yml` sets `judge: none`.

It is one setting for the whole workflow, not a per-gate field: `review` rejects unknown keys. With `jev`, every review gate whose rubric has a `jev` block runs the judge. Gates whose rubric has no `jev` block, and `judge: none` or an absent setting, keep the reviewer's verdict. See [Review gates and rubrics](/workbench/configuring-it/review-gates-and-rubrics/) for gate configuration.

To switch it on, set `judge: jev` in the `workflow` section:

```yaml
workflow:
  judge: jev   # none (shipped default) | jev
  steps: ...
```

A partial `workflow` section is not merged with the defaults, so the real file lists its steps. See [Workflow steps](/workbench/configuring-it/workflow-steps/) for the full structure.

No rubric change is needed to switch it on: all five shipped rubrics (`ticket`, `research`, `plan`, `code`, `docs`) define a `jev` block with thresholds `pass: 0.75` and `revise: 0.45`. See [Review gates and rubrics](/workbench/configuring-it/review-gates-and-rubrics/) for the shipped rubrics table.

An invalid value is rejected by the settings schema (`none` and `jev` only). When the `workflow` section is absent, the built-in default flow applies, with `judge: none`. See [Workflow steps](/workbench/configuring-it/workflow-steps/) and [`settings.yml`](/workbench/reference/settings-yml/).

## Storing the key

`workbench judge` needs a TypeSafe API key. Supply it in one of two ways:

- **`workbench auth login typesafe`** — stores the key as the machine-wide stored credential. The service name `typesafe` is case-insensitive. Omitting the service shows a numbered list to choose from, and an unknown service reports `Unknown service "<name>". Available services: TypeSafe (typesafe)`. The command requires an interactive terminal (`Authentication requires an interactive terminal (stdin is not a TTY).`). The key is entered with masked input and saved immediately without remote validation. Success prints `Saved credentials for TypeSafe` (or `Updated credentials for TypeSafe` when updating); an empty key prints `API key cannot be empty.`; cancelling prints `Login cancelled. No credentials were saved.`.
- **`TYPESAFE_API_KEY`** — an environment variable. When non-empty it overrides the stored credential, and the stored credential is not read. When it is empty or whitespace-only it falls back to the stored credential. The key is never stored in or read from `settings.yml`.

Credentials are stored machine-wide at `~/.config/workbench/credentials.json` (directory `0700`, file `0600`). On Windows they are stored at `%USERPROFILE%\.config\workbench\credentials.json` with a user-only ACL. An overly permissive file fails with `Credentials file <path> has overly permissive permissions. Restrict it with: chmod 600 <path>`. A malformed or unexpected file fails with a message such as `Credentials file <path> is not valid JSON. Fix or remove it.` — fix or remove the file.

To remove a stored credential, run `workbench auth logout typesafe`. It prints `Credentials removed for TypeSafe`, or `No credentials stored for TypeSafe.` when none exists; with no service argument and no stored credentials it prints `No stored credentials to remove.`.

:::note
The `/implement` review gate requires `TYPESAFE_API_KEY` set in the environment (and `workbench` on PATH) even when a key is stored with `workbench auth login typesafe`, because the gate checks the variable before running `workbench judge`. If the variable is unset, the review step `failed` with a message naming what is missing. The `workbench judge` CLI itself does fall back to the stored credential when the variable is empty or unset — but for gated runs in `/implement`, export `TYPESAFE_API_KEY` as well.
:::

See [CLI commands](/workbench/reference/cli-commands/) for the full `auth` command reference and [Installation](/workbench/start-here/installation/) for installing the CLI.

## How verdicts and scores work

The gate writes the review state to temporary files and runs `workbench judge --rubric {rubric} --state {files…} --json` from the repository root. `workbench judge` reads the rubric from `.workbench/workflow/rubrics/<name>.yml` relative to the current directory, and the rubric must define a `jev` block.

### What is sent to Jev

The state files depend on the rubric's `target`:

| Rubric `target` | State files sent to Jev |
|---|---|
| `code`, `docs` | The reviewer's report only (the Jev questions are asked against the review report, not the raw diff). |
| `Ticket` | The reviewer's report, the `Ticket:` document and the issue description. |
| `Research`, `Plan` and other document targets | The reviewer's report, the reviewed document (the latest document of that type) and the comparison document (the latest `Ticket:` document, or the issue description when none exists). |

The root README summarises this more briefly; the table above describes the current behaviour.

`workbench judge` reads each state file as text and sends:

- a `POST` to `https://api.typesafe.ai/v1/systemone` with `Authorization: Bearer <key>` and `Content-Type: application/json`;
- model `jev-latest`;
- `state` entries of `{ "file": <path>, "content": <file text> }`;
- `questions` keyed by question id with `type`, `instructions` and `criteria`.

Each question's `weight` is not sent; it is used locally to combine answers. The response carries an answer per question: for a `score` question, `score` and `confidence`; for a `noul` question, a probability `noul`.

### Answers, confidence and thresholds

- **`score` question** — Jev scores levels from 0 (so 10 levels give 0..9). The answer is normalised to 0..1 by dividing by the highest level (`criteria.length - 1`) and clamping to 0..1. Its confidence is the reported `confidence`.
- **`noul` question** — the answer is the probability `p` that the criteria are true. It is normalised as `p` clamped to 0..1, and its confidence is `|2p − 1|` (0 when `p = 0.5`, 1 when `p` is 0 or 1).
- **Combined score and confidence** — weighted means of the per-question normalised values and confidences, using each question's `weight` (positive numbers, validated in the rubric).
- **Verdict** — a combined score at or above `thresholds.pass` is `pass`; at or above `thresholds.revise` is `revise`; below is `escalate`. The shipped rubrics use `pass: 0.75` and `revise: 0.45`, so 0.75 → `pass`, 0.74 → `revise`, 0.45 → `revise` and 0.44 → `escalate`.

For example, suppose a rubric's `score` question (weight 3, 10 levels) is answered 9 with confidence 0.6, and its `noul` question (weight 1) is answered 0.25. The `score` answer normalises to 9 / 9 = 1.000, and the `noul` answer normalises to 0.250 with confidence 0.5. The combined score is (3 × 1 + 1 × 0.25) / 4 = 0.8125 → `pass` (at or above 0.75), and the combined confidence is (3 × 0.6 + 1 × 0.5) / 4 = 0.575.

See [Review gates and rubrics](/workbench/configuring-it/review-gates-and-rubrics/) for the rubric field reference, the `jev` block validation rules and the shipped rubrics table.

### How the gate applies the verdict

The judge verdict replaces the reviewer's verdict and then follows the normal review gate handling: `pass` sets the completion status (or hands off to the manual gate when `manual_review: true`); `revise` sends findings to the producing agent under `max_review_rounds` or escalates at the cap; `escalate` sets `needs-revision` and stops. If the judge says `revise` but the reviewer listed no findings, the low-scoring question answers are used as the findings. The judge score and confidence are recorded in the run report. See [Review gates and rubrics](/workbench/configuring-it/review-gates-and-rubrics/) for the review loop, statuses and escalation.

`judge: none` or absent uses the reviewer's verdict and makes no judge CLI call. With `judge: jev` and a rubric without a `jev` block, the judge is not run and the reviewer's verdict is used.

At the gate, judge exit codes map as follows: `0` → `pass`, `10` → `revise`, `20` → `escalate`, and `1` or `2` → the review step `failed` with the stderr message. A missing `workbench` on PATH or an unset `TYPESAFE_API_KEY` also makes the review step `failed` naming what is missing.

## Running `workbench judge` directly

`workbench judge` can be run standalone as a scoring tool, independent of `/implement`:

```text
workbench judge --rubric <name> --state <file> [--state <file>...] [--json]
```

- **`--rubric <name>`** — required. Names a rubric at `.workbench/workflow/rubrics/<name>.yml` relative to the current directory, so run from the repository root. The rubric must define a `jev` block.
- **`--state <file>`** — required and repeatable. Each file is read as text and sent as state.
- **`--json`** — the global JSON output flag.

For example, `workbench judge --rubric plan --state plan.md --json`.

Exit codes are `0` for pass, `10` for revise, `20` for escalate, `1` for an error and `2` for a usage error.

Plain-text output prints the verdict, the combined score and confidence to three decimal places, then one line per question:

```text
verdict: pass
score: 0.813
confidence: 0.575
quality (score, weight 3): 9 -> 1.000
complete (noul, weight 1): 0.25 -> 0.250
```

Each question line is `<id> (<type>, weight <weight>): <raw value> -> <normalised>`.

With `--json`, a single result object is printed to stdout with keys `verdict`, `score`, `confidence` and `answers`. Each `answers` entry has `type`, `value`, `normalised`, `weight` and `confidence`. Diagnostics and errors go to stderr.

Typical errors include a missing key, a missing `jev` block, an unreadable state file, an invalid or unreadable rubric, HTTP errors and the HTTP 400 token-limit hint; see [Common problems](#common-problems) below. See [CLI commands](/workbench/reference/cli-commands/) for the full CLI reference.

## Common problems

| Message or symptom | Cause | What to do |
|---|---|---|
| `TYPESAFE_API_KEY is not set and no stored credential was found. Export TYPESAFE_API_KEY or run \`workbench auth login typesafe\`; the key is never read from settings.yml.` | No key in the environment and no stored credential | Export `TYPESAFE_API_KEY` or run `workbench auth login typesafe`. The `/implement` gate also requires `TYPESAFE_API_KEY` set in the environment. |
| Review step `failed` naming missing `workbench` or `TYPESAFE_API_KEY` when `judge: jev` | The CLI is not on PATH, or the variable is not set for the gate | Install the CLI on PATH and export `TYPESAFE_API_KEY`. |
| `Rubric "<name>" has no jev block` | `workbench judge` was run on a rubric without a `jev` block; the gate only calls the judge for rubrics that have one | Add a `jev` block or use `judge: none`. |
| `Invalid rubric name "<name>". Use lowercase letters, digits and hyphens.`, `Invalid rubric "<name>":` with `- ` lines, or `Cannot read rubric "<name>" from <path>: <error>` | Rubric name, structure or file problem | Fix the rubric file or run from the repository root. See [Review gates and rubrics](/workbench/configuring-it/review-gates-and-rubrics/) for the structure rules. |
| `Cannot read state file <path>: <error>` | Wrong or missing `--state` path | Pass readable files. |
| `Jev API request failed (HTTP 401): <detail>` | Invalid or expired key | Check the key and log in again. |
| `Jev API request failed (HTTP 400): <detail>` with `Hint: state too large; for code, judge the review report` | The state exceeds the model's token limit | Judge the review report rather than the raw diff or a large document. |
| `Jev API request failed: <error>`, `Jev API response has no answers`, `Jev returned no <type> answer for question "<id>"` or `Jev returned a non-numeric <field> for question "<id>"` | Network or transport failure, or an unexpected response | Check network access and retry; if the response shape is unexpected, report it. |
| `Authentication requires an interactive terminal (stdin is not a TTY).` | `workbench auth login` (or an interactive logout) run non-interactively | Run it in an interactive terminal, or supply `TYPESAFE_API_KEY` for non-interactive runs. |
| `Credentials file <path> has overly permissive permissions. Restrict it with: chmod 600 <path>`, `Credentials file <path> is not valid JSON. Fix or remove it.`, `Credentials file <path> has an unexpected format. ...` or `Credentials file <path> has an unsupported version. Expected version 1.` | Credentials file permissions or contents | Restrict the permissions or fix/remove the credentials file. |
| Jev appears to have no effect | `workflow.judge` is `none` or absent, the rubric has no `jev` block, the step has no gate or is disabled or skipped by its condition, or a stage command other than `/implement` ran | Check `workflow.judge`, the rubric and the gate. See [Review gates and rubrics](/workbench/configuring-it/review-gates-and-rubrics/) and [Workflow steps](/workbench/configuring-it/workflow-steps/). |
| An unexpected `revise` or `escalate` | The judge's score fell below a threshold | Inspect the `workbench judge` score and confidence against the rubric thresholds, and adjust the thresholds or question weights in the rubric. See [Review gates and rubrics](/workbench/configuring-it/review-gates-and-rubrics/) for rubric fields. |

For problems owned elsewhere see [Review gates and rubrics](/workbench/configuring-it/review-gates-and-rubrics/), [Workflow steps](/workbench/configuring-it/workflow-steps/), [CLI commands](/workbench/reference/cli-commands/) and [Troubleshooting](/workbench/reference/troubleshooting/).

## Related pages

- [The workflow](/workbench/using-it/workflow/) — how the flow, status model, resume and gates work.
- [Slash commands](/workbench/using-it/slash-commands/) — command arguments, options and examples.
- [Agents](/workbench/using-it/agents/) — the agent behind each step, and reviewer detail.
- [Your first issue](/workbench/start-here/first-issue/) — a worked walkthrough of the default workflow.
- [Reverting an issue](/workbench/using-it/reverting-an-issue/) — rolling an issue back with `/revert`.
- [Syncing updates](/workbench/using-it/syncing-updates/) — keeping a workbench in step with its source.
- [Workflow steps](/workbench/configuring-it/workflow-steps/) — configuring steps, statuses, conditions and manual reviews.
- [Review gates and rubrics](/workbench/configuring-it/review-gates-and-rubrics/) — gate configuration, the review loop, rubric fields and the shipped rubrics.
- [GitHub Issues](/workbench/configuring-it/github-issues/) — GitHub Issues setup and status labels.
- [Linear](/workbench/configuring-it/linear/) — Linear setup and status labels.
- [`settings.yml`](/workbench/reference/settings-yml/) — the settings file reference.
- [CLI commands](/workbench/reference/cli-commands/) — the `workbench` CLI reference.
- [Troubleshooting](/workbench/reference/troubleshooting/) — common problems and fixes.
- [Installation](/workbench/start-here/installation/) — installing Workbench.
