---
description: Fix the open review comments on a pull request, one commit per comment, push and reply to each thread without resolving it. Usage: /pr-fix [number].
---

# Pull Request Fix

Thin wrapper that parses arguments, bootstraps context and loads the `pr-fix` and `github-pull-requests` skills inline.

## Instructions

1. **Parse arguments**
   Parse `$ARGUMENTS` into an optional `number`:
   - Any token starting with `--`, or more than one positional argument, fails with the usage message `Usage: /pr-fix [number]` and stops without changing anything.
   - At most one positional argument is allowed; it is the optional `number`, which may be a pull request number or an issue number.
   - Do not resolve the pull request or validate the number here: the shared skill handles pull request resolution and ambiguity.

2. **Bootstrap context** with the `workbench-context` skill (`skill({ id: 'workbench-context' })`) and resolve the configured PM tool.

3. **Load the skills**
   - Load the corresponding PM skill: `skill({ id: '<value>' })`.
   - Load the shared skills with `skill({ id: 'github-pull-requests' })` and `skill({ id: 'pr-fix' })`, and follow the `pr-fix` skill inline in this session with the parsed arguments: `number` when given. Do not spawn a subagent.

**number**

$ARGUMENTS
