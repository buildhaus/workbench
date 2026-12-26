---
title: CLI commands
---

The `workbench` CLI creates and sets up a workbench (`init` and `setup`), syncs managed files from the source workbench (`sync`), stores credentials for external services (`auth`) and scores state files against a rubric (`judge`). It is installed separately from the workbench it creates — see [Installation](/workbench/start-here/installation/) for installing the CLI and creating a workbench. The CLI is distinct from the harness slash commands such as `/ticket` and `/implement`, which drive the agent workflow (see [Slash commands](/workbench/using-it/slash-commands/) and [Agents](/workbench/using-it/agents/)); for background on how the pieces fit together, see [What is Workbench](/workbench/start-here/what-is-workbench/).

This page is the CLI reference companion to [Installation](/workbench/start-here/installation/) and [Syncing updates](/workbench/using-it/syncing-updates/). It owns the command surface itself: the root command and global options, every command and its flags with defaults and choices, short usage-level behaviour and examples, environment variables, stored credentials, exit codes and CLI-level errors. It links the pages that own adjacent subjects instead of repeating them: [Installation](/workbench/start-here/installation/) (installing, prerequisites and walkthroughs), [Syncing updates](/workbench/using-it/syncing-updates/) (the sync procedure, merge rules and message table), [Jev quality gate](/workbench/configuring-it/jev-quality-gate/) (Jev scoring, thresholds and key usage), [Review gates and rubrics](/workbench/configuring-it/review-gates-and-rubrics/) (rubric structure and validation), [GitHub Issues](/workbench/configuring-it/github-issues/) and [Linear](/workbench/configuring-it/linear/) (the project management backends), [`settings.yml`](/workbench/reference/settings-yml/) (the settings reference and schema) and [Troubleshooting](/workbench/reference/troubleshooting/) (general problems and fixes). There is no CLI command for workflow validation: flow validation happens inside `/implement` — see [Workflow steps](/workbench/configuring-it/workflow-steps/).

## Commands at a glance

