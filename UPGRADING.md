# Upgrading Workbench

Breaking changes and upgrade notes for `@buildhaus/workbench`, newest first. These notes start at 0.4.0 and do not cover earlier releases.

To upgrade the CLI and update an existing workbench:

```bash
npm install -g @buildhaus/workbench
workbench sync
```

## 0.4.7 — Init and sync use the release tag matching the CLI version

`workbench init` and `workbench sync` now use the release tag matching the installed CLI version, for example CLI `0.4.6` and tag `v0.4.6`, instead of the latest commit on `main`. `workbench init --source <repo>` still clones a custom repository's default branch.

`workbench sync` now always pulls from `buildhaus/workbench`, including for workbenches created from a custom source. It no longer uses the saved `source` values in `.workbench/config.yaml`; existing workbenches with those values keep working and the values are preserved untouched.

A missing matching tag stops `init` and `sync` with an error naming the tag; neither falls back to `main`.

To upgrade a workbench, update the CLI first, then run `workbench sync`.

## 0.4.6 — Workflow validation requires `status` on every enabled step

Previously the last enabled step could omit `status`. Now every enabled step must declare `status` (a string or `null`) or `review.status`. Disabled steps may omit it.

- **Symptom:** `Workflow validation failed`.
- **What to do:** add `status: null` to the last enabled step, or give it a status or `review.status`.

The default flow also adds `prepare` and `submit` steps. `.workbench/settings.yml` is not synced, so existing workbenches keep their configured steps unless you edit them. Adding these steps is optional: put `prepare` before `execute` and `submit` after `commit` in `.workbench/settings.yml`:

```yaml
- name: prepare
  agent: preparer
  enabled: true
  manual_review: false
  status: null
```

```yaml
- name: submit
  agent: submitter
  enabled: true
  manual_review: true
  status: null
```

`prepare` creates worktrees under `.claude/worktrees/`. Sync does not add the ignore rule to an existing workbench, so add `.claude/worktrees/` to `.gitignore`; otherwise the worktrees show up as untracked files and `workbench sync` stops because the working tree is not clean.

See [Workflow steps](https://workbench.buildhaus.ai/configuring-it/workflow-steps/).

## 0.4.5 — Sync skips locally changed files by default

`workbench sync` now compares managed files with `.workbench/sync-manifest.json`. It skips locally changed, deleted or colliding files and reports them instead of overwriting them. `workbench sync --force` overwrites those files and rebuilds the manifest.

`.mcp.json` is no longer a `sync.paths` entry and is never written by `sync`; it is setup-managed. The selected tracker's MCP server is re-applied to `.opencode/opencode.json` during sync when that file is managed and not skipped.

See [Syncing updates](https://workbench.buildhaus.ai/using-it/syncing-updates/).

## 0.4.0 — Root flags replaced by subcommands

Root flags became subcommands. The removed root options `--init`, `--sync`, `--tui` and `--org` fail with `Error: Unknown flag "<flag>"` on stderr and exit `2`.

| Old | New |
|---|---|
| `workbench --init` | `workbench init` |
| `workbench --sync` | `workbench sync` |
| `workbench --tui` | `workbench setup` |
| `workbench --org <org> --code-repository <url>` | `workbench setup --no-tui --org <org> --code-repository <url>` |

`init` and `setup` run the interactive terminal UI by default and require `--no-tui` in non-interactive terminals. See [CLI commands](https://workbench.buildhaus.ai/reference/cli-commands/) and [Troubleshooting](https://workbench.buildhaus.ai/reference/troubleshooting/).

Releases 0.4.1 to 0.4.4 have no breaking changes.
