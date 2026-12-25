---
title: Syncing updates
---

`workbench sync` keeps a workbench's managed files in step with the source workbench it was created from. It fetches the source branch, copies the paths the source declares in `sync.paths` over your workbench, and commits the result locally, so your workbench stays current and the update is recorded in your git history.

The source workbench is recorded in `.workbench/config.yaml` when the workbench is created. Run sync from the workbench root; it prompts before changing anything and auto-commits the changes. This page is the sync procedure companion to [Installation](/workbench/start-here/installation/), which covers creating a workbench and the `--source` option, [The workflow](/workbench/using-it/workflow/), which explains the flow and status model the synced workflow files drive, and [Agents](/workbench/using-it/agents/), which covers agent detail and the sync caveat for custom agents. For background, see [What is Workbench](/workbench/start-here/what-is-workbench/); for the CLI reference, see [CLI commands](/workbench/reference/cli-commands/); and for the `sync.paths` schema and defaults, see [`settings.yml`](/workbench/reference/settings-yml/).

## Running a sync

Run the command from the workbench root:

```bash
workbench sync
```

- `sync` is a subcommand of `workbench`, not a root flag. The former `workbench --sync` form is no longer supported and fails with a usage error (`Unknown flag`).
- The command defines no options of its own — only the global `help` and `json` extensions. There is no dry-run, force or branch flag; the interactive confirmation prompt is the only gate. See [CLI commands](/workbench/reference/cli-commands/) for the CLI reference.
- Sync uses git over HTTPS and does not require `gh` authentication. Public sources clone without credentials; private sources need git credentials, for example a credential helper, which `gh auth setup-git` can configure.

### Before you sync

Sync checks these requirements before it changes any managed files:

1. Sync looks for `.workbench/config.yaml` in the current directory, so run it from the workbench root. If it is missing: ``Error: No .workbench/config.yaml found. Run `workbench init` first to initialise a workbench.``
2. The config must be readable and parse as YAML. On a read failure: `Error: Failed to read .workbench/config.yaml: ...`
3. The config must record the source workbench at `source.repository` (and `source.branch`). `source.repository` is `owner/repo`, for example `buildhaus/workbench`. If `source.repository` is missing: `Error: No source.repository found in .workbench/config.yaml. The workbench may have been initialised before this feature was available. Re-initialise to enable syncing.` A config that predates syncing is the common cause; re-initialise the workbench or restore `source.repository` and `source.branch`. See [Installation](/workbench/start-here/installation/).
4. The git working tree must be clean — sync checks `git status --porcelain`, so untracked files count too. If the tree is dirty: `Error: Working tree is not clean. Please commit or stash your changes before syncing.` If git status cannot run: `Error: Failed to check git status. Ensure you are in a git repository.`
5. The fetched source workbench must declare `sync.paths` in its `.workbench/settings.yml`. If not: `Error: No sync.paths found in the source workbench's .workbench/settings.yml. The source workbench may not support syncing yet.`
6. The source must be reachable and clonable at `https://github.com/<source.repository>.git` on `source.branch`. Clone or other failures are reported as `Error: Sync failed: ...`.

Checks 1–4 and the confirmation happen before anything is fetched or overwritten. Errors are printed to stderr with the `Error: ` prefix and the command exits non-zero.

### Confirming and what sync does

When the checks pass, sync prints an overwrite warning, shows the configured source and asks for confirmation:

```text
⚠️  WARNING: This will overwrite local managed files with the latest
   version from the source workbench. Any customisations to managed
   paths will be lost.

Source: buildhaus/workbench (main)

Do you want to continue? [y/N] 
```

The source line shows your configured `source.repository` and `source.branch` as `Source: <repository> (<branch>)`, and the prompt is `Do you want to continue? [y/N] `. Only `y` or `yes` (case-insensitive) proceeds. Anything else prints `Sync aborted.`, makes no changes and exits non-zero; nothing has been fetched or overwritten before you confirm.

After confirmation, sync runs in this order:

1. **Fetch the source.** Sync makes a shallow, single-branch clone of `https://github.com/<repository>.git` at `source.branch` into a temporary directory, printing `Fetching source from <repository> (branch: <branch>)...`. It removes the temporary directory when the run finishes.
2. **Read the managed paths.** Sync reads `sync.paths` from the **fetched source's** `.workbench/settings.yml` — not from your local `settings.yml` — and logs `Syncing N path(s): ...` with the list.
3. **Apply each path.** If a configured path does not exist in the fetched source, sync prints an indented warning, `⚠  Source path "<path>" does not exist in the fetched source. Skipping.`, and continues with the other paths. A directory is recursively merged: every source file is copied over the destination, creating directories as needed, same-named files are overwritten and destination-only files are left in place. A file is overwritten.
4. **Detect changes.** Sync checks `git status --porcelain`. If nothing changed, it prints `✅ Your workbench is already up to date.` and stops without committing.
5. **Commit locally.** If there are changes, sync reads the fetched source's short commit SHA, prints `Changes detected. Committing with message: "chore: sync workbench from <repository>@<shortSha>"`, runs `git add .` and `git commit -m` with that message, then prints `✅ Sync complete. Commit created:` followed by the message. The commit is created locally and sync never pushes; because the working tree had to be clean before syncing, the commit contains exactly the changes sync made.

