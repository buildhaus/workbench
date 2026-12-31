# workbench CLI

[![CI](https://github.com/buildhaus/workbench/actions/workflows/ci-workbench-cli.yml/badge.svg)](https://github.com/buildhaus/workbench/actions/workflows/ci-workbench-cli.yml)
[![npm](https://img.shields.io/npm/v/@buildhaus/workbench)](https://www.npmjs.com/package/@buildhaus/workbench)
[![JSR](https://jsr.io/badges/@buildhaus/workbench)](https://jsr.io/@buildhaus/workbench)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](https://github.com/buildhaus/workbench/blob/main/LICENSE)

The `workbench` CLI creates and maintains a [Workbench](https://workbench.buildhaus.ai/start-here/what-is-workbench/): a mono-repo template that gives teams a consistent environment and structured slash-command workflows for working with AI coding agents.

**[Read the documentation →](https://workbench.buildhaus.ai/)**

## Quick start

You need [Bun](https://bun.sh) 1.4.0 or later, Git, and the [gh CLI](https://cli.github.com) installed and authenticated (`gh auth login`).

Install the CLI:

```bash
npm install -g @buildhaus/workbench
```

Create a workbench interactively:

```bash
workbench init
```

Or without prompts:

```bash
workbench init --no-tui --name my-project --org myorg --code-repository https://github.com/myorg/api
```

[Installation](https://workbench.buildhaus.ai/start-here/installation/) covers installing from JSR or source, the setup wizard and existing workbenches.

## Commands

| Command | What it does |
|---|---|
| `workbench init` | Creates a new workbench |
| `workbench setup` | Sets up an existing workbench repository |
| `workbench sync` | Updates managed files from the official Workbench release |
| `workbench auth` | Stores or removes credentials for external services |
| `workbench auth status` | Shows which services are authenticated and where the credential comes from |
| `workbench judge` | Scores files against a rubric with TypeSafe Jev |

`workbench auth status` lists every service Workbench supports and its credential source. A trimmed, non-empty `TYPESAFE_API_KEY` overrides the stored credential, and API keys are never printed.

Run any command with `--help` to see its options. [CLI commands](https://workbench.buildhaus.ai/reference/cli-commands/) lists every flag, exit code and error message.

If something goes wrong, see [Troubleshooting](https://workbench.buildhaus.ai/reference/troubleshooting/).

## Contributing

See [CONTRIBUTING.md](https://github.com/buildhaus/workbench/blob/main/CONTRIBUTING.md) for local development and [releases](https://github.com/buildhaus/workbench/blob/main/CONTRIBUTING.md#releases).

## License

MIT — see [LICENSE](https://github.com/buildhaus/workbench/blob/main/LICENSE).