| Command | Purpose | Usage |
|---|---|---|
| [`init`](#workbench-init) | `Initialize a new workbench (clone)` | `workbench init [options]` |
| [`setup`](#workbench-setup) | `Set up an existing workbench repository` | `workbench setup [options]` |
| [`sync`](#workbench-sync) | `Sync workbench files from the source repository` | `workbench sync [options]` |
| [`auth login`](#workbench-auth) | `Store credentials for a service` | `workbench auth login [service] [options]` |
| [`auth logout`](#workbench-auth) | `Remove stored credentials for a service` | `workbench auth logout [service] [options]` |
| [`judge`](#workbench-judge) | `Score state files against a rubric with TypeSafe Jev` | `workbench judge [options]` |

The root command, `workbench`, has usage `workbench <command> [options]` and no action of its own: bare `workbench` and `workbench --help` print help and exit `0`. There is no `help` subcommand — `workbench help` fails with `Error: Unknown command "help".` and exits `2`.

## Global options

- **`-h, --help`** — `Show help`. Available on the root, every command and every subcommand. A command with no action (`auth`, or bare `workbench`) prints its help and exits `0`. `--help` wins over `--version`: `workbench --help --version` prints help and exits `0`.
- **`-v, --version`** — `Show version number`. A root option only, not a global flag. It prints the bare installed package version on stdout and exits `0`:

  ```text
  $ workbench --version
  0.4.0
  ```

  The value comes from the installed package version — `0.4.0` is the current value, so your installed version may differ. Subcommands do not accept `--version` (`Error: Unknown flag "--version"`, exit `2`), and `--version` combined with a removed root form fails the same way.
- **`--json`** — `Print machine-readable JSON output`, provided by the CLI framework's JSON extension. The root help describes it as:

  ```text
  --json prints the command's result as JSON on stdout (NDJSON for streaming commands). Explicit action and Context output goes to stderr.
  ```

  Only `judge` produces a JSON result object on stdout (`verdict`, `score`, `confidence` and `answers`; see [workbench judge](#workbench-judge) and [Jev quality gate](/workbench/configuring-it/jev-quality-gate/)). The per-command behaviour is:

  | Command | `--json` behaviour |
  |---|---|
  | `judge` | Single JSON result object on stdout with keys `verdict`, `score`, `confidence` and `answers`. |
  | `init`, `setup`, `auth` | No JSON result; explicit output goes to stderr and stdout is empty. |
  | `sync` | No JSON result; its usual progress and prompt still print on stdout as plain text. |

  With `--json`, framework errors are emitted as JSON objects on stderr; exit codes are unchanged.

**Removed root forms.** `--init`, `--sync`, `--tui` and `--org <value>` are not options on the root command. They fail with `Error: Unknown flag "<flag>"` on stderr, exit `2`, and write nothing. Use the subcommands instead; `sync` is a subcommand, not the former `workbench --sync` root form (see [Syncing updates](/workbench/using-it/syncing-updates/)).

## workbench init

`Initialize a new workbench (clone)` — `workbench init [options]`.

`workbench init` clones the source workbench template into a new folder and prepares it as your workbench repository. [Installation](/workbench/start-here/installation/) covers the interactive walkthrough and what a workbench contains.

**Interactive mode (`--tui`, the default).** It prompts for the source repository and local folder name, clones, offers an optional private GitHub remote, then offers to run the setup wizard. `--org` seeds the remote's organisation choice and `--pm` seeds the wizard's backend. If you skip the wizard it prints `To set up your workbench later, run: workbench setup`. The interactive flow requires an interactive terminal; in a non-TTY environment it fails on stderr with `workbench init requires an interactive terminal. Pass --no-tui to run non-interactively.` and exits `1`.

**Non-interactive mode (`--no-tui`).** It runs with defaults or the values you provide. It validates the folder name (1–100 characters from letters, digits, hyphens, dots and underscores) and that the folder does not already exist: `Invalid name "<name>". Use only alphanumeric characters, hyphens, dots, and underscores.` or `A folder named "<name>" already exists in the current directory.` — both print on stderr, exit `1`, and write nothing. Then it:

- clones a shallow, single-branch copy of `https://github.com/<source>.git` (or `--source` as given when it contains `://`) into `./<name>/`;
- removes `packages`, `.github`, `LICENSE`, `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `SECURITY.md` and `docs`;
- removes the documentation step (and the documentation-only `execute` condition) from `.workbench/settings.yml` when present, printing `Removed the documentation step from .workbench/settings.yml` (see [Workflow steps](/workbench/configuring-it/workflow-steps/));
- records `source.repository` and `source.branch: main` in `.workbench/config.yaml`;
- re-initialises git by removing `.git`, running `git init -b main`, staging everything and committing `Source Import`.

With `--remote`, it creates a private GitHub repository `<org>/<name>` with `gh repo create --private` and adds it as `origin`; when `--org` is omitted it uses the authenticated `gh` user.

Without `--code-repository` or `--resource-repository`, `init` only initialises the workbench. It prints `Workbench initialised in ./<name>/` (or `Workbench initialised and remote configured in ./<name>/` with `--remote`), prints `To add a remote: git remote add origin <url>` when no remote was created, prints `To set up your workbench, run: workbench setup`, and exits `0`.

With one or more repository flags, setup runs in the same command. It writes `.workbench/config.yaml` (organisation, code and resource repositories and branches) and `.workbench/settings.yml` (records `project_management`), adds the repositories as git submodules under `projects/` and `resources/`, checks out the branches, and commits the configuration with `(chore) configure workbench`. See [Workflow steps](/workbench/configuring-it/workflow-steps/) and [`settings.yml`](/workbench/reference/settings-yml/) for the configuration keys, and [GitHub Issues](/workbench/configuring-it/github-issues/) and [Linear](/workbench/configuring-it/linear/) for the backend choice.

### Flags

| Flag | Type | Default | Description |
|---|---|---|---|
| `--name <string>` | string | `"workbench"` | Name for the local folder |
| `--source <string>` | string | `"buildhaus/workbench"` | Source repository to clone from |
| `--remote` | boolean | `false` | Create a private GitHub repo and set as origin |
| `--org <string>` | string | — | GitHub organization name |
| `--code-repository <string>...` | string, repeatable | `[]` | Code repository URL (can be repeated) |
| `--resource-repository <string>...` | string, repeatable | `[]` | Resource repository URL (can be repeated) |
| `--code-branch <string>` | string | `"main"` | Branch for all code repositories |
| `--resource-branch <string>` | string | `"main"` | Branch for all resource repositories |
| `--pm <string>` | string, choices `github-issues`, `linear` | `"github-issues"` | Project management backend |
| `--tui`, `--no-tui` | boolean | `true` | Run interactively (use `--no-tui` for non-interactive mode) |

`--org` has no default: when it is omitted the CLI falls back to the authenticated `gh` user where an organisation is needed (creating an interactive remote in `init`, and repository setup), and `workbench setup --no-tui` requires `--org`.

An invalid `--pm` value fails with `Invalid value for --pm. Expected one of: github-issues, linear` (exit `2`) and writes nothing. `init` records `project_management` only when setup also runs, so `workbench init --no-tui --name my-project --pm linear` on its own does not write settings. See [GitHub Issues](/workbench/configuring-it/github-issues/) and [Linear](/workbench/configuring-it/linear/).

### Examples

```bash
workbench init
workbench init --no-tui --name my-project
workbench init --no-tui --name my-project --source myorg/custom-wb
workbench init --no-tui --name my-project --pm linear
workbench init --no-tui --name my-project --remote --org myorg
workbench init --no-tui --name my-project --remote --org myorg --code-repository https://github.com/myorg/api
```

## workbench setup

`Set up an existing workbench repository` — `workbench setup [options]`.

`workbench setup` configures a workbench repository that already exists locally, for example one you cloned manually from the template. It adds your repositories as git submodules, writes `.workbench/config.yaml` and `.workbench/settings.yml`, and commits the configuration with `(chore) configure workbench`. [Installation](/workbench/start-here/installation/) covers the walkthrough.

**Interactive mode (`--tui`, the default).** It requires an interactive terminal; in a non-TTY environment it fails on stderr with `workbench setup requires an interactive terminal. Pass --no-tui to run non-interactively.` and exits `1`. It runs `gh auth status` and fails with ``gh CLI is not authenticated. Run `gh auth login` first.`` when the GitHub CLI is not authenticated, then checks that the current directory is a workbench root, failing with `Not a valid workbench repo root (missing projects/ or resources/ directory).` when `projects/` or `resources/` is missing. It then opens a main menu with `init` and `exit`; if `.workbench/config.yaml` already exists the option is marked `init (already initialized)` and selecting it shows `Already initialized. Remove .workbench/config.yaml to re-init.`. `--pm` sets the default backend in the wizard. `--org`, `--code-repository` and `--resource-repository` only work with `--no-tui`; without it, `setup` fails with `--org, --code-repository and --resource-repository only work with --no-tui. Add --no-tui, or remove them to use the menu.` and exits `2`.

**Non-interactive mode (`--no-tui`).** It requires `--org` (`organization is required (--org)`, exit `2`) and at least one repository (`at least one repository required (--code-repository or --resource-repository)`, exit `2`). It refuses to run when `.workbench/config.yaml` already exists (`.workbench/ already exists`, exit `1`), runs `gh auth status`, and applies the same setup as `init`: it writes `.workbench/config.yaml` (preserving any existing `source`) and `.workbench/settings.yml` (records `project_management`), adds submodules under `projects/` and `resources/`, checks out the branches, and commits `(chore) configure workbench`.

`setup` always runs the `gh` authentication check, even when `--pm linear` is selected. See [GitHub Issues](/workbench/configuring-it/github-issues/) and [Linear](/workbench/configuring-it/linear/).

### Flags

| Flag | Type | Default | Description |
|---|---|---|---|
| `--org <string>` | string | — | GitHub organization name |
| `--code-repository <string>...` | string, repeatable | `[]` | Code repository URL (can be repeated) |
| `--resource-repository <string>...` | string, repeatable | `[]` | Resource repository URL (can be repeated) |
| `--code-branch <string>` | string | `"main"` | Branch for all code repositories |
| `--resource-branch <string>` | string | `"main"` | Branch for all resource repositories |
| `--pm <string>` | string, choices `github-issues`, `linear` | `"github-issues"` | Project management backend |
| `--tui`, `--no-tui` | boolean | `true` | Run interactively (use `--no-tui` for non-interactive mode) |

`--org` has no default: when it is omitted the CLI falls back to the authenticated `gh` user where an organisation is needed, and `setup --no-tui` requires `--org`.

An invalid `--pm` value fails with `Invalid value for --pm. Expected one of: github-issues, linear` (exit `2`) and writes nothing. `setup --pm` sets the default choice in the interactive wizard. See [GitHub Issues](/workbench/configuring-it/github-issues/) and [Linear](/workbench/configuring-it/linear/).

### Examples

```bash
workbench setup
workbench setup --no-tui --org myorg --code-repository https://github.com/myorg/backend
workbench setup --no-tui --org myorg --code-repository https://github.com/myorg/backend --pm linear
```

## workbench sync

`Sync workbench files from the source repository` — `workbench sync [options]`.

`workbench sync` fetches the source workbench and copies the paths declared in `sync.paths` over your workbench. It has no command-specific flags or arguments — only the global `help` and `json` options — and no dry-run, force or branch flag; the confirmation prompt is the only gate. `sync` is a subcommand, not the former `workbench --sync` root form.

Run it from the workbench root. It requires `.workbench/config.yaml` with `source.repository` and `source.branch`, a clean git working tree, and a source whose `.workbench/settings.yml` declares `sync.paths`. It uses git over HTTPS and does not require `gh` authentication. After you confirm the prompt, it clones the source shallowly at `source.branch`, copies the managed paths, and auto-commits `chore: sync workbench from <repository>@<shortSha>` when files changed. It never pushes, deletes, or modifies `.workbench/settings.yml`, `.workbench/config.yaml`, `docs/` or `thoughts/`. Exit `0` on success or when already up to date; exit `1` on any failure or a declined confirmation (`Sync aborted.`).

See [Syncing updates](/workbench/using-it/syncing-updates/) for the procedure, merge rules and the full message table.

### Examples

```bash
workbench sync
```

## workbench auth

`Store credentials for external services` — `workbench auth <command> [options]`.

`workbench auth` manages credentials for external services. It currently supports one service, TypeSafe for Jev (`typesafe`). There is no GitHub Issues or Linear credential in this store — those backends authenticate through `gh` and the harness MCP connection (see [GitHub Issues](/workbench/configuring-it/github-issues/) and [Linear](/workbench/configuring-it/linear/)). `workbench auth` with no subcommand, or with `--help`, prints help and exits `0`.

`login` (`Store credentials for a service`, usage `workbench auth login [service] [options]`) and `logout` (`Remove stored credentials for a service`, usage `workbench auth logout [service] [options]`) each take an optional positional `service` (`Service name (case-insensitive); omit to pick from a list`) and have no command-specific flags. When `service` is omitted, the command shows a numbered list to pick from, which requires an interactive terminal.

### Services

| Service | Display name | Auth kind | Environment override |
|---|---|---|---|
| `typesafe` | `TypeSafe` | `api-key` | `TYPESAFE_API_KEY` |

Service names are case-insensitive. The environment variable overrides the stored credential; see **Environment variables** below.

### Login

`workbench auth login [service] [options]` stores a credential.

- A named service is resolved before anything else; an unknown service fails with `Unknown service "<name>". Available services: TypeSafe (typesafe)` and exits `2`.
- Login always requires an interactive terminal, even before the picker: `Authentication requires an interactive terminal (stdin is not a TTY).`, exit `1`. For non-interactive runs, supply `TYPESAFE_API_KEY` instead.
- With no service name, a numbered picker (`Select a service to log in to:`) lists the available services.
- The key is entered with masked input (`API key for TypeSafe: `), saved immediately, and is not validated remotely. The help notes: `The secret is entered with masked input and saved immediately; no remote validation is performed.`
- An existing credentials file is validated before prompting; a malformed or over-permissive file reports its error and exits `1`.
- Cancelling with Ctrl+C or EOF prints `Login cancelled. No credentials were saved.` and exits `1`. An empty or whitespace-only key prints `API key cannot be empty.`, writes nothing and exits `1`.
- Success prints `Saved credentials for TypeSafe` for a new credential or `Updated credentials for TypeSafe` when overwriting an existing one, and exits `0`.

### Logout

`workbench auth logout [service] [options]` removes a stored credential.

- A named service is resolved first; an unknown service fails with `Unknown service "<name>". Available services: TypeSafe (typesafe)` and exits `2`.
- `workbench auth logout typesafe` works without an interactive terminal and prints `Credentials removed for TypeSafe` (exit `0`) or `No credentials stored for TypeSafe.` (exit `0`).
- With no service name and no stored credentials, it prints `No stored credentials to remove.` and exits `0` without showing a picker.
- Otherwise a picker (`Select a stored service to log out:`) lists the stored services and requires an interactive terminal: without one it fails with `Authentication requires an interactive terminal (stdin is not a TTY).`, exit `1`. Cancelling prints `Logout cancelled.` and exits `1`.
- Other stored services are left intact.

### Examples

```bash
workbench auth login typesafe
workbench auth logout typesafe
workbench auth login
workbench auth logout
```

## workbench judge

`Score state files against a rubric with TypeSafe Jev` — `workbench judge [options]`.

`workbench judge` scores one or more state files against a rubric's `jev` questions and prints a verdict, score and confidence. It is the same command the `/implement` review gate runs when `workflow.judge` is `jev`. See [Jev quality gate](/workbench/configuring-it/jev-quality-gate/) for what is sent to Jev, how answers become a score and verdict, the thresholds and the gate mapping, and [Review gates and rubrics](/workbench/configuring-it/review-gates-and-rubrics/) for rubric structure and `jev` block validation.

### Flags

| Flag | Required | Type | Description |
|---|---|---|---|
| `--rubric <string>` | yes | string | `Rubric in .workbench/workflow/rubrics/<name>.yml (must define a jev block). The path is relative to the current directory, so run from the repo root.` |
| `--state <string>...` | yes | string, repeatable | `File sent to Jev as state (can be repeated)` |
| `--json` | no | boolean, global | `Print machine-readable JSON output` (global option; see **Global options**) |

The help lists three sections:

- **`ENVIRONMENT`** — `TYPESAFE_API_KEY  Jev API key (overrides stored credentials; never read from settings.yml)`
- **`AUTHENTICATION`** — `When TYPESAFE_API_KEY is empty or unset, workbench judge uses the stored TypeSafe credential.` Store it with `workbench auth login typesafe` and remove it with `workbench auth logout typesafe`.
- **`EXIT CODES`** — `0 pass, 10 revise, 20 escalate, 1 error, 2 usage error`

Exit codes are `0` for pass, `10` for revise, `20` for escalate, `1` for an error (missing key, invalid or unreadable rubric, a rubric without a `jev` block, an unreadable state file, HTTP or transport errors) and `2` for a usage error. Errors and diagnostics go to stderr.

### Output

Plain-text output prints `verdict:`, `score:` and `confidence:` (the score and confidence to three decimal places), then one line per question:

```text
verdict: pass
score: 0.813
confidence: 0.575
quality (score, weight 3): 9 -> 1.000
complete (noul, weight 1): 0.25 -> 0.250
```

Each question line is `<id> (<type>, weight <weight>): <raw value> -> <normalised>`.

With `--json`, a single result object is printed to stdout with keys `verdict`, `score`, `confidence` and `answers`; each `answers` entry has `type`, `value`, `normalised`, `weight` and `confidence`.

### Examples

```bash
workbench judge --rubric plan --state plan.md --json
```

## Environment variables

Workbench reads one environment variable:

| Variable | Read by | Purpose |
|---|---|---|
| `TYPESAFE_API_KEY` | `workbench judge` | Jev API key. When non-empty (trimmed), it overrides the stored `typesafe` credential and the stored credential is not read. An empty or whitespace-only value, or an unset variable, falls back to the stored credential. Never read from `.workbench/settings.yml`. |

There are no `WORKBENCH_*` variables, and no environment variable configures `init`, `setup`, `sync` or `auth`. No project management tokens or keys live in settings; `gh` and the harness MCP connection have their own authentication (see [Installation](/workbench/start-here/installation/), [GitHub Issues](/workbench/configuring-it/github-issues/) and [Linear](/workbench/configuring-it/linear/)). The `/implement` review gate requires `TYPESAFE_API_KEY` in the environment even when a stored credential exists — see [Jev quality gate](/workbench/configuring-it/jev-quality-gate/).

## Stored credentials

`workbench auth login typesafe` stores the key machine-wide in a JSON file:

| Platform | Path | Permissions |
|---|---|---|
| Unix-like | `~/.config/workbench/credentials.json` | Directory `.config/workbench` mode `0700`, file mode `0600` |
| Windows | `%USERPROFILE%\.config\workbench\credentials.json` | User-only ACL applied best-effort with `icacls` |

The directory is created if it is missing. The file stores the key as plain-text JSON protected by file permissions (and the Windows ACL); it is not encrypted. Writes are atomic, and removing the last stored credential deletes the file while keeping the directory.

The file shape is:

```text
{
  "version": 1,
  "services": {
    "typesafe": { "apiKey": "..." }
  }
}
```

`typesafe` is the only service. The store holds no GitHub or Linear credentials (see [GitHub Issues](/workbench/configuring-it/github-issues/) and [Linear](/workbench/configuring-it/linear/)); see [Jev quality gate](/workbench/configuring-it/jev-quality-gate/) for using the key with Jev.

`TYPESAFE_API_KEY` takes precedence: when it is non-empty, `workbench judge` uses it and does not read the stored credential; when it is empty, whitespace-only or unset, the stored credential is used.

A credentials file that fails validation reports one of these messages on stderr with exit `1`:

| Message | Meaning |
|---|---|
| `Credentials file <path> has overly permissive permissions. Restrict it with: chmod 600 <path>` | The file is readable by group or others |
| `Credentials file <path> is not valid JSON. Fix or remove it.` | The file is not valid JSON |
| `Credentials file <path> has an unexpected format. Expected {"version": 1, "services": { "<name>": { "apiKey": "..." } }}.` | The JSON does not match the expected shape |
| `Credentials file <path> has an unsupported version. Expected version 1.` | The `version` field is not `1` |
| `Cannot read credentials file <path>: <error>` | The file could not be read |
| `Cannot create credentials directory <path>: <error>` | The credentials directory could not be created |
| `Cannot write credentials file <path>: <error>` | The file could not be written |
| `Cannot delete credentials file <path>: <error>` | The file could not be deleted |

Restrict permissions with `chmod 600 <path>`, or fix or remove the file, when these occur. Store keys through `workbench auth login typesafe` rather than editing the file by hand.

## Exit codes

| Code | Meaning | When |
|---|---|---|
| `0` | Success | help (`--help`, bare `workbench`, `auth` with no subcommand), `--version`/`-v`, successful `init`/`setup`/`sync`/`auth`, `auth logout` no-op, `sync` already up to date, `judge` pass |
| `1` | Runtime error or abort | non-interactive terminal guard for `init`/`setup`, `init` validation/clone/reinit/remote failures, `setup` existing-config refusal and `gh` auth/repo-root failures, `auth` cancellation, empty key, non-TTY prompting and credential-store errors, `sync` failure or declined prompt (`Sync aborted.`), `judge` error |
| `2` | Usage or validation error | unknown command, unknown flag (including removed root forms and subcommand `--version`), missing flag value, missing required flag, unexpected positional, invalid `--pm` choice, `setup --no-tui` required flags and flags-without-`--no-tui`, unknown auth service, `judge` usage error |
| `10` | Judge revise | `judge` when the score falls below the revise threshold |
| `20` | Judge escalate | `judge` when the score falls below the escalate threshold |

Judge verdict codes, as printed in `workbench judge --help`:

| Code | Verdict |
|---|---|
| `0` | pass |
| `10` | revise |
| `20` | escalate |
| `1` | error |
| `2` | usage error |

See [Jev quality gate](/workbench/configuring-it/jev-quality-gate/) for how the gate maps judge exit codes.

Normal output goes to stdout; errors and diagnostics go to stderr. With `--json`, explicit action and context output goes to stderr (result output stays on stdout only for `judge`, and `sync` progress stays on stdout as plain text). Framework errors print `Error: <message>` on stderr; messages printed directly — `init` validation, `.workbench/ already exists`, `auth` cancellation and empty-key messages, and `sync` errors, which already include `Error: ` — appear without the framework prefix. With `--json`, framework errors are emitted as JSON objects on stderr.

## CLI error reference

| Message or situation | Meaning | What to do |
|---|---|---|
| `Unknown command "<name>".` (`Error:` prefixed on stderr, exit `2`) | Mistyped command, or `workbench help` (there is no `help` subcommand) | Use one of `init`, `setup`, `sync`, `auth` or `judge`, or add `--help`. |
| `Unknown flag "<flag>"` (`Error:` prefixed, exit `2`) | Mistyped flag, a removed root form (`--init`, `--sync`, `--tui`, `--org`), or `--version` on a subcommand | Use the subcommand; for the former `workbench --sync` see [Syncing updates](/workbench/using-it/syncing-updates/). |
| Missing required flag `Missing required flag "--rubric"` / `"--state"`; missing flag value `Missing value for flag "--name"`; unexpected positional `Unexpected positional argument: "foo"` (`Error:` prefixed, exit `2`) | Required flag omitted, flag given without a value, or an extra argument | Check the command's usage line and add or remove the argument. |
| `Invalid value for --pm. Expected one of: github-issues, linear` (`Error:` prefixed, exit `2`, writes nothing) | `--pm` given an unsupported backend | Pass `github-issues` or `linear`; see [GitHub Issues](/workbench/configuring-it/github-issues/) and [Linear](/workbench/configuring-it/linear/). |
| `Invalid name "<name>". Use only alphanumeric characters, hyphens, dots, and underscores.` (`init`, stderr, exit `1`) | The folder name is invalid (1–100 characters from letters, digits, hyphens, dots and underscores) | Choose a valid folder name. |
| `A folder named "<name>" already exists in the current directory.` (`init`, stderr, exit `1`) | The target folder already exists | Choose another name or remove the folder. |
| `workbench init requires an interactive terminal. Pass --no-tui to run non-interactively.` and `workbench setup requires an interactive terminal. Pass --no-tui to run non-interactively.` (`Error:` prefixed, exit `1`) | `init` or `setup` run without a terminal in interactive mode | Pass `--no-tui`, or run in an interactive terminal; see [Installation](/workbench/start-here/installation/). |
| `--org, --code-repository and --resource-repository only work with --no-tui. Add --no-tui, or remove them to use the menu.` (`Error:` prefixed, exit `2`) | `setup` flag misuse | Add `--no-tui` with the required flags, or remove them to use the menu. |
| `organization is required (--org)` and `at least one repository required (--code-repository or --resource-repository)` (`Error:` prefixed, exit `2`) | `setup --no-tui` missing required flags | Add `--org` and at least one `--code-repository` or `--resource-repository`. |
| `.workbench/ already exists` (stderr without the `Error:` prefix, exit `1`) | `setup --no-tui` when `.workbench/config.yaml` exists | Remove `.workbench/config.yaml` to re-initialise, or use the workbench as is. |
| `Already initialized. Remove .workbench/config.yaml to re-init.` (shown in the interactive `setup` menu when a configuration exists) | Selecting init from the menu on an already configured workbench | Remove `.workbench/config.yaml` to re-initialise, or use the workbench as is. |
| `Not a valid workbench repo root (missing projects/ or resources/ directory).` (`Error:` prefixed, exit `1`) | Interactive `setup` run outside a workbench root | Run `setup` from the workbench root. |
| ``gh CLI is not authenticated. Run `gh auth login` first.`` (`Error:` prefixed, exit `1`) | `setup` needs an authenticated GitHub CLI (`init` calls `gh` only for organisation and remote operations) | Run `gh auth login`; see [GitHub Issues](/workbench/configuring-it/github-issues/) and [Linear](/workbench/configuring-it/linear/). |
| `gh repo create` failure (`Error:` prefixed, exit `1`) | Creating the private remote repository failed | Check `gh auth login` and organisation permissions. A failed `gh repo create <org>/<name> --private` prints the underlying `gh` error (for example `Command failed: gh repo create <org>/<name> --private`); `Remote creation failed` is printed only when the error text is empty. See [Installation](/workbench/start-here/installation/) and [GitHub Issues](/workbench/configuring-it/github-issues/). |
| `Unknown service "<name>". Available services: TypeSafe (typesafe)` (`Error:` prefixed, exit `2`) | Unknown auth service | Use `typesafe`, or omit the service to pick from the list. |
| `Authentication requires an interactive terminal (stdin is not a TTY).` (`Error:` prefixed, exit `1`) | `auth login` (any form) or an interactive `auth logout` run without a terminal | Run in an interactive terminal, or supply `TYPESAFE_API_KEY` for non-interactive runs. |
| `API key cannot be empty.` (stderr, exit `1`) | The key entered at the login prompt was empty or whitespace | Enter a key. |
| `Login cancelled. No credentials were saved.` and `Logout cancelled.` (stderr, exit `1`) | The prompt or picker was cancelled | Re-run the command when ready. |
| Credentials file errors (`Credentials file <path> ...`, `Cannot read credentials file <path>: ...` and related messages) (`Error:` prefixed, exit `1`) | The credentials file has permissions or contents problems | Restrict permissions with `chmod 600 <path>`, or fix or remove the file; see **Stored credentials** above. |

Other problems belong to the page that owns the subject: sync messages are covered in [Syncing updates](/workbench/using-it/syncing-updates/), judge and Jev errors (including `Rubric "<name>" has no jev block` and `TYPESAFE_API_KEY is not set and no stored credential was found. ...`) in [Jev quality gate](/workbench/configuring-it/jev-quality-gate/) and [Review gates and rubrics](/workbench/configuring-it/review-gates-and-rubrics/), `gh` and project management problems in [GitHub Issues](/workbench/configuring-it/github-issues/) and [Linear](/workbench/configuring-it/linear/), and general problems in [Troubleshooting](/workbench/reference/troubleshooting/).

## Examples

```bash
workbench --help
workbench --version
workbench init
workbench init --no-tui --name my-project
workbench init --no-tui --name my-project --pm linear
workbench init --no-tui --name my-project --remote --org myorg --code-repository https://github.com/myorg/api
workbench setup --no-tui --org myorg --code-repository https://github.com/myorg/backend
workbench setup --no-tui --org myorg --code-repository https://github.com/myorg/backend --pm linear
workbench sync
workbench auth login typesafe
workbench auth logout typesafe
workbench judge --rubric plan --state plan.md --json
```

## Related pages

- [The workflow](/workbench/using-it/workflow/) — how the flow, status model, resume and gates work.
- [Slash commands](/workbench/using-it/slash-commands/) — command arguments, options and examples.
- [Agents](/workbench/using-it/agents/) — the agent behind each step, and reviewer detail.
- [Your first issue](/workbench/start-here/first-issue/) — a worked walkthrough of the default workflow.
- [Reverting an issue](/workbench/using-it/reverting-an-issue/) — rolling an issue back with `/revert`.
- [Syncing updates](/workbench/using-it/syncing-updates/) — keeping a workbench in step with its source.
- [Workflow steps](/workbench/configuring-it/workflow-steps/) — configuring steps, statuses, conditions and manual reviews.
- [Review gates and rubrics](/workbench/configuring-it/review-gates-and-rubrics/) — gate configuration, the review loop, rubric fields and the shipped rubrics.
- [Jev quality gate](/workbench/configuring-it/jev-quality-gate/) — the Jev judge, scoring, thresholds and common problems.
- [GitHub Issues](/workbench/configuring-it/github-issues/) — GitHub Issues setup and status labels.
- [Linear](/workbench/configuring-it/linear/) — Linear setup and status labels.
- [`settings.yml`](/workbench/reference/settings-yml/) — the settings file reference.
- [Troubleshooting](/workbench/reference/troubleshooting/) — common problems and fixes.
- [Installation](/workbench/start-here/installation/) — installing Workbench.
