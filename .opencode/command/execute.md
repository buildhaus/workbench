---
description: Execute an implementation plan from an issue. Provide an issue ID as the argument. Best run in a new session.
---

# Implement Plan

Thin wrapper that spawns the executer agent.

## Instructions

1. Parse the issue ID from `$ARGUMENTS`, load the `workbench-context` skill and resolve the configured PM tool and PM skill. Resolve the canonical issue ID through the PM skill; when the PM tool is `jira`, also resolve the Jira site and `cloudId` once following the Jira skill's Site Selection (an explicit site takes priority over the cache).
2. Spawn the executer agent via the `subagent` tool:
   - `agent`: `"executer"`
   - `description`: `"Run the execute workflow for issue {issue_id}."`
   - `prompt`: `"Execute the implementation workflow for issue {issue_id}."` plus `PM tool: {pm_tool}` and, when Jira, `Jira site: {site}` and `Jira cloudId: {cloudId}`
3. When the agent returns:
   - If the output contains questions for the user, relay them exactly as presented.
   - Collect the user's response.
   - Resume the agent via the `subagent` tool with `sessionID` and the user's response.
   - Repeat until the agent signals completion.
4. Report the agent's final outcome to the user.

**issue_id**

$ARGUMENTS
