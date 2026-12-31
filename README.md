# workbench

[![CI](https://github.com/buildhaus/workbench/actions/workflows/ci-workbench-cli.yml/badge.svg)](https://github.com/buildhaus/workbench/actions/workflows/ci-workbench-cli.yml)
[![npm](https://img.shields.io/npm/v/@buildhaus/workbench)](https://www.npmjs.com/package/@buildhaus/workbench)
[![JSR](https://jsr.io/badges/@buildhaus/workbench)](https://jsr.io/@buildhaus/workbench)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](https://github.com/buildhaus/workbench/blob/main/LICENSE)

**[Read the documentation →](https://workbench.buildhaus.ai/)**

## What is Workbench?

Workbench is a mono-repo template and a structured environment for running software work with AI coding agents. It addresses three problems:

- **Configuration pollution** — editor, linter, CI and agent configuration lives in one template, so it doesn't drift between team members.
- **Context loss** — agents have a persistent home, with your repositories wired in as git submodules and progress recorded on each issue.
- **An unstandardised Agentic SDLC** — every issue follows the same steps, each run by a dedicated agent.

The default flow is:

```text
/ticket → /research → /plan → /prepare → /execute → /review → /commit → /submit
```

Learn more in [What is Workbench](https://workbench.buildhaus.ai/start-here/what-is-workbench/).

## Quick start

Workbench runs on Windows, macOS and Linux. You need:

- [Bun](https://bun.sh) 1.4.0 or later
- Git
- [gh CLI](https://cli.github.com), installed and authenticated (`gh auth login`)
- [OpenCode](https://opencode.ai/) 2.x (verified on 2.1.2) or [Claude Code](https://claude.ai/code)

### 1. Install the CLI

```bash
npm install -g @buildhaus/workbench
```

### 2. Create your workbench

Run this in the folder where the workbench folder should be created:

```bash
workbench init
```

An interactive flow clones the template, connects your repositories and sets your project management tool: GitHub Issues, Linear, ClickUp or Jira. [Installation](https://workbench.buildhaus.ai/start-here/installation/) covers the other ways to install and set up.

### 3. Work on an issue

Connect [GitHub Issues](https://workbench.buildhaus.ai/configuring-it/github-issues/), [Linear](https://workbench.buildhaus.ai/configuring-it/linear/), [ClickUp](https://workbench.buildhaus.ai/configuring-it/clickup/) or [Jira](https://workbench.buildhaus.ai/configuring-it/jira/), open the workbench in OpenCode or Claude Code, and run `/implement` with an issue ID:

```text
/implement 54
```

`/implement` picks up from the issue's current status and runs the remaining steps. You can also run each step yourself. [Your first issue](https://workbench.buildhaus.ai/start-here/first-issue/) walks through a complete example.

## Documentation

| To | Read |
|---|---|
| Understand the steps, statuses and resuming | [The workflow](https://workbench.buildhaus.ai/using-it/workflow/) |
| Look up a slash command | [Slash commands](https://workbench.buildhaus.ai/using-it/slash-commands/) |
| Change the steps, agents or manual reviews | [Workflow steps](https://workbench.buildhaus.ai/configuring-it/workflow-steps/) |
| Add review gates | [Review gates and rubrics](https://workbench.buildhaus.ai/configuring-it/review-gates-and-rubrics/) |
| Update your workbench with `workbench sync` | [Syncing updates](https://workbench.buildhaus.ai/using-it/syncing-updates/) |
| Upgrade from an earlier version | [UPGRADING.md](https://github.com/buildhaus/workbench/blob/main/UPGRADING.md) |
| Look up a CLI command or a setting | [CLI commands](https://workbench.buildhaus.ai/reference/cli-commands/) and [`settings.yml`](https://workbench.buildhaus.ai/reference/settings-yml/) |
| Fix a problem | [Troubleshooting](https://workbench.buildhaus.ai/reference/troubleshooting/) |

## Contributing

Contributions are welcome. See [CONTRIBUTING.md](https://github.com/buildhaus/workbench/blob/main/CONTRIBUTING.md) for local setup, the development workflow and how to submit a PR.

Please read our [Code of Conduct](https://github.com/buildhaus/workbench/blob/main/CODE_OF_CONDUCT.md) before participating.

## Acknowledgements

workbench is inspired by [Cluster444/agentic](https://github.com/Cluster444/agentic), which pioneered the idea of a structured agentic development workflow using slash commands.

## License

MIT — see [LICENSE](https://github.com/buildhaus/workbench/blob/main/LICENSE).
