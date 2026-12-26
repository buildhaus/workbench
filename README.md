# workbench

## What is Workbench?
Workbench is a mono-repo template that engineers clone for a consistent, structured development environment. It wires together multiple project repos as git submodules and provides a standard set of slash commands for orchestrating AI coding agents through a defined development workflow.

### Problem 1: Configuration Pollution
In multi-repo team environments, development configuration — editor settings, linter rules, CI pipelines, git hooks, and sub-agent configuration — drifts out of sync across team members. Each engineer maintains their own ad-hoc setup, leading to inconsistent tooling, broken pipelines, and onboarding friction. Workbench solves this by centralizing all configuration in a single mono-repo template. Engineers clone it and get a complete, consistent environment: `.opencode/` commands and skills, `.workbench/` settings, and standardized tooling are all pre-configured.

### Problem 2: Context Loss
AI coding agents lose context between sessions. Without a structured workspace, each new session requires re-explaining the project structure, conventions, and active work — wasting time and producing inconsistent results. Workbench gives AI agents a persistent home. Git submodules keep projects organized, issue tracking integration and slash commands maintain workflow state across sessions, and the `.workbench/` and `.opencode/` directories store project-specific configuration that agents reference automatically.

### Problem 3: Agentic SDLC
Without standardized workflows, each team member interacts with AI coding agents differently — different prompts, different quality gates, different review processes. This leads to uneven code quality and unpredictable delivery. Workbench provides a structured Agentic Software Development Life Cycle (ASDLC) — a pipeline of slash commands (`/ticket`, `/research`, `/plan`, `/execute`, `/review`, `/commit`) that guide every issue through consistent stages, each powered by a dedicated sub-agent with a specific responsibility. The human runs the slash commands; the agents execute the structured workflows.

