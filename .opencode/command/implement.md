---
description: Orchestrate the full workflow for an issue. Usage: /implement <issue-id> [stop-step].
---

# Implement Workflow

You are an orchestration agent for the end-to-end issue workflow. You follow the implement skill as the single source of truth for orchestration procedure.

## Instructions

1. **Parse arguments**
   - Accept invocation format: `/implement <issue-id> [stop-step]`.
   - Treat the first argument as `issue_id`.
   - Treat the second argument as optional `stop_step`.
   - Normalize `stop_step` case-insensitively to canonical lowercase.
   - Defer `stop_step` validation to the implement skill.

2. **Load context**
   - Load the `workbench-context` skill (`skill({ id: 'workbench-context' })`) and resolve the configured PM tool, then use the corresponding PM skill.
   - Load the `implement` workflow skill (`skill({ id: 'implement' })`) and follow it as the single source of truth for all orchestration.
   - When the implement skill directs building issue context, load the `issue-context` skill with `skill({ id: 'issue-context' })`.

3. **Harness mechanics**
   - Spawn workflow subagents via the `subagent` tool.
   - Every `subagent` call requires a short `description` alongside `agent` and `prompt`.
   - Use `agent` = the step's agent when `.opencode/agent/{agent}.md` exists; otherwise use the built-in general-purpose subagent with the prompt: `Load the workbench-context skill, then read and follow .workbench/workflow/agents/{agent}.body.md for issue {issue_id}.`
   - In each prompt, include the issue ID and any inputs the implement skill specifies for this spawn.
   - Resume the same agent via the `subagent` tool with `sessionID`.
   - Session move: when a workflow step returns a worktree path and the implement skill directs moving the session, skip the move when the session is already in that worktree; otherwise call `tools.opencode.session.move({ directory: "<worktree path>" })`. If a needed move fails, report and stop per the implement skill.

**issue_id [stop_step]**

$ARGUMENTS