The commit message has the form:

```text
chore: sync workbench from buildhaus/workbench@a1b2c3d
```

What sync never does:

- It does not delete files, push, switch branches, run `git submodule update` or run tests.
- It does not modify `.workbench/settings.yml`, `.workbench/config.yaml`, `docs/` or `thoughts/`.
- It has no dry-run, force or backup option, and it does not roll back a failed run. If a later step fails, partially copied files remain in the working tree and the failure is reported as `Error: Sync failed: ...`.

## What sync updates and what it overwrites

### Managed paths

The source workbench declares the managed paths in `sync.paths` in its `.workbench/settings.yml`. The shipped Workbench list — also the schema default — is:

| Path | What it holds | Synced as |
|---|---|---|
| `.opencode` | OpenCode agent definitions, slash-command wrappers, skills and `opencode.json` configuration | Directory — merged |
| `.claude` | Claude Code command wrappers and `settings.json` | Directory — merged |
| `CLAUDE.md` | Claude Code entry point that imports `AGENTS.md` and maps sub-agents | File — overwritten |
| `AGENTS.md` | Shared, harness-neutral agent instructions | File — overwritten |
| `.workbench/schemas` | Settings JSON schema | Directory — merged |
| `README.md` | The workbench README | File — overwritten |
| `.workbench/workflow` | Workflow agent bodies, rubrics and skills | Directory — merged |

See [`settings.yml`](/workbench/reference/settings-yml/) for the `sync.paths` schema and defaults, and [Agents](/workbench/using-it/agents/) for what lives under `.workbench/workflow/`.

### What is not synced

- **`.workbench/settings.yml`** — your workflow steps, review gates, project management backend and orchestrator settings; per-repository configuration and not a sync path. See [`settings.yml`](/workbench/reference/settings-yml/) and [Workflow steps](/workbench/configuring-it/workflow-steps/).
- **`.workbench/config.yaml`** — the source repository and branch, GitHub organisation, and code and resource repositories; written by `workbench init` and `workbench setup`. See [Installation](/workbench/start-here/installation/).
- **`docs/`** — repository-specific documentation instructions (and, in the Workbench repository, the documentation site); excluded from `sync.paths` so per-repository instructions survive sync, and removed by `workbench init` in new workbenches.
- **`thoughts/`** — local ticket, research, plan, execution and review copies.
- **`projects/` and `resources/`** — your repositories, managed as git submodules.

### How files and directories are overwritten

- **Directories are merged, not replaced** — every file in the source directory is copied over the destination, creating directories as needed. Files only in your workbench are left in place and are never deleted.
- **Files are overwritten wholesale** — the source version replaces the file; content is copied, not merged line by line.
- **Missing source paths are skipped** — if a configured sync path does not exist in the fetched source, sync prints the `⚠  Source path ...` warning and continues with the other paths.
- **Upstream deletions and renames are not propagated** — because merge never deletes, a file removed in the source remains locally, and a renamed shipped file leaves the old copy behind. Remove stale files manually if needed.
- **`sync.paths` comes from the fetched source workbench** — it is read from the source's `.workbench/settings.yml`, not your local `settings.yml`; changing `sync.paths` locally does not change what sync pulls. To change what is synced, change the source workbench's `settings.yml`.
- **The overwrite warning is literal** — local edits to shipped files in managed paths (for example `README.md`, `AGENTS.md`, `CLAUDE.md`, a shipped agent body, a command wrapper, a skill or a rubric) are replaced on the next sync, while files with distinct names and files outside sync paths survive (see **What is safe to customise** below).

## What is safe to customise

### Safe to customise

- **`.workbench/settings.yml`** — workflow, gates, project management and orchestrator configuration; not synced.
- **`.workbench/config.yaml`** — source and repository configuration; not synced.
- **`docs/`** — per-repository documentation instructions and documentation; not synced.
- **`thoughts/`** — local working documents; not synced.
- **`projects/` and `resources/`** — your submodules; not synced.
- **New files with distinct names inside a managed directory** — merge only overwrites same-named files, so they survive sync. For example a custom agent body such as `.workbench/workflow/agents/my-planner.body.md` and a distinct-named wrapper. See [Agents](/workbench/using-it/agents/) for the custom-agent caveat.

### Not safe to customise