[![CI](https://github.com/buildhaus/workbench/actions/workflows/ci-workbench-cli.yml/badge.svg)](https://github.com/buildhaus/workbench/actions/workflows/ci-workbench-cli.yml)
[![npm](https://img.shields.io/npm/v/@buildhaus/workbench)](https://www.npmjs.com/package/@buildhaus/workbench)
[![JSR](https://jsr.io/badges/@buildhaus/workbench)](https://jsr.io/@buildhaus/workbench)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

## Getting Started

### 1. Prerequisites
- [Bun](https://bun.sh) installed (1.4.0 or later)
- [gh CLI](https://cli.github.com) installed and authenticated (`gh auth login`)

### 2. Install the CLI

Choose to install the CLI from the package manager or the source code.

#### 2.1 Install from the package manager (recommended)

Install the package from [![npm](https://img.shields.io/npm/v/@buildhaus/workbench)](https://www.npmjs.com/package/@buildhaus/workbench) or [![JSR](https://jsr.io/badges/@buildhaus/workbench)](https://jsr.io/@buildhaus/workbench).

For example:

```bash
npm install -g @buildhaus/workbench
```

#### 2.2 Install from the cloned repo

If you have cloned the repo and you don't want to install the package from npm (or other sources) then this is how you install the package.

```bash
cd packages/workbench-cli
bun install
bun link
```
See [packages/workbench-cli/README.md](packages/workbench-cli/README.md) for full CLI documentation.

### 3. Initialize your workbench

> [!IMPORTANT] 
> Run the following command in a folder where workbench folder should be created.

```bash
workbench init
```
This launches an interactive flow to fork, clone, and wire up your repositories.


## Folder structure

| Folder | Purpose |
|--------|---------|
| `.opencode/` | Slash commands, workflow sub-agents, skills, and MCP configuration |
| `AGENTS.md` | Canonical harness-neutral agent instructions (imported by `CLAUDE.md`) |
| `packages/workbench-cli/` | The `workbench` CLI tool (TypeScript, Bun) |
| `projects/` | Git submodules for code repositories |
| `resources/` | Git submodules for documentation/resource repositories |
| `scripts/` | Placeholder for helper scripts |
| `thoughts/` | Planning notes, research, and ticket documentation (Not checked in) |

## Working on issues

Once your workbench is set up, work on issues using the built-in slash commands in either [OpenCode](https://opencode.ai/) or [Claude Code](https://claude.ai/code). Both implement the same structured flow from issue analysis through to review.

### Prerequisites

- [OpenCode](https://opencode.ai/) 2.x (verified on 2.1.2) or [Claude Code](https://claude.ai/code) installed
- A configured project management tool (see [Project Management](#project-management) below)

### The development flow

```
/implement
```

`/implement` is the end-to-end orchestrator. It resumes from the issue's
current status label and runs the remaining commands automatically.
Each `/implement` run also creates a PM document with an implementation report.

Manual flow remains available:

```
/ticket → /research → /plan → /execute → /review → /commit
```

Each command takes an issue ID as its argument and is best run in a fresh OpenCode session:

| Command | What it does |
|---------|-------------|
| `/ticket {issue-id}` | Structures an issue for development |
| `/research {issue-id}` | Researches the codebase in context of the issue |
| `/plan {issue-id}` | Creates a detailed implementation plan |
| `/execute {issue-id}` | Implements the plan |
| `/review {issue-id}` | Reviews the execution against the plan |
| `/implement {issue-id} [stop-step]` | Orchestrates all remaining workflow steps, optionally bounded to a stop-step |
| `/commit` | Commits the changes in atomic commits, ready for review |
| `/revert {issue-id} [state] [owner/repo]` | Rolls an issue back to an earlier status (or the original state when `state` is omitted) |

`/revert` is user-invoked only and never run by `/implement`. Omitting `state` reverts to the original state (no status label and no agent artifacts). It is destructive: it always shows a complete plan and waits for explicit confirmation before deleting PM documents and local `thoughts/` copies, resetting issue commits, and restoring or removing the status label. It is flow-agnostic — steps, statuses and artifacts are derived at run time from the resolved workflow and agent bodies.

### How it works

Under the hood, each slash command is powered by a dedicated sub-agent:

- **ticketer** — powered by `/ticket`. Handles interactive Q&A, scope boundary exploration, and ticket writing.
- **researcher** — powered by `/research`. Runs a multi-phase pipeline to locate, pattern-match, and analyze relevant code in the codebase.
- **planner** — powered by `/plan`. Interacts on design decisions and writes detailed phased implementation plans.
- **executer** — powered by `/execute`. Implements phases sequentially, tracks deviations from the plan, and writes execution notes.
- **reviewer** — powered by `/review`. Validates the implementation against plan specifications and writes review reports.
- **committer** — powered by `/commit`. Creates atomic git commits with conventional messages and issue trailers.
- **reverter** — powered by `/revert`. Rolls an issue back to an earlier state by deleting later PM documents and local copies, resetting code, and restoring the status label; derives artifacts from the resolved flow and agent bodies.

`/implement` orchestrates these sub-agents automatically, advancing through the workflow based on the issue's current status label. The orchestrator sets the status labels; stage commands run on their own (for example `/plan`) do not change status.

### Example

```bash
# Manual flow
/ticket PAP-1234
/research PAP-1234
/plan PAP-1234
/execute PAP-1234
/review PAP-1234
/commit

# Orchestrated flow
/implement PAP-1234

# ONLY for GitHub Issues we also need to pass the {owner}/{repo}
# Thisis needed because GitHub issues are unique in scope of a repository
/implement 54 buildhaus/workbench
# or up to a stage
/implement 54 plan buildhaus/workbench

# Orchestrated flow with optional stop-step bound
/implement PAP-1234 research

# Revert an issue to an earlier state (or to the original state without a state)
/revert PAP-1234 researched
/revert 54 reviewed buildhaus/workbench
/revert 54
```

`/implement` accepts an optional stop-step: an enabled step name from the workflow, or `review`.
Input is case-insensitive, normalized to lowercase, and its stop point must be later than the issue's current status progression.

### Configuring the workflow

The step sequence, the agent that runs each step, and the status each step sets ship with the default flow in the [`workflow` section of `.workbench/settings.yml`](.workbench/settings.yml) (`ticket → research → plan → execute → review → commit`). Edit the values in place. Deleting the `workflow` section falls back to the built-in Default Flow in the [implement skill](.workbench/workflow/skills/implement/SKILL.md); deleting only part of the section is not merged with the default and fails flow validation.

```yaml
workflow:
  max_review_rounds: 2
  log_review_documents: true
  judge: none
  steps:
    - name: ticket
      agent: ticketer
      enabled: true
      manual_review: false
      status: open
    - name: research
      agent: researcher
      enabled: true            # set false to skip research: an `open` issue goes straight to plan
      manual_review: false
      status: researched
    - name: plan
      agent: planner            # custom agent: .workbench/workflow/agents/my-planner.body.md
      enabled: true
      manual_review: false
      status: planned
    - name: execute
      agent: executer
      enabled: true
      manual_review: false
      status: implemented
      review:
        agent: reviewer
        rubric: code
        status: reviewed
    - name: commit
      agent: committer
      enabled: true
      manual_review: false
```

- `name` and `agent` are required. `agent` names a body file in `.workbench/workflow/agents/`.
- `enabled` defaults to `true`. Disabled steps are skipped, but their statuses stay valid.
- `manual_review` defaults to `false`; when `true`, `/implement` pauses after the step (and its review gate, if any) to let you approve or give feedback. Allowed on any step, including `commit`; direct stage commands ignore it; no effect on disabled steps.
- `status` is set when the step succeeds; `review.status` is set when its review gate succeeds. Every enabled step except the last needs one of them.
- Statuses must be unique and must not be `needs-revision` or `decomposed`.

#### Review feedback loops

A step with `review` gets a review gate. The review agent checks the step's output against the step's `rubric` and returns a verdict: `pass`, `revise` (with findings) or `escalate`. On `revise`, `/implement` sets `status:needs-revision`, sends the findings back to the agent that produced the output, and reviews again. After `max_review_rounds` revisions, or on `escalate`, it stops and asks you, leaving `status:needs-revision` in place. Rerunning `/implement` resumes from the latest `Review:` document.

The shipped workflow already sets `max_review_rounds: 2` and `log_review_documents: true` and gives `execute` a review gate. To review the earlier steps too, add gates to them in place:

```yaml
workflow:
  max_review_rounds: 2          # already set; revisions allowed per /implement run
  log_review_documents: true    # already set; saves each round as a `Review:` PM document
  steps:
    - name: ticket
      agent: ticketer
      enabled: true
      manual_review: false
      status: open
      review: { rubric: ticket }
    - name: research
      agent: researcher
      enabled: true
      manual_review: false
      status: researched
      review: { rubric: research }   # light check: exists, answers the ticket, file references resolve
    - name: plan
      agent: planner
      enabled: true
      manual_review: false
      status: planned
      review: { rubric: plan }
    - name: execute
      agent: executer
      enabled: true
      manual_review: false
      status: implemented
      review: { agent: reviewer, rubric: code, status: reviewed }
    - name: commit
      agent: committer
      enabled: true
      manual_review: false
```

When a review has no `status`, the step's own `status` is set only after the review passes. By default only code is reviewed.

#### Manual review gates

Set `manual_review: true` on a step to pause `/implement` for your approval. It defaults to `false`, so every step runs automatically unless you opt in. It is allowed on any step, including steps without a review gate and the final `commit` step, and has no effect on disabled steps. Direct stage commands (`/ticket`, `/plan`, etc.) ignore `manual_review`. A manual gate never replaces an agent review gate; the order is step agent → agent review gate (when declared) → manual prompt: the gate runs after the agent succeeds, or after the review gate passes when the step declares one.

```yaml
workflow:
  steps:
    - name: ticket
      agent: ticketer
      enabled: true
      status: open
    - name: plan
      agent: planner
      enabled: true
      manual_review: true    # pause after planning for your approval
      status: planned
    # ...
```

The prompt is a synchronous, blocking interaction inside the `/implement` run: the run stays alive and waits while you either approve the step's final output or give feedback. On approval, `/implement` sets the step's deferred completion status (`review.status` when present, otherwise `status`) and continues with the next enabled step; a step without a status such as `commit` continues or completes the flow without changing status. On feedback, `/implement` sets `status:needs-revision` (when the step has a status), sends your feedback to the agent that produced the step's output, re-runs the step's agent review gate when it declares one, and prompts you again. The manual feedback loop has no cap and repeats until you explicitly approve; `max_review_rounds` still caps agent review rounds only.

When `log_review_documents: true`, each manual round (feedback and approval) is saved as a `Review:` PM document titled `Review: <id> - <step> (manual round N)` with a `Manual Review: yes` header, an `approval` or `feedback` verdict, and your findings, so it is distinguishable from agent review documents. Rerunning `/implement` after `status:needs-revision` re-prompts you for a manually gated step instead of resending old findings to the producing agent. A statusless step such as `commit` can be gated too: no status changes, and feedback goes to the committer.

#### Rubrics

Reviews apply a rubric from [`.workbench/workflow/rubrics/`](.workbench/workflow/rubrics/): `ticket`, `research`, `plan` and `code`. Each rubric names its review `target`, lists the reviewer's `checklist`, and can define optional Jev questions with weights and thresholds. Rubrics are workbench-owned and arrive with `workbench sync`; per-project overrides are not supported yet.

#### Jev quality gate (optional)

Review verdicts can optionally be gated by [Jev](https://docs.typesafe.ai/introduction), TypeSafe's "System One" model. The shipped workflow already sets `judge: none`, which keeps it off and needs nothing extra. To switch it on:

```yaml
workflow:
  judge: jev   # none (shipped default) | jev
  steps: ...
```

```bash
workbench auth login typesafe   # store the key for this machine
# or export TYPESAFE_API_KEY=...   # never put the key in settings.yml
```

`TYPESAFE_API_KEY`, when non-empty, overrides the stored credential; an empty or whitespace-only value falls back to the stored credential. The key is never stored in `settings.yml`.

With `judge: jev`, each review gate whose rubric has a `jev` block runs:

```bash
workbench judge --rubric <name> --state <file> [--state <file>...] [--json]
```

Run it from the repository root: rubrics are read from `.workbench/workflow/rubrics/` relative to the current directory. The state files are the review report (for code, the report rather than the raw diff) plus, for document rubrics, the reviewed document. The command exits `0` for pass, `10` for revise, `20` for escalate, `1` for an error and `2` for a usage error, and the orchestrator uses that verdict.

Scoring: each answer is normalised to 0..1 (a `score` answer divided by its highest level, a `noul` answer as its probability), then combined as a weighted mean using the rubric's question weights. The result is `pass` at or above `thresholds.pass`, `revise` at or above `thresholds.revise`, and `escalate` below. Confidence is the weighted mean of each answer's confidence (`|2p - 1|` for `noul`).

The commands are defined in [`.claude/commands/`](.claude/commands/) and [`.opencode/command/`](.opencode/command/), with shared agent bodies and skills in [`.workbench/workflow/`](.workbench/workflow/), and can be customised for your own workflow.

## Project Management

The workbench supports multiple project management backends. The active backend is configured in [`.workbench/settings.yml`](.workbench/settings.yml) via the `project_management` field:

```yaml
project_management: github-issues
```

Supported PM tools are:
- Linear (`linear`)
- GitHub Issues (`github-issues`)

The backend is chosen during workbench initialisation — interactively in the setup wizard, or non-interactively with `--pm <github-issues|linear>` — and persisted to `.workbench/settings.yml`. Editing the file by hand remains valid.

Authentication and setup instructions vary by backend — refer to the relevant PM tool's documentation for authentication steps.

## Syncing Your Workbench

The workbench is periodically updated with improvements to slash commands, skills, schemas, and documentation. To fetch the latest managed files from the source repository, run `workbench sync` from your workbench root:

```bash
workbench sync
```

Sync clones the source, applies the configured file paths (`.opencode/`, `.claude/`, `CLAUDE.md`, `AGENTS.md`, `.workbench/schemas/`, `.workbench/workflow/`, `README.md`), and auto-commits changes with a chore message. An interactive confirmation prompt lets you review and abort before any files are overwritten.

Sync requires an initialized workbench (created via `workbench init`) and a clean working tree. Run periodically to stay updated.

See [packages/workbench-cli/README.md](packages/workbench-cli/README.md) for full flag documentation and troubleshooting.


## Development Setup

To set up the workbench CLI for local development:

```bash
cd packages/workbench-cli
bun install
bun tsc --noEmit
```

This installs dependencies and runs the TypeScript type checker. See [CONTRIBUTING.md](CONTRIBUTING.md) for the full development workflow, build commands, and PR submission guide.

## Acknowledgements

workbench is inspired by [Cluster444/agentic](https://github.com/Cluster444/agentic), which pioneered the idea of a structured agentic development workflow using slash commands.

## Contributing

Contributions are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) for setup instructions, the development workflow, and how to submit a PR.

Please read our [Code of Conduct](CODE_OF_CONDUCT.md) before participating.

## License

MIT — see [LICENSE](LICENSE).
