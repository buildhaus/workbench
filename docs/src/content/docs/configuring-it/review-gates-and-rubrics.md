---
title: Review gates and rubrics
---

A review gate is a check `/implement` runs after a step's agent succeeds. It runs before the step's completion status is finalised and, when the step also sets `manual_review: true`, before the manual gate. The gate spawns a review agent (the `reviewer` by default) against a rubric and returns one of three verdicts: `pass`, `revise` or `escalate`.

Review gates and the review loop are configured in `.workbench/settings.yml`: add `review` to a step in `workflow.steps`, and tune `max_review_rounds`, `log_review_documents` and `judge` at the `workflow` level. The default flow has a single gate on `execute`, running `reviewer` with the `code` rubric and setting `reviewed` when it passes. The Workbench repository's own settings also gate its optional `document` step with the `docs` rubric and `docs-reviewed`.

This page is the review-configuration companion to [The workflow](/workbench/using-it/workflow/) (the flow, status model, resuming and gate behaviour) and [Workflow steps](/workbench/configuring-it/workflow-steps/) (step fields, adding and removing steps, conditions, manual review and flow validation). It owns the gate configuration procedure (`workflow.steps[].review`), the review loop settings (`max_review_rounds`, `log_review_documents`), review round and escalation behaviour, the `Review:` document format, and rubric structure, the shipped rubrics and their limits. For adjacent material see [Jev quality gate](/workbench/configuring-it/jev-quality-gate/), [Agents](/workbench/using-it/agents/), [Your first issue](/workbench/start-here/first-issue/), [Slash commands](/workbench/using-it/slash-commands/), [`settings.yml`](/workbench/reference/settings-yml/), [Syncing updates](/workbench/using-it/syncing-updates/), [Reverting an issue](/workbench/using-it/reverting-an-issue/), [GitHub Issues](/workbench/configuring-it/github-issues/), [Linear](/workbench/configuring-it/linear/) and [Troubleshooting](/workbench/reference/troubleshooting/).

Review gates run only under `/implement`. Direct stage commands other than `/review` do not run gates, disabled steps get no gate, and a step skipped by its condition gets no gate. Standalone `/review <issue-id>` runs the reviewer with its defaults and changes no status; see [Slash commands](/workbench/using-it/slash-commands/).

## How a review gate runs

### Gate order and inputs

For a step that declares `review`, `/implement` runs the gate after the step's agent succeeds:

- **Order** — step agent → review gate → manual gate. The step's completion status is finalised after the gate passes, or deferred to the manual gate when `manual_review: true` (configured in [Workflow steps](/workbench/configuring-it/workflow-steps/)). A manual gate never replaces a review gate.
- **Only `/implement`** — configured gates run only in `/implement`. Disabled steps and condition-skipped steps get no gate; direct stage commands other than `/review` do not run gates.
- **Standalone `/review`** — `/review <issue-id>` runs the reviewer directly with the defaults `Step: execute`, `Rubric: code`, `Round: 1` and `Post review document: yes`. It does not set `reviewed`, `needs-revision` or any other status and does not run the orchestration loop. See [Slash commands](/workbench/using-it/slash-commands/).

`/implement` spawns `review.agent` with a prompt containing the issue ID and these fields:

```text
Step: {step.name}
Rubric: {review.rubric}
Round: {N}
Post review document: yes|no
Instructions: {path}
```

`Rubric` is always passed, so the reviewer never falls back to its `code` default in a gate. `Post review document` comes from `log_review_documents`, and `Instructions` is included when the producing step declares `instructions`. `/implement` then parses the reviewer's header block (`Verdict`, `Step`, `Round`); a missing or invalid header means the review step `failed` and the run stops.

### Target selection

The reviewer selects what to review from the rubric's `target`:

| `target` | What the reviewer checks |
|---|---|
| `code` | The implementation: plan conformance and automated verification against the latest `Plan:` and `Execution Notes:` documents, with `Research:` supplementary. |
| `docs` | The documentation files changed in the working tree (`git status` / `git diff`), checked against the latest `Ticket:`, `Plan:` and `Execution Notes:` documents and the `Instructions` file when provided. If no documentation files changed, it verifies that `Nothing to update` is justified. Missing PM `Documentation:` documents are not treated as missing output. |
| `Ticket` | The latest `Ticket:` document, checked against the issue description. |
| `Plan` | The latest `Plan:` document, checked against the latest `Ticket:` and `Research:` documents. |
| `Research` | A light check: a `Research:` document exists, the latest addresses the ticket's questions and research hooks, and every file path it cites exists (`test -e`). It does not redo the research. |
| Any other document type | The latest document with that title prefix, checked against the latest `Ticket:` document. |

For every target the reviewer retrieves the issue and all linked documents, uses the latest `Ticket:` as the ticket content (falling back to the issue description), and does not read local `thoughts/` files as inputs.

### Verdicts

The reviewer returns exactly one verdict:

- **`pass`** — no blocking findings.
- **`revise`** — there are defects the producing agent can fix. For `code`, any failed automated verification is a `revise` finding.
- **`escalate`** — a human decision is needed (conflicting requirements, scope change, missing inputs).

Verdict effects are covered in Review rounds and escalation.

### Report and review documents

The report starts with this header block:

```text
- Verdict: pass|revise|escalate
- Step: {step}
- Round: {round}

### Findings
1. [Actionable finding — required when Verdict is revise or escalate]
```

`code` reviews add a validation report with implementation status, automated verification results, code review findings, manual testing required and recommendations. Document rubrics and the `docs` target add a short checklist result instead: one line per checklist `id` with `✓` or `✗` and a brief reason, and `docs` also lists the documentation files reviewed.

The reviewer always returns the full report in its output. When `Post review document` is `yes`, it also posts a `Review:` document and writes a local copy; see Logging review documents.

The reviewer may spawn `codebase-locator` and `codebase-analyzer` for discovery only, keeping all review judgement in the main context. It makes no edits and never changes status — the orchestrator reacts to its verdict. See [Agents](/workbench/using-it/agents/) for the reviewer's inputs and outputs.

## Adding a gate to a step

A step declares a review gate with a `review` object in its `workflow.steps` entry. Every field:

| Field | Required | Default | What it controls |
|---|---|---|---|
| `review` | No | — | The review gate run after the step succeeds. Unknown keys are rejected (`additionalProperties: false`). |
| `review.agent` | No | `reviewer` | Review agent body name, resolving to `.workbench/workflow/agents/{agent}.body.md`. Must match `^[a-z][a-z0-9-]*$`. |
| `review.rubric` | Yes, whenever `review` is present | — | Rubric name, resolving to `.workbench/workflow/rubrics/{rubric}.yml`. Must match `^[a-z][a-z0-9-]*$`. Required in both the settings schema and flow validation. |
| `review.status` | No | — | Status set when the review passes. Same pattern, reserved-status and uniqueness rules as `status`. |

The settings schema is at `.workbench/schemas/settings.json`; see [`settings.yml`](/workbench/reference/settings-yml/) for the full settings reference.

### Worked example

A new workbench gates only `code` by default. This `workflow` section adds gates to the earlier steps too, while `execute` keeps its `code` gate:

```yaml
workflow:
  max_review_rounds: 2
  log_review_documents: true
  judge: none
  steps:
    - name: ticket
      agent: ticketer
      status: open
      review:
        rubric: ticket
    - name: research
      agent: researcher
      status: researched
      review:
        rubric: research
    - name: plan
      agent: planner
      status: planned
      review:
        rubric: plan
    - name: execute
      agent: executer
      status: implemented
      review:
        agent: reviewer
        rubric: code
        status: reviewed
    - name: commit
      agent: committer
```

Each gate without `review.status` relies on the `review.agent` default (`reviewer`) and defers the step's own `status` until the review passes. `execute` is two-stage: `implemented` on agent success, then `reviewed` when the review passes. The snippet is a complete `workflow` section because a partial section is not merged with the default flow and must pass flow validation. See [Workflow steps](/workbench/configuring-it/workflow-steps/).

