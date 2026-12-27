# Workbench

A structured Agentic SDLC environment. Slash commands guide every issue through a defined pipeline powered by dedicated subagents:

```
/ticket → /research → /plan → /execute → /review → /commit
```

Use `/implement <issue-id>` to orchestrate all remaining steps automatically.

Use `/revert <issue-id> [state]` (user-invoked only) to roll an issue back to an earlier status, or to the original state when the state is omitted.

This is the default flow; projects can change it via `workflow` in `.workbench/settings.yml`.

---

## Workbench Context

Load this context at the start of every command. Resolve pathway and PM tool before spawning any agent.

Harness mechanics — how to load a skill, run a command, read a directory, search the web, or spawn and resume a subagent — are defined in each harness's own agent and command definitions. This file states intent only.

### Pathway Detection

Check for `.workbench/config.yaml` in the repository root using the presence check for your shell.

POSIX shell:

```bash
test -f .workbench/config.yaml
```

Windows PowerShell:

```powershell
Test-Path .workbench/config.yaml
```

- **Present** → **Pathway 2** — configured project mode (POSIX exit code 0; PowerShell `$True`)
- **Absent** → **Pathway 1** — workbench development mode (POSIX exit code 1; PowerShell `$False`)

This is a presence-only check. Do not parse or read `config.yaml`.

Store as `pathway_mode`: `"workbench"` (Pathway 1) or `"configured"` (Pathway 2).

### Project Management Configuration

When the command involves PM operations (retrieving issues, updating statuses, creating documents, commit trailers):

1. Read `.workbench/settings.yml` → `project_management` field.
2. If missing, stop with: `"No project management tool configured. Add project_management: <tool> to .workbench/settings.yml"`
3. Load the corresponding PM skill by its configured name.
4. Follow its tool mapping, status guard protocol, and label preservation protocol for all PM operations.

Store as `pm_tool` (e.g., `"github-issues"`, `"linear"`).

**Committer-lite mode**: When only the commit trailer format is needed, load the PM skill to resolve the trailer format only — do not perform status transitions or label preservation.

### Context Passing Format

After resolving pathway and PM tool, include the following block in every spawned agent's prompt:

**Pathway 2 (configured project mode):**
```
Pathway context: The workbench is in configured project mode (Pathway 2).
- Primary code scope: projects/ (target project source code)
- Documentation scope: resources/ (supporting docs and metadata)
- Workbench source: packages/ (search only if the task relates to workbench internals)
```

**Pathway 1 (workbench development mode):**
```
Pathway context: The workbench is in development mode (Pathway 1).
- Primary code scope: packages/ (workbench source code)
- Documentation scope: thoughts/ (research, plans, architecture docs)
```

Also include in every spawned agent's prompt:

```
PM tool: {pm_tool}
```

And name the body file the agent must follow: `.workbench/workflow/agents/{name}.body.md`.

### Windows Tool Fallback (gh / git)

Some Windows shells spawn without `gh` or `git` on `PATH`. If the shell reports `The term 'gh' is not recognized...` or `The term 'git' is not recognized...`, resolve the binary and invoke it by full path:

```powershell
$gh = (Get-Command gh -ErrorAction SilentlyContinue | Select-Object -First 1).Source
if (-not $gh) { $gh = 'C:\Program Files\GitHub CLI\gh.exe' }
& $gh --version

& 'C:\Program Files\Git\cmd\git.exe' --version
```

`gh` commands that invoke git internally (for example `gh repo view`) also need git on `PATH`. Prepend Git's directory when needed:

```powershell
$env:PATH = "C:\Program Files\Git\cmd;$env:PATH"
```

The root cause (consistent `PATH` in spawned shells) is outside this repository.

---

## Shell Temporary Directories

When a shell command needs a temporary directory, do not `cd /` (or into any other external directory) to clean up — the harness treats the `cd` target as external directory access and may prompt for overly broad permissions such as `/*`.

Keep the temporary directory and its cleanup inside a subshell or trap, for example:

```sh
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
(cd "$TMP" && command >out.txt 2>err.txt)
```

Or run the work in a subshell and remove `$TMP` from the project directory afterwards. Never request an `always allow` pattern of `/*`.