- **Local edits to any shipped file in a managed path** are overwritten by the next sync.
- **A custom file that reuses a shipped name** in a managed path (for example `.workbench/workflow/agents/planner.body.md` or `.opencode/agent/planner.md`) can be overwritten. See [Agents](/workbench/using-it/agents/).
- **To change behaviour a shipped file controls**, change the source workbench (template) so sync delivers the change to every workbench, or use a distinct-named file or a non-synced location (for example a `settings.yml` key, a custom agent name or a `docs/` instruction file).
- **Committed customisations are recoverable** — customisations committed before a sync remain in your git history, and the sync commit records the overwrite.

`/revert` is not a file sync: it rolls an issue back to an earlier state (see [Reverting an issue](/workbench/using-it/reverting-an-issue/)). Use `workbench sync` for managed files.

## Requirements and common problems

### Requirements

- An initialised workbench created with `workbench init`, run from the workbench root. See [Installation](/workbench/start-here/installation/).
- `.workbench/config.yaml` present, readable and with `source.repository` (as `owner/repo`) and `source.branch`.
- Git available, and a clean git working tree (commit or stash first).
- A source workbench whose `.workbench/settings.yml` declares `sync.paths`.
- Network and git access to the source repository over HTTPS (git credentials for a private source).

### Common problems

Each sync message and outcome, its usual cause and what to do:

| Message | Cause | What to do |
|---|---|---|
| ``Error: No .workbench/config.yaml found. Run `workbench init` first to initialise a workbench.`` | Not in a workbench root, or the workbench is not initialised | Run from the workbench root, or create a workbench with `workbench init`. See [Installation](/workbench/start-here/installation/). |
| `Error: Failed to read .workbench/config.yaml: ...` | Config unreadable or invalid YAML | Fix or regenerate the config. |
| `Error: No source.repository found in .workbench/config.yaml. The workbench may have been initialised before this feature was available. Re-initialise to enable syncing.` | Config predates syncing | Re-initialise, or restore `source.repository` and `source.branch`. |
| `Error: Working tree is not clean. Please commit or stash your changes before syncing.` | Uncommitted or untracked changes | Commit or stash, then rerun. |
| `Error: Failed to check git status. Ensure you are in a git repository.` | Not a git repository, or git status failed | Check the git repository and rerun. |
| `Error: No sync.paths found in the source workbench's .workbench/settings.yml. The source workbench may not support syncing yet.` | The source workbench has no `sync.paths` | Update the source workbench's settings or use a source that supports sync. |
| `⚠  Source path "<path>" does not exist in the fetched source. Skipping.` | A configured sync path is absent from the fetched source branch | Check the path in the source's `settings.yml` and the source branch; the remaining paths are still applied. |
| `Error: Failed to create temporary directory: ...` | Could not create the temporary working directory | Check free space, disk and temporary directory permissions, then rerun. |
| `Error: Sync failed: ...` | Clone or other failure | Check the source repository and branch in `.workbench/config.yaml`, your network and git access to the source; nothing is committed on failure. |
| `Sync aborted.` | The prompt was not confirmed | No changes were made; rerun when ready. |
| `✅ Your workbench is already up to date.` | No differences after applying the sync paths | Nothing to do; no commit is created. |
| Customisations lost after a sync | They were edits to a managed path | Use a distinct-named file, a non-synced file or a source workbench change; recover committed versions from git history. |
| A file removed upstream is still present | Merge does not delete destination-only files | Remove stale files manually if needed. |

For general problems see [Troubleshooting](/workbench/reference/troubleshooting/); for the command reference see [CLI commands](/workbench/reference/cli-commands/).

## Related pages

- [The workflow](/workbench/using-it/workflow/) — how the flow, status model, resume and gates work.
- [Slash commands](/workbench/using-it/slash-commands/) — command arguments, options and examples.
- [Agents](/workbench/using-it/agents/) — the agent behind each step, and the sync caveat for custom agents.
- [Your first issue](/workbench/start-here/first-issue/) — a worked walkthrough of the default workflow.
- [Reverting an issue](/workbench/using-it/reverting-an-issue/) — rolling an issue back with `/revert`.
- [Workflow steps](/workbench/configuring-it/workflow-steps/) — configuring steps, statuses, conditions and manual reviews.
- [Review gates and rubrics](/workbench/configuring-it/review-gates-and-rubrics/) — configuring review gates and rubrics.
- [Jev quality gate](/workbench/configuring-it/jev-quality-gate/) — the optional judge for reviews.
- [GitHub Issues](/workbench/configuring-it/github-issues/) — GitHub Issues setup and status labels.
- [Linear](/workbench/configuring-it/linear/) — Linear setup and status labels.
- [`settings.yml`](/workbench/reference/settings-yml/) — the settings file reference.
- [CLI commands](/workbench/reference/cli-commands/) — the `workbench` CLI reference.
- [Troubleshooting](/workbench/reference/troubleshooting/) — common problems and fixes.
- [Installation](/workbench/start-here/installation/) — installing Workbench.
