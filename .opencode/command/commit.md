---
description: Commits the local changes in atomic commits. Best run after execution succeeds and before plan review.
---

# Commit Changes

Thin wrapper that spawns the committer agent.

## Instructions

1. Parse the issue ID from `$ARGUMENTS` when provided, load the `workbench-context` skill and resolve the configured PM tool and PM skill. Resolve the canonical issue ID through the PM skill when provided; when the PM tool is `jira`, also resolve the Jira site and `cloudId` once following the Jira skill's Site Selection (an explicit site takes priority over the cache).
2. Spawn the committer agent via the `subagent` tool:
   - `agent`: `"committer"`
   - `description`: `"Run the commit workflow for issue {issue_id}."`
   - `prompt`: `"Execute the commit workflow for issue {issue_id}. If this was invoked as part of a session where implementation work was done, use the available session summary plus git status and git diff to create suitable commit messages."` plus `PM tool: {pm_tool}` and, when Jira, `Jira site: {site}` and `Jira cloudId: {cloudId}`
3. When the agent returns:
   - If the output contains questions for the user, relay them exactly as presented.
   - Collect the user's response.
   - Resume the agent via the `subagent` tool with `sessionID` and the user's response.
   - Repeat until the agent signals completion.
4. Report the agent's final outcome to the user.

**issue_id**

$ARGUMENTS
