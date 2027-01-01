---
description: Review a pull request and post approved findings, or check and resolve existing review threads on later runs. Usage: /pr-review [number] [--auto] [--full].
---

# Pull Request Review

Thin wrapper that parses arguments, bootstraps context and loads the `pr-review` and `github-pull-requests` skills inline.

## Instructions

1. **Parse arguments**
   Parse `$ARGUMENTS` into optional `number`, `--auto` and `--full`:
   - A token starting with `--` is a flag. Accept `--auto` and `--full` in any order, once each.
   - Any other flag fails with the usage message `Usage: /pr-review [number] [--auto] [--full]` and stops without changing anything.
   - At most one positional argument (not starting with `--`) is allowed; it is the optional `number`, which may be a pull request number or an issue number.
   - Any extra positional argument fails with the same usage message and stops without changing anything.
   - Do not resolve the pull request or validate the number here: the shared skill handles pull request resolution and ambiguity.

2. **Bootstrap context** following the Workbench Context section in `AGENTS.md` and resolve the configured PM tool.

3. **Load the skills**
   - Load the configured PM skill: read `.workbench/workflow/skills/{pm_tool}/SKILL.md`.
   - Read `.workbench/workflow/skills/github-pull-requests/SKILL.md` and `.workbench/workflow/skills/pr-review/SKILL.md`, and follow the `pr-review` skill inline in this session with the parsed arguments: `number` when given, and `--auto` / `--full` set when given. Do not spawn a subagent.

**number [--auto] [--full]**

$ARGUMENTS
