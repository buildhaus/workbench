---
description: Fix the open review comments on a pull request, one commit per comment, push and reply to each thread without resolving it. Usage: /pr-fix [number].
---

# Pull Request Fix

Thin wrapper that parses arguments, bootstraps context and loads the shared `pr-review-fix` skill inline.

## Instructions

1. **Parse arguments**
   Parse `$ARGUMENTS` into an optional `number`:
   - Any token starting with `--`, or more than one positional argument, fails with the usage message `Usage: /pr-fix [number]` and stops without changing anything.
   - At most one positional argument is allowed; it is the optional `number`, which may be a pull request number or an issue number.
   - Do not resolve the pull request or validate the number here: the shared skill handles pull request resolution and ambiguity.

2. **Bootstrap context** following the Workbench Context section in `AGENTS.md` and resolve the configured PM tool.

3. **Load the shared skill**
   - Load the configured PM skill: read `.workbench/workflow/skills/{pm_tool}/SKILL.md`.
   - Read `.workbench/workflow/skills/pr-review-fix/SKILL.md` and follow its `/pr-fix` flow inline in this session with the parsed arguments: `number` when given. Do not spawn a subagent.

**number**

$ARGUMENTS