The Workbench repository ships a second gate: its optional `document` step uses `review` with `agent: reviewer`, `rubric: docs` and `status: docs-reviewed`. See [Workflow steps](/workbench/configuring-it/workflow-steps/) for the full `document` step configuration.

### Status effects

Gate configuration changes how a step's statuses behave. A step's **completion status** is `review.status` when present, otherwise `status`.

- **Two-stage step (`review.status` present)** — `status` is set on agent success, before round 1; `review.status` is set when the review passes. With `manual_review: true`, `review.status` is deferred to manual approval.
- **Gate without `review.status`** — the step's `status` is deferred past the review and set only when the review passes.
- **Statusless step with a gate** — no status changes at all.
- **`review.status` rules** — same as `status`: pattern `^[a-z][a-z0-9-]*$`, unique across all configured `status` and `review.status` values (including disabled steps), and never `needs-revision` or `decomposed`.

The `review` stop-step alias resolves to the first enabled step declaring `review.status` (in this repository, `execute` with `reviewed`). See [The workflow](/workbench/using-it/workflow/) for the status model and [Workflow steps](/workbench/configuring-it/workflow-steps/) for stop-step and validation detail.

### Flow validation and runtime checks

Flow validation runs before any agent is dispatched:

- **`review.rubric`** — a step declaring `review` without `review.rubric` fails flow validation (`Workflow validation failed`, rubric rule); the schema also requires it.
- **`review.agent`** — a referenced review agent body file that does not exist fails flow validation (body-exists rule).
- **`instructions`** — when the producing step declares `instructions`, the file must exist; it is passed to the gate as `Instructions: {path}`.
- **Not checked** — flow validation does not check that the rubric file at `.workbench/workflow/rubrics/{rubric}.yml` exists or is valid.

The reviewer handles a missing rubric file at run time: for `code` it uses the built-in code review process, and for any other rubric it stops and reports `failed: rubric not found`. Unknown keys in `review` are rejected by the settings schema. Flow validation happens inside `/implement`; there is no CLI workflow-validation command. See [Workflow steps](/workbench/configuring-it/workflow-steps/) for the full list of validation rules.

### Changing or removing a gate

To add a gate, add a `review` object to the step entry with at least `rubric`, plus optional `agent` and `status`. To change a gate, change `review.rubric` or `review.agent` (create the custom review agent body file first if you name a new `review.agent`), or add or remove `review.status`.

To remove a gate, delete the step's `review` object:

- **No review** — the step no longer runs a review gate.
- **Status semantics revert** — with no gate, the step's `status` is set when its agent succeeds and is not deferred for a review.
- **Completion status and allowed set** — if `review.status` was the step's only completion status, the completion-status flow rule and the allowed status set are affected; add `status` or ensure another completion status. An issue left on a removed `review.status` is no longer a valid starting point: `/implement` stops with `Status-ticket validation failed` (`invalid value`) and its status needs resetting. See [Workflow steps](/workbench/configuring-it/workflow-steps/) for the validation text.
- **Artefacts** — review-gate artefacts (`Review:` documents and local review copies) belong to the `review.status` point for `/revert`; see [Reverting an issue](/workbench/using-it/reverting-an-issue/).

Gates are not run by stage commands other than `/review`, and a disabled step's gate does not run. See [Workflow steps](/workbench/configuring-it/workflow-steps/) for disabling steps and conditions.

## Review rounds and escalation

### Round numbering and max_review_rounds

`max_review_rounds` is a workflow-level setting in `.workbench/settings.yml`: an integer with a minimum of `0` and a default of `2`. The schema describes it as the maximum number of revisions after a `revise` review verdict before the orchestrator escalates. The shipped workflow sets `2`.

