---
title: What is Workbench
---

Workbench is a mono-repo template and a structured environment for running software work through an Agentic Software Development Life Cycle (SDLC) with AI coding agents. Slash commands guide every issue through a consistent pipeline, each powered by a dedicated sub-agent. This page explains the problems Workbench solves, how the pieces fit together and what a workbench contains, so you can decide whether it suits your team. If you are ready to try it, start with [Installation](/workbench/start-here/installation/) and [Your first issue](/workbench/start-here/first-issue/).

## The problems Workbench solves

### Configuration pollution

In multi-repo team environments, development configuration — editor settings, linter rules, CI pipelines, git hooks and agent configuration — drifts out of sync across team members. Each engineer maintains their own ad-hoc setup, which leads to inconsistent tooling and onboarding friction.

Workbench centralises this in a single mono-repo template. Engineers clone it and get a complete, consistent environment with standard tooling and pre-configured `.opencode/` commands and skills and `.workbench/` settings.

### Context loss

AI coding agents lose context between sessions. Without a structured workspace, each new session starts by re-explaining the project structure, conventions and active work, which wastes time and produces inconsistent results.

Workbench gives agents a persistent home: projects and resources are wired in as git submodules, issues and their workflow documents carry the state of active work, and the configuration in `.workbench/` and `.opencode/` is read by agents automatically.

### An unstandardised Agentic SDLC

Without a shared workflow, each team member interacts with AI coding agents differently — different prompts, different quality gates, different review processes. The result is uneven quality and unpredictable delivery.

Workbench provides a structured Agentic SDLC: a pipeline of slash commands such as `/ticket`, `/research`, `/plan`, `/execute`, `/review` and `/commit` that guide every issue through consistent stages. Each command is powered by a dedicated sub-agent with a specific responsibility. You run the commands; the agents carry out the structured work.

## How the pieces fit together

### Template

Workbench is a mono-repo template that `workbench init` clones from a source repository (`buildhaus/workbench` by default). It wires project repositories in as git submodules under `projects/` and resource repositories under `resources/`, and carries the standard configuration: `.opencode/`, `.claude/`, `AGENTS.md`, `CLAUDE.md`, `.workbench/` and `README.md`.

See [Installation](/workbench/start-here/installation/) and the [`settings.yml`](/workbench/reference/settings-yml/) reference for configuration detail.

### CLI

The `workbench` CLI creates and sets up a workbench (`init` and `setup`), syncs managed files from the source workbench (`sync`), stores credentials for external services (`auth`) and scores state files against a rubric (`judge`). The CLI is installed separately from the workbench it creates.

See [Installation](/workbench/start-here/installation/) and [CLI commands](/workbench/reference/cli-commands/) for details and flags, plus [Syncing updates](/workbench/using-it/syncing-updates/) and the [Jev quality gate](/workbench/configuring-it/jev-quality-gate/) when you need them.

### Agents and slash commands

Slash commands such as `/ticket`, `/research`, `/plan`, `/execute`, `/document`, `/review`, `/commit`, `/implement` and `/revert` are powered by dedicated sub-agents, and the same workflow is available in OpenCode and Claude Code. `/implement` orchestrates the remaining steps automatically from an issue's current status, while `/revert` rolls an issue back to an earlier state.

See [The workflow](/workbench/using-it/workflow/), [Slash commands](/workbench/using-it/slash-commands/) and [Agents](/workbench/using-it/agents/).

### Project management tool

Issues live in the configured backend, selected by `project_management` in `.workbench/settings.yml`: `github-issues` (the default) or `linear`. The issue drives the workflow: agents record their documents — ticket, research, plan, execution notes and review — on the issue, and its status label tracks progress through the flow (`status:open → status:researched → status:planned → status:implemented → status:reviewed`). The orchestrator advances the status as steps complete; running a single step command on its own does not change it.

See [GitHub Issues](/workbench/configuring-it/github-issues/), [Linear](/workbench/configuring-it/linear/) and [`settings.yml`](/workbench/reference/settings-yml/).

## What a workbench contains

A workbench created by `workbench init` contains:

| Path | Purpose |
|---|---|
| `.opencode/` | OpenCode slash commands, agent definitions, skills and MCP configuration |
| `.claude/` | Claude Code slash commands and MCP configuration; runs the same workflow as OpenCode |
| `.workbench/` | Configuration and workflow: `settings.yml` (project management and workflow steps), `config.yaml` (source and project repositories), `schemas/` and `workflow/` (agents, skills and rubrics) |
| `projects/` | Code repositories wired in as git submodules |
| `resources/` | Resource and documentation repositories wired in as git submodules |
| `scripts/` | Placeholder for helper scripts |
| `thoughts/` | Local ticket, research and plan notes written by agents (not checked in) |
| `AGENTS.md` | Canonical, harness-neutral agent instructions |
| `CLAUDE.md` | Claude Code entry point that imports `AGENTS.md` and maps sub-agents |
| `README.md` | Workbench overview and usage |

`workbench init` removes repository-only material from the clone — `packages/`, `docs/`, `.github/`, `LICENSE`, `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md` and `SECURITY.md` — and removes the documentation step and its documentation-only `execute` condition from `.workbench/settings.yml`. A new workbench therefore starts with the default five-step flow: `ticket → research → plan → execute` (with its code review gate) `→ commit`.

Workflow steps, agents and rubrics are configurable in `.workbench/settings.yml`. For example, the Workbench repository itself adds an optional `document` step with its own documentation review gate. See [Workflow steps](/workbench/configuring-it/workflow-steps/), [Review gates and rubrics](/workbench/configuring-it/review-gates-and-rubrics/) and [`settings.yml`](/workbench/reference/settings-yml/).

## Where to go next

- [Installation](/workbench/start-here/installation/) — install the CLI and create your first workbench
- [Your first issue](/workbench/start-here/first-issue/) — walk through an issue from start to finish
- [The workflow](/workbench/using-it/workflow/) — understand the steps and statuses
- [CLI commands](/workbench/reference/cli-commands/) — reference for the `workbench` CLI
