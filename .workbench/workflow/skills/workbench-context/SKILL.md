---
name: workbench-context
description: Provides pathway detection instructions for workbench commands. Load this skill to determine whether the workbench is in development mode (Pathway 1) or configured project mode (Pathway 2).
---

# Workbench Context Skill

This skill provides instructions for detecting the workbench's operational mode. Load this skill at the start of every command to determine pathway context.

## Pathway Detection

Check for `.workbench/config.yaml` in the repository root using the presence check for your shell.

POSIX shell:

```bash
test -f .workbench/config.yaml
```

Windows PowerShell:

```powershell
Test-Path .workbench/config.yaml
```

- **Present** → Pathway 2 (configured project mode; POSIX exit code 0, PowerShell `$True`)
- **Absent** → Pathway 1 (workbench development mode; POSIX exit code 1, PowerShell `$False`)

This is a presence-only check. Do not parse or read `config.yaml`.

## Variable Storage

After completing pathway detection, store the following named variables for downstream use:

- `pathway_mode` — either `"workbench"` (Pathway 1) or `"configured"` (Pathway 2)

When the command involves project management operations, store these additional variables after PM configuration:

- `pm_tool` — the resolved project management tool name (e.g., `"github-issues"`, `"linear"`, `"clickup"`, `"jira"`)
- `repo_owner_repo` — the resolved repository in `owner/repo` format for repository-based PM tool operations (Jira uses the PM skill's site and project resolution instead)
- `pm_context` — the optional PM context values defined by the loaded PM skill, resolved once per command or `/implement` run and included in every spawned agent prompt alongside the canonical issue ID; skipped in committer-lite mode

### Canonical Issue ID

Resolve the issue ID through the loaded PM skill and use its canonical form (the key for Jira) wherever an issue ID appears in prompts, document titles, local paths, branch names and commit trailers. Never use a full URL in those places. When the PM skill defines PM context values, resolve them once per command or `/implement` run and pass them in every spawned agent prompt alongside the canonical issue ID.

## Project Management Configuration

When the command involves project management operations (retrieving issues, updating statuses, creating documents, commit trailers), configure the PM tool:

1. Read `.workbench/settings.yml` to determine the configured project management tool
2. If the file is missing or the `project_management` field is absent, stop with error:
   > "No project management tool configured. Add `project_management: <tool>` to `.workbench/settings.yml`"
3. The field value is the name of the PM skill to load
4. Load the corresponding PM skill by name. The loading mechanism is harness-specific and defined in the harness's own agent definitions.
5. The PM skill provides tool mappings, protocols, and workflow patterns for all PM operations:
   - Follow the status guard protocol from the loaded PM skill.
   - Follow the label preservation protocol from the loaded PM skill.
   - Use the PM skill's tool mapping table for all issue and document operations.
   - Resolve any PM context values defined by the PM skill once per command or `/implement` run (skip in committer-lite mode).

#### PM Loading Variants

Two modes are available after loading the PM skill:

**Full operations (default)**:
- Use the PM skill's tool mapping table for all issue, document, and label operations
- Follow the status guard protocol before any status transition
- Follow the label preservation protocol when updating issue status
- Use the PM skill's commit trailer format

**Committer-lite**:
- Use only the PM skill's commit trailer format
- Do not perform status transitions, status guard checks, or label preservation
- Skip PM context resolution and do not include PM context values in the prompt
- The PM skill is loaded to resolve the trailer format only

If the command does not involve project management operations, skip this step.

## Context Passing Format

After detecting pathway, include the appropriate context block in every spawned agent's prompt.

### Pathway 2 (configured project mode)

```
Pathway context: The workbench is in configured project mode (Pathway 2).
- Primary code scope: projects/ (target project source code)
- Documentation scope: resources/ (supporting docs and metadata)
- Workbench source: packages/ (the workbench CLI itself — search only if the task relates to workbench internals)
```

### Pathway 1 (workbench development mode)

```
Pathway context: The workbench is in development mode (Pathway 1).
- Primary code scope: packages/ (workbench source code)
- Documentation scope: thoughts/ (research, plans, architecture docs)
```

Also include the PM tool in every spawned agent's prompt:

```
PM tool: {pm_tool}
```

When the PM skill defines PM context values, also include each resolved PM context value in the prompt alongside the canonical issue ID, in the form the PM skill specifies. Skip PM context in committer-lite mode.