- **Per-run budget** — the revision budget is per `/implement` run and resets on each run. `0` allows no revisions, so the first `revise` escalates immediately.
- **Round numbering** — agent review round numbering starts at round `1`, or at the latest agent review round + 1 when resuming from `needs-revision`. It counts only agent review `Review:` documents and rounds; manual gate documents and manual rounds never advance it.
- **Agent rounds only** — `max_review_rounds` caps agent review rounds only. A manual feedback round that re-runs the review gate in the same `/implement` run continues the same run's loop: next agent round number, the same revisions-used-in-this-run budget and the same cap and escalation behaviour. Manual feedback rounds neither consume nor reset the budget. See [Workflow steps](/workbench/configuring-it/workflow-steps/) for manual review configuration and the manual feedback loop.

### The revise loop

`revise` is the normal find-and-fix loop until the work passes or the cap is reached — not a failure. On `revise` with revisions used in this run below `max_review_rounds`:

1. `/implement` sets `status:needs-revision`.
2. It sends the findings to the producing agent (the step's `agent`): resuming its session if it is still available in this run, otherwise spawning it fresh with the findings and the instruction "revise your previous {document type} document" (for code: "fix the findings in your previous implementation").
3. After the producing agent succeeds, it sets the step's `status` again when the step has `review.status` (two-stage step), then runs round `N+1`.

A `pass` verdict ends the loop and leads to the completion status, or to the manual gate when `manual_review: true`.

### Escalation

Escalation happens on an `escalate` verdict or on `revise` at the cap (after `max_review_rounds` revisions in the run). On escalation, `/implement` sets `status:needs-revision` (it is not yet set when the first round escalates), then stops. Escalation stops the run like a blocked question: no subsequent agents run. The stop conditions include a review verdict of `escalate` and a review requesting revision after `max_review_rounds` revisions in the run.

The user escalation presents the findings, the options (rerun `/implement` after addressing them / adjust manually), and a `Recommended default:`. The run reports `Partial` with `Final Stop Reason: review escalated at {step} round {N}`.

Review escalation is fixed by the implement skill and is distinct from the `orchestrator.escalation` settings (`escalate_on_blocking`, `escalate_on_critical`, `max_auto_answers_per_step`), which control when agent questions are escalated to the user. See [Workflow steps](/workbench/configuring-it/workflow-steps/) and [`settings.yml`](/workbench/reference/settings-yml/).

### Resuming from needs-revision

After addressing the findings yourself (or adjusting manually), run `/implement` again. It resumes from `status:needs-revision`; the revision budget resets for the new run while agent round numbering continues from the existing agent `Review:` documents.

- **Agent review document** — `/implement` fetches the latest `Review:` document (an agent review document, not a manual gate document) and re-runs that step's review gate first at `Round + 1` against the current output, because you may have addressed the findings manually. Only when that round returns `revise` are the new findings sent to the producing agent (fresh spawn), following the normal Review Gate loop.
- **No `Review:` document** — if there is none (for example because `log_review_documents: false`), `/implement` escalates asking which reviewed step to revise. The options are the enabled steps that declare `review` or set `manual_review: true`, and the recommended default is the first of them after the furthest completed status.
- **Conditions** — conditions are not evaluated when resuming from `needs-revision`; dispatch routes to the step named in the latest `Review:` document. See [Workflow steps](/workbench/configuring-it/workflow-steps/) for conditions and [The workflow](/workbench/using-it/workflow/) for resume rules.

### Logging review documents

`log_review_documents` is a workflow-level boolean in `.workbench/settings.yml`, default `true`. The schema describes it as: when true, each review round is saved as a `Review:` PM document.

- **When `true`** — the reviewer posts a `Review:` document titled `Review: {issue_id} - {step} (round {round})` with the full report, plus a local convenience copy at `thoughts/reviews/{issue_id}_{step}_round{round}_review.md`. It does this when the `Post review document` prompt field is `yes`, which `/implement` sets from `log_review_documents`. The document is created through the project management tool's append-only document operation; see [GitHub Issues](/workbench/configuring-it/github-issues/) and [Linear](/workbench/configuring-it/linear/) for how documents are stored.
- **When `false`** — no agent review document and no local copy are produced. The resume-from-`needs-revision` path then has no `Review:` document to name the step and escalates asking which reviewed step to revise.
- **Why they matter** — review documents drive resume routing and round numbering; they are append-only and the latest is used.

Manual review gate documents use `(manual round N)` titles, a `Manual Review: yes` header and an `approval` or `feedback` verdict; they are configured by `manual_review` and covered in [Workflow steps](/workbench/configuring-it/workflow-steps/).

### The judge setting

`workflow.judge` is `none` (the default) or `jev`: one workflow-level setting for all gates, not a per-gate field (`review` rejects extra keys).

- **`none`** — the reviewer's verdict is used and no judge CLI is called; `jev` blocks in rubrics are inert.
- **`jev`** — each review gate whose rubric has a `jev` block runs the Jev judge, and the judge verdict replaces the reviewer's verdict. Before running it, the gate requires `workbench` on PATH and `TYPESAFE_API_KEY` set; if either is missing, the review step `failed`. Judge exit codes map `0` → pass, `10` → revise, `20` → escalate, and `1`/`2` → the review step `failed` with the stderr message.

See [Jev quality gate](/workbench/configuring-it/jev-quality-gate/) for what Jev adds, setup, authentication, scoring, confidence and the `workbench judge` command.

## Rubrics

### Where rubrics live

Rubrics live at `.workbench/workflow/rubrics/{rubric}.yml`. A step's `review.rubric` names the rubric file and must match `^[a-z][a-z0-9-]*$`; the reviewer reads `.workbench/workflow/rubrics/{rubric}.yml` and applies its `checklist`. A rubric's `name` must equal its file name.

Rubrics are workbench-owned and synced with `workbench sync`; per-project overrides are not supported yet. See Writing a custom rubric for the sync caveat and [Syncing updates](/workbench/using-it/syncing-updates/) for sync behaviour.

### Rubric fields

| Field | Required | What it does |
|---|---|---|
| `name` | Yes | The rubric name; must equal the file name. |
| `target` | Yes | What is reviewed: `Ticket`, `Research` or `Plan` (the latest document of that type), `code` (the implementation), or `docs` (working-tree documentation changes). The reviewer interprets this value; any other document type falls through to the generic document check. |
| `description` | No | One-line purpose. |
| `checklist` | Yes | The reviewer checks; each item has an `id` and a `check`. Findings reference the checklist `id`. |
| `jev` | No | Optional; used only when `workflow.judge` is `jev`. Contains `thresholds` (`pass`, `revise`: a combined score at or above `pass` → pass, at or above `revise` → revise, below → escalate) and `questions` (keyed answers combined by weight). Each question has `id`, `type` (`score` with 2–10 level descriptions lowest first, or `noul` with `true`/`false` criteria), `weight`, `instructions` and `criteria`. |

The rubric field reference is also documented in the header of `.workbench/workflow/rubrics/plan.yml`.

### Validation rules and when they apply

The rubric loader (`loadRubric`) validates a rubric file when `workbench judge` runs and in repository tests — not in the reviewer gate path. It rejects a rubric with these messages:

- **Name pattern** — `Invalid rubric name "<name>". Use lowercase letters, digits and hyphens.` when the name does not match lowercase letters, digits and hyphens.
- **Unreadable file** — `Cannot read rubric "<name>" from <path>: <error>` when the file cannot be read or parsed as YAML.
- **Structure** — `Invalid rubric "<name>":` followed by one `- ` line per problem: a rubric must be a YAML mapping; `name` must match the file name; `jev` must be a mapping; `jev.thresholds` must satisfy `0 <= revise <= pass <= 1`; `jev.questions` must not be empty; question ids must be unique; and per question, `id` and `instructions` must be non-empty, `weight` must be greater than 0, `score` criteria must list 2–10 levels, `noul` criteria must define `true` and `false`, and `type` must be `score` or `noul`.

The loader does not validate `target`, `description`, `checklist` or unknown extra keys, and there is no rubric JSON schema file. Flow validation does not check that the rubric file exists; the reviewer reads the file directly and only handles a missing file (`code` uses the built-in code review fallback, any other rubric stops with `failed: rubric not found`). `workbench judge` invoked on a rubric without a `jev` block reports `Rubric "<name>" has no jev block`. See [Jev quality gate](/workbench/configuring-it/jev-quality-gate/) for judge command detail.

### How the reviewer applies a rubric

The reviewer reads the rubric file and applies its `checklist`; findings reference the checklist `id` they relate to. Its verdict follows the `pass`, `revise` and `escalate` definitions. The reviewer does not run the judge loader, so a mismatched `name` or a malformed `jev` block is not rejected at reviewer time.

### Writing a custom rubric

Create a file at `.workbench/workflow/rubrics/{name}.yml` whose `name` matches the file name, with a supported `target`, a description and checklist entries. For example:

```yaml
name: my-review
target: Plan
description: Checks that the plan is ready to implement.
checklist:
  - id: complete
    check: Every requirement is covered by a phase.
  - id: verifiable
    check: Each phase has runnable automated verification.
```

Save it as `.workbench/workflow/rubrics/my-review.yml` and reference it with `review.rubric: my-review`. Adding a `jev` block enables Jev scoring when `workflow.judge: jev`; it must follow the field rules (thresholds `0 <= revise <= pass <= 1`, non-empty question list, unique ids, non-empty `instructions`, `weight > 0`, and `score` 2–10 levels or `noul` true/false criteria). See [Jev quality gate](/workbench/configuring-it/jev-quality-gate/).

**Sync caveat.** Shipped rubrics are workbench-owned and synced with `workbench sync`, and per-project overrides are not supported yet. `.workbench/workflow` is a managed `sync.paths` entry, so editing a shipped rubric in place is overwritten on the next sync. `workbench sync` merges over same-named files and keeps destination-only files: a distinct-named custom rubric (such as `my-review.yml`) survives sync, while a custom file reusing a shipped name can be overwritten. See [Syncing updates](/workbench/using-it/syncing-updates/).

### Shipped rubrics

Five rubrics ship in `.workbench/workflow/rubrics/`. Each has a `jev` block with thresholds `pass: 0.75` and `revise: 0.45`.

| Rubric | `target` | Checklist ids | Jev questions (type, weight) |
|---|---|---|---|
| `ticket` | `Ticket` | `problem-stated`, `testable-requirements`, `explicit-scope`, `research-hooks`, `no-conflicts` | `requirements_testable` (score, 2), `scope_explicit` (noul, 1), `free_of_conflicts` (noul, 1) |
| `research` | `Research` | `exists`, `answers-ticket`, `references-resolve` | `answers_ticket` (noul, 1) |
| `plan` | `Plan` | `covers-requirements`, `incremental-phases`, `success-criteria`, `concrete-references`, `scope-respected`, `no-open-questions` | `requirements_covered` (score, 3), `has_verification` (noul, 1), `no_open_questions` (noul, 1) |
| `code` | `code` | `automated-verification`, `plan-conformance`, `deviations-justified`, `no-regressions` | `verification_passed` (noul, 3), `plan_conformance` (score, 2), `no_blocking_issues` (noul, 1) |
| `docs` | `docs` | `decision-justified`, `user-facing-covered`, `accuracy`, `instructions-followed`, `links-and-format` | `decision_justified` (noul, 3), `user_facing_covered` (score, 3), `accuracy` (noul, 2), `instructions_followed` (noul, 2), `links_and_format` (noul, 1) |

- **`ticket`** — description: "Checks that the ticket states the problem, testable requirements and clear scope."
- **`research`** — description: "Light check that the research exists, answers the ticket and cites real files." The review is deliberately light: it does not redo the research.
- **`plan`** — description: "Checks that the plan is complete, verifiable and consistent with the ticket."
- **`code`** — description: "Checks that the implementation passes verification and conforms to the plan." Its Jev questions are asked against the review report, not the raw diff. If the `code` rubric file is missing, the reviewer falls back to its built-in code review process.
- **`docs`** — description: "Checks that the documentation changes cover the user-facing changes and follow the repository's instructions." It reviews working-tree documentation changes and treats a justified `Nothing to update` as a valid outcome; missing PM `Documentation:` documents are not missing output. Its Jev questions are asked against the review report, not the raw diff.

The `docs` rubric ships in every workbench. The `document` step itself is off by default in new workbenches: `workbench init` removes the step, the documentation-only `execute` condition and `docs/`, but keeps the rubric, the `documenter` agent body and `/document`. This repository enables the step with its `reviewer`/`docs`/`docs-reviewed` gate; see [Workflow steps](/workbench/configuring-it/workflow-steps/).

### Current limits

- **Owned and synced** — rubrics are workbench-owned and synced; per-project overrides are not supported yet. A distinct-named custom rubric survives `workbench sync`; a shipped name can be overwritten.
- **Target set** — the shipped rubrics cover `Ticket`, `Research`, `Plan`, `code` and `docs`. `target` is a free-form string interpreted by the reviewer; an unknown value falls through to the generic document branch.
- **Missing rubric** — flow validation does not check that a `review.rubric` file exists. A missing non-`code` rubric stops the review with `failed: rubric not found`; a missing `code` rubric falls back to the built-in code review process.
- **Reviewer validation** — the reviewer does not validate rubric structure or the `name`/file match.
- **Judge loader validation** — the loader validates the rubric in `workbench judge` and tests only. It does not check `target`, `checklist` or descriptions, allows 2–10 score levels while the shipped rubrics use 10, checks `noul` true/false criteria for presence only, and there is no rubric JSON schema file.
- **Jev is opt-in** — a rubric's `jev` block is inert unless `workflow.judge` is `jev`, a single workflow-level setting for all gates rather than per gate. The `jev` block is only used for rubrics that have one; `workbench judge` invoked directly on a rubric without a `jev` block errors.
- **Gate-level Jev preconditions** — with `judge: jev`, the gate requires `workbench` on PATH and `TYPESAFE_API_KEY` set; a missing one fails the review step naming what is missing, and judge exit `1`/`2` fails the review step with the stderr message.
- **Per-gate override** — `review.agent` is the only per-gate override; there is no per-gate judge or per-rubric agent setting.

Scoring, confidence, state files, authentication and the `workbench judge` command are covered in [Jev quality gate](/workbench/configuring-it/jev-quality-gate/).

## Common problems

| Message | Cause | What to do |
|---|---|---|
| `Workflow validation failed` with the rubric rule | A step declares `review` without `review.rubric` (the schema also requires it) | Add `review.rubric` to the gate. |
| `Workflow validation failed` with the body-exists rule | A referenced `review.agent` body file does not exist | Create `.workbench/workflow/agents/{agent}.body.md` or correct `review.agent`. |
| `failed: rubric not found` | The rubric file at `.workbench/workflow/rubrics/{rubric}.yml` is missing and the rubric is not `code` | Create the rubric file or correct `review.rubric`. For `code`, the reviewer uses the built-in code review process instead. |
| `Invalid rubric name "<name>". Use lowercase letters, digits and hyphens.` | The rubric name does not match `^[a-z][a-z0-9-]*$` (judge loader) | Rename the file and/or `review.rubric`, and set `name` to match, using lowercase letters, digits and hyphens. |
| `Invalid rubric "<name>":` with `- name "<name>" does not match the file name` or other `- ` lines | The judge loader found a structural problem such as a name/file mismatch, bad `jev` thresholds, empty questions, duplicate ids, or an invalid weight, type or criteria | Fix the rubric file to match the field rules. This validation applies to judge and test paths, not the reviewer gate. |
| `Cannot read rubric "<name>" from <path>: <error>` | The rubric file is missing or unreadable, or the YAML is invalid (judge loader) | Check the path and the YAML, and run from the repository root (rubric paths are relative). |
| `Rubric "<name>" has no jev block` | `workbench judge` was invoked on a rubric without a `jev` block; the `/implement` gate only runs the judge for rubrics that have one | Add a `jev` block if Jev scoring is wanted; otherwise use `judge: none` or run the reviewer without Jev. |
| Review step `failed` on Jev prerequisites | With `judge: jev`, `workbench` is not on PATH or `TYPESAFE_API_KEY` is unset; or the judge exited `1`/`2`, failing the step with the stderr message (for example `TYPESAFE_API_KEY is not set and no stored credential was found.`) | Install the CLI on PATH and set `TYPESAFE_API_KEY` for the gate; check the stderr message for other judge errors. See [Jev quality gate](/workbench/configuring-it/jev-quality-gate/). |
| Review gate not running | The step is disabled, the step was skipped by its condition, the step has no `review` key, or you ran a stage command other than `/implement` or `/review` | Enable the step, check its condition, add `review`, or use `/implement` (or `/review` for a standalone default review). See [Workflow steps](/workbench/configuring-it/workflow-steps/). |
| `Final Stop Reason: review escalated at {step} round {N}` with `needs-revision` | The review returned `escalate` or `revise` at the revision cap; `/implement` set `needs-revision` and stopped | Read the findings, address them and rerun `/implement` (resuming re-reviews first at the next round). The escalation options are to rerun after addressing the findings or adjust manually, with a `Recommended default:`. |
| No `Review:` document when resuming from `needs-revision` | `log_review_documents: false` (or documents not logged), so there is no `Review:` document to name the step | `/implement` asks which reviewed step to revise. Set `log_review_documents: true` to keep the route deterministic. |
| Review documents not logged | `log_review_documents: false` suppresses both the `Review:` document and the local copy | Set `log_review_documents: true` (the default) to save each round. |
| Rubric edits overwritten after sync | Shipped rubrics live in `.workbench/workflow` (a managed sync path) and are workbench-owned | Create a distinct-named custom rubric (for example `my-review.yml`) and reference it, or change the source workbench. Per-project overrides are not supported yet. See [Syncing updates](/workbench/using-it/syncing-updates/). |
| `Workflow validation failed` for a duplicate or reserved `review.status` | Statuses must be unique across all configured steps (including disabled) and must not be `needs-revision` or `decomposed` | Pick a distinct, unreserved status value. See [Workflow steps](/workbench/configuring-it/workflow-steps/). |
| `Status-ticket validation failed` with `- Reason: invalid value` after a gate was removed | The issue still has a `review.status` label that is no longer in the allowed status set | Reset the issue's status to an allowed value, or restore the gate or step configuration. See [Workflow steps](/workbench/configuring-it/workflow-steps/). |
| Review gate fails after switching to a custom `review.agent` | The custom review agent's output had no valid `Verdict`/`Step`/`Round` header, so the review step `failed` | Ensure the custom review agent returns the exact header block and that its rubric file exists. |

For general problems see [Troubleshooting](/workbench/reference/troubleshooting/); for step configuration problems see [Workflow steps](/workbench/configuring-it/workflow-steps/).

## Related pages

- [The workflow](/workbench/using-it/workflow/) — how the flow, status model, resume and gates work.
- [Slash commands](/workbench/using-it/slash-commands/) — command arguments, options and examples.
- [Agents](/workbench/using-it/agents/) — the agent behind each step, and custom-agent detail.
- [Your first issue](/workbench/start-here/first-issue/) — a worked walkthrough of the default workflow.
- [Reverting an issue](/workbench/using-it/reverting-an-issue/) — rolling an issue back with `/revert`.
- [Syncing updates](/workbench/using-it/syncing-updates/) — keeping a workbench in step with its source.
- [Workflow steps](/workbench/configuring-it/workflow-steps/) — configuring steps, statuses, conditions and manual reviews.
- [Jev quality gate](/workbench/configuring-it/jev-quality-gate/) — the optional judge for reviews.
- [GitHub Issues](/workbench/configuring-it/github-issues/) — GitHub Issues setup and status labels.
- [Linear](/workbench/configuring-it/linear/) — Linear setup and status labels.
- [`settings.yml`](/workbench/reference/settings-yml/) — the settings file reference.
- [CLI commands](/workbench/reference/cli-commands/) — the `workbench` CLI reference.
- [Troubleshooting](/workbench/reference/troubleshooting/) — common problems and fixes.
- [Installation](/workbench/start-here/installation/) — installing Workbench.
