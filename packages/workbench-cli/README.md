# workbench CLI

[![CI](https://github.com/buildhaus/workbench/actions/workflows/ci-workbench-cli.yml/badge.svg)](https://github.com/buildhaus/workbench/actions/workflows/ci-workbench-cli.yml)
[![npm](https://img.shields.io/npm/v/@buildhaus/workbench)](https://www.npmjs.com/package/@buildhaus/workbench)
[![JSR](https://jsr.io/badges/@buildhaus/workbench)](https://jsr.io/@buildhaus/workbench)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](../../LICENSE)

## What is Workbench?
Workbench is a mono-repo template for agentic engineering — it gives teams a consistent environment with structured slash-command workflows for working with AI coding agents.

[Learn more →](https://github.com/buildhaus/workbench/blob/main/README.md#what-is-workbench)

## Prerequisites

- [Bun](https://bun.sh) installed (1.4.0 or later)
- [gh CLI](https://cli.github.com) installed and authenticated (`gh auth login`)

## Installation

```bash
cd packages/workbench-cli
bun install
bun link
```

After linking, the `workbench` command is available globally.

## Run without installing

```bash
bun run src/index.ts
```

## Quick start

### Interactive (TUI)

```bash
workbench init
```

Launches an interactive flow: enter source repository and name, clone the template repo, optionally create a private remote, then optionally run the setup wizard.

### Non-interactive

```bash
workbench init --no-tui --name my-project
```

### Init + setup in one command

```bash
workbench init --no-tui --name my-project --org myorg --code-repository https://github.com/myorg/api
```

### Existing repo

If you already have a workbench repo cloned:

```bash
workbench setup
```

`init` and `setup` run their TUI by default and require an interactive terminal. When stdin or stdout is not a TTY they fail with a message naming `--no-tui`; pass `--no-tui` for non-interactive use.

## Init flags

| Flag | Description | Default |
|------|-------------|---------|
| `--name <name>` | Name for the local folder | `workbench` |
| `--source <repo>` | Source repository to clone from | `buildhaus/workbench` |
| `--remote` | Create a private GitHub repo and set as origin | `false` |
| `--org <name>` | GitHub organization name | personal account |
| `--code-repository <url>` | Code repository URL (can be repeated) | — |
| `--resource-repository <url>` | Resource repository URL (can be repeated) | — |
| `--code-branch <name>` | Branch for all code repositories | `main` |
| `--resource-branch <name>` | Branch for all resource repositories | `main` |
| `--pm <github-issues\|linear>` | Project management backend written to `.workbench/settings.yml` | `github-issues` |
| `--tui`, `--no-tui` | Run interactively; `--no-tui` uses defaults or provided values | `--tui` |

## Setup flags

`workbench setup` configures an existing workbench repository:

| Flag | Description | Default |
|------|-------------|---------|
| `--org <name>` | GitHub organization name (required with `--no-tui`) | — |
| `--code-repository <url>` | Code repository URL (can be repeated) | — |
| `--resource-repository <url>` | Resource repository URL (can be repeated) | — |
| `--code-branch <name>` | Branch for all code repositories | `main` |
| `--resource-branch <name>` | Branch for all resource repositories | `main` |
| `--pm <github-issues\|linear>` | Project management backend written to `.workbench/settings.yml` | `github-issues` |
| `--tui`, `--no-tui` | Run interactively; `--no-tui` requires `--org` and at least one repository | `--tui` |

`--org`, `--code-repository` and `--resource-repository` only work with `--no-tui`; without it, `workbench setup` fails with a usage error instead of opening the menu. `--pm` sets the default choice in the menu.

## Authentication

Store credentials for external services with `workbench auth`:

```bash
workbench auth login [<service>]    # store a credential
workbench auth logout [<service>]   # remove a stored credential
```

Service names are case-insensitive. Available services: `typesafe` (TypeSafe, API key). Omit `<service>` to choose from a numbered list (`login` lists all services; `logout` lists stored services).

The credential is entered with masked input and saved immediately without remote validation. Credentials are stored machine-wide at `~/.config/workbench/credentials.json` (directory `0700`, file `0600`; on Windows `%USERPROFILE%\.config\workbench\credentials.json` with a user-only ACL). Malformed credential files and looser permissions fail with remediation guidance. Environment variables take precedence over stored credentials: a non-empty `TYPESAFE_API_KEY` overrides the stored `typesafe` credential, while an empty or whitespace-only value falls back to it.

## Sync

Fetches managed workbench files from the source repository and merges them into your local workbench. Sync clones the source, reads the configured `sync.paths`, prompts for confirmation, and auto-commits any changes. This keeps your workbench up to date with upstream improvements without manual file tracking.

`workbench sync` syncs workbench files (`.opencode/`, `.claude/`, `CLAUDE.md`, `AGENTS.md`, `.workbench/schemas/`, `.workbench/workflow/`, `README.md`) from the source repository.

Sync requires an initialized workbench and a clean working tree. Run `workbench sync` from your workbench root.

## Judge

```bash
workbench judge --rubric <name> --state <file> [--state <file>...] [--json]
```

Scores state files against a rubric with TypeSafe Jev. Exit codes: `0` pass, `10` revise, `20` escalate, `1` error, `2` usage error. With `--json` a single result object is printed to stdout; diagnostics and errors go to stderr.

## Version

| Flag | Description | Default |
|------|-------------|---------|
| `--version`, `-v` | Print the package version and exit | — |

## Examples

```bash
# Interactive init
workbench init

# Non-interactive init with custom name
workbench init --no-tui --name my-project

# Clone from a custom source
workbench init --no-tui --name my-project --source myorg/custom-workbench

# Create a private remote repository
workbench init --no-tui --name my-project --remote --org myorg

# Init + remote + setup in one command
workbench init --no-tui --name my-project --remote --org myorg --code-repository https://github.com/myorg/api

# Standalone setup (existing repo)
workbench setup --no-tui --org myorg --code-repository https://github.com/myorg/backend

# Interactive setup (existing repo)
workbench setup

# Sync managed files from the source workbench
workbench sync

# Store a TypeSafe API key
workbench auth login typesafe

# Remove a stored credential
workbench auth logout typesafe
```

## What the setup wizard does

Running init walks through:

1. Enter source repository and name.
2. Select code repositories — added as submodules under `projects/`.
3. Select resource repositories — added as submodules under `resources/`.
4. Configure the target branch per repository.
5. Choose the project management backend (`github-issues` or `linear`).
6. Commit the configuration as `(chore) configure workbench`.

Afterwards, `.workbench/config.yaml` is written with the selected configuration and `.workbench/settings.yml` records the chosen project management backend. That commit contains both files, `.gitmodules` and the added submodules, leaving the working tree clean.

## Error scenarios

| Error | Cause | Resolution |
|-------|-------|------------|
| `A folder named "X" already exists in the current directory` | Local folder conflict | Remove or rename the folder, or choose a different name |
| `Remote creation failed` | `gh repo create` failed | Check `gh auth login` and org permissions |
| `gh CLI is not authenticated` | `gh auth` not set up | Run `gh auth login` |
| `Invalid name "X"` | Bad characters in name | Use only alphanumeric, `-`, `.`, `_` |
| `No .workbench/config.yaml found` | Workbench not initialized | Run `workbench init` first |
| `No source.repository found in config` | Config predates sync feature | Re-initialize workbench |
| `Working tree is not clean` | Uncommitted changes present | Commit or stash changes first |
| `No sync.paths found in source` | Source workbench doesn't support sync | Contact source maintainer |
| `Unknown service "X"` | Service name is not in the registry | Use a listed service name such as `typesafe` |
| `Credentials file ... has overly permissive permissions` | Credential file is accessible to other users | Run `chmod 600 ~/.config/workbench/credentials.json` |

## Development

```bash
# Type-check
bun tsc --noEmit

# Build
bun run build

# Smoke test the built output
./dist/index.js --help
```

Source lives in `src/`. The entry point is `src/index.ts`.

## Releases

Maintainers can release in two ways. Both publish to npm, JSR and [GitHub Releases](https://github.com/buildhaus/workbench/releases), which has the version history:

- **Release script:** run `./scripts/release.sh patch` (or `minor`, or `major`).
- **GitHub:** merge a PR that sets the new version in `package.json` and `jsr.json`, then publish the draft release.

Release notes are grouped by PR label, which is set from the PR title. See [CONTRIBUTING.md](../../CONTRIBUTING.md#releases) for the full steps.

## Contributing

See [CONTRIBUTING.md](../../CONTRIBUTING.md) for the full guide.

## License

MIT — see [LICENSE](../../LICENSE).
