---
title: Installation
---

This page takes you from nothing to a working workbench: install the `workbench` CLI, create a new workbench or set up an existing one, and confirm what setup produces. For background on what a workbench is, see [What is Workbench](/workbench/start-here/what-is-workbench/).

## Prerequisites

Install these before you start:

- **[Bun](https://bun.sh) 1.4.0 or later** — the CLI is a Bun-targeted package and runs under Bun.
- **Git** — used to clone the template and to work with submodules for your repositories.
- **GitHub CLI (`gh`) installed and authenticated** — run `gh auth login`. Workbench uses `gh` for organisation and repository discovery, remote repository creation and workbench setup.

When you are ready to work on issues, see [Your first issue](/workbench/start-here/first-issue/).

## Install the CLI

### With npm (recommended)

Install the package globally so the `workbench` command is on your `PATH`:

```bash
npm install -g @buildhaus/workbench
```

### With JSR

The package is also published to JSR. If you manage dependencies with JSR, add it using the invocation on the [JSR package page](https://jsr.io/@buildhaus/workbench), for example `bunx jsr add @buildhaus/workbench`. For a global `workbench` command, use the npm install above.

### From a cloned repository

If you have cloned this repository and prefer not to install from npm, link the CLI from source:

```bash
cd packages/workbench-cli
bun install
bun link
```

After linking, the `workbench` command is available globally.

### Confirm the install

Check that the CLI runs and reports its version:

```bash
workbench --version
```

For the complete command reference, see [CLI commands](/workbench/reference/cli-commands/).

## Create a workbench

You can create a workbench with the interactive flow or non-interactively with flags.

### Interactively (`workbench init`)

Running `workbench init` starts an interactive flow:

1. **Source repository** — the workbench template to clone. The default is `buildhaus/workbench`.
2. **Local folder name** — the folder to create for the workbench. The default is `workbench`.
3. **Clone** — the template is cloned into the folder and initialised as its own git repository.
4. **Optional private remote** — choose whether to create a private GitHub repository and set it as `origin`, then select the personal account or an organisation and confirm the repository name.
5. **Optional setup wizard** — choose whether to configure the workbench now.

When the setup wizard runs, it prompts in order:

1. **GitHub organisation** — your personal account or an organisation.
2. **Code repositories** — repositories to add as git submodules under `projects/`.
3. **Resource repositories** — repositories to add as git submodules under `resources/`.
4. **Branches** — the branch to check out for each selected repository.
5. **Project management backend** — `github-issues` or `linear`.

If you skip setup during `init`, you can run it later with `workbench setup`. The CLI reminds you with the guidance message `To set up your workbench, run: workbench setup`.

Creating a private remote needs an authenticated `gh` CLI and permission to create repositories in the selected organisation. See [GitHub Issues](/workbench/configuring-it/github-issues/) for project management authentication and setup detail.

### With flags (`--no-tui`)

Pass `--no-tui` to run `workbench init` non-interactively using defaults or the values you provide. These are the common flags:

| Flag | Description | Default |
|---|---|---|
| `--name <name>` | Name for the local folder | `workbench` |
| `--source <repo>` | Source repository to clone from | `buildhaus/workbench` |
| `--remote` | Create a private GitHub repository and set it as `origin` | `false` |
| `--org <name>` | GitHub organisation for the remote and setup | authenticated `gh` user when omitted |
| `--code-repository <url>` | Code repository URL (repeatable) | — |
| `--resource-repository <url>` | Resource repository URL (repeatable) | — |
| `--code-branch <name>` | Branch for all code repositories | `main` |
| `--resource-branch <name>` | Branch for all resource repositories | `main` |
| `--pm <github-issues\|linear>` | Project management backend | `github-issues` |
| `--tui`, `--no-tui` | Run interactively; `--no-tui` uses defaults or provided values | `--tui` |

The folder name may contain alphanumeric characters, hyphens, dots and underscores, and the target folder must not already exist.

Examples:

```bash
# Minimal non-interactive init (clone only)
workbench init --no-tui --name my-project

# Init and setup in one command
workbench init --no-tui --name my-project --org myorg --code-repository https://github.com/myorg/api

# Create a private remote, then set up in one command
workbench init --no-tui --name my-project --remote --org myorg --code-repository https://github.com/myorg/api

# Clone from a custom source
workbench init --no-tui --name my-project --source myorg/custom-wb

# Choose Linear
workbench init --no-tui --name my-project --pm linear
```

The outcomes depend on which flags you pass:

- Without `--code-repository` or `--resource-repository`, `init --no-tui` only initialises the workbench and tells you to run `workbench setup` later.
- With one or more repository flags, setup runs in the same command, adding submodules, writing configuration and committing the result.
- `--remote` creates a private repository named `<org>/<name>` and sets it as `origin`.

See [CLI commands](/workbench/reference/cli-commands/) for the full flag reference.

### Interactive terminal requirement

`init` and `setup` run their interactive terminal UI by default and require an interactive terminal. In a non-TTY environment they fail with a message naming `--no-tui`:

```text
workbench init requires an interactive terminal. Pass --no-tui to run non-interactively.
```

`workbench setup` reports the same message with `setup` in place of `init`.

For `setup`, `--org`, `--code-repository` and `--resource-repository` only work with `--no-tui`; without it, `setup` fails with a usage error instead of opening the menu. `--pm` sets the default choice in the interactive menu. For `init`, `--org` and `--pm` seed the interactive remote and wizard choices, while the repository flags apply with `--no-tui`.

## Set up an existing workbench

An existing workbench is a workbench repository already present locally, for example one you cloned manually from the template:

```bash
git clone https://github.com/buildhaus/workbench <name>
cd <name>
workbench setup
```

Run `workbench setup` from the workbench root. It requires `gh` authentication and checks that the root contains `projects/` and `resources/`.

### Interactively

`workbench setup` opens a main menu with `init` (run the setup wizard) and `exit`. Selecting `init` runs the same organisation, code repositories, resource repositories, branches and project management backend wizard as `init`.

If `.workbench/config.yaml` already exists, the menu marks the option `init (already initialized)` and selecting it displays `Already initialized. Remove .workbench/config.yaml to re-init.`. Interactive setup does not reinitialise an existing configuration.

### Non-interactively (`--no-tui`)

Run setup with flags using `--no-tui`. It requires `--org` and at least one `--code-repository` or `--resource-repository`; otherwise it fails with a validation error. It also fails if `.workbench/config.yaml` already exists (`.workbench/ already exists`).

```bash
workbench setup
workbench setup --no-tui --org myorg --code-repository https://github.com/myorg/backend
workbench setup --no-tui --org myorg --code-repository https://github.com/myorg/backend --pm linear
```

For configuration detail, see [Workflow steps](/workbench/configuring-it/workflow-steps/), [`settings.yml`](/workbench/reference/settings-yml/), [GitHub Issues](/workbench/configuring-it/github-issues/) and [Linear](/workbench/configuring-it/linear/). To keep a workbench current, see [Syncing updates](/workbench/using-it/syncing-updates/).

## What you end up with

A successful install and setup leaves you with:

- **`.workbench/config.yaml`** — the selected GitHub organisation, the code and resource repositories with their branches, and the source repository recorded by `workbench init` and preserved by `workbench setup`.
- **`.workbench/settings.yml`** — the chosen project management backend in `project_management`.
- **Git submodules** — code repositories under `projects/` and resource repositories under `resources/`.
- **A configuration commit** — the setup wizard commits the configuration with the message `(chore) configure workbench`.

See [`settings.yml`](/workbench/reference/settings-yml/) and [Workflow steps](/workbench/configuring-it/workflow-steps/) for configuration detail.

## Troubleshooting

If something goes wrong, check the message for these common failures:

- **Target folder exists** — `A folder named "<name>" already exists in the current directory.` Choose a different name or remove the existing folder.
- **Invalid name** — `Invalid name "<name>". Use only alphanumeric characters, hyphens, dots, and underscores.`
- **`gh` not authenticated** — `gh CLI is not authenticated. Run \`gh auth login\` first.`
- **Remote creation failed** — `Remote creation failed`. Check `gh auth login` and your organisation permissions.
- **Configuration already exists** — `.workbench/ already exists` with `setup --no-tui`, or `Already initialized. Remove .workbench/config.yaml to re-init.` interactively. Remove `.workbench/config.yaml` to reinitialise.
- **Not a workbench root** — `Not a valid workbench repo root (missing projects/ or resources/ directory).` Run setup from the workbench root.

See [Troubleshooting](/workbench/reference/troubleshooting/) for the full guidance.

## Next steps

- [Your first issue](/workbench/start-here/first-issue/) — walk through an issue from start to finish
- [The workflow](/workbench/using-it/workflow/) — understand the steps and statuses
- [Workflow steps](/workbench/configuring-it/workflow-steps/) — customise the pipeline
- [`settings.yml`](/workbench/reference/settings-yml/) — configure project management and workflow
- [GitHub Issues](/workbench/configuring-it/github-issues/) — set up the GitHub Issues backend
- [Linear](/workbench/configuring-it/linear/) — set up the Linear backend
- [Syncing updates](/workbench/using-it/syncing-updates/) — keep your workbench current
- [CLI commands](/workbench/reference/cli-commands/) — reference for the `workbench` CLI
