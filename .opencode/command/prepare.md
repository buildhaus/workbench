---
description: Prepares a worktree and branch for an issue. Usage: /prepare <issue-id>.
---

# Prepare Worktree

Thin wrapper that spawns the preparer agent and moves the session to the returned worktree.

## Instructions

1. Parse the issue ID from `$ARGUMENTS`, load the `workbench-context` skill and resolve the configured PM tool and PM skill. Resolve the canonical issue ID through the PM skill. If the PM skill defines optional PM context values, resolve them once following the PM skill (explicit values take priority over any cache).
2. Spawn the preparer agent via the `subagent` tool:
   - `agent`: `"preparer"`
   - `description`: `"Run the prepare workflow for issue {issue_id}."`
   - `prompt`: `"Execute the prepare workflow for issue {issue_id}."` plus `PM tool: {pm_tool}` and any resolved PM context values defined by the PM skill
3. When the agent returns:
   - If the output contains questions for the user, relay them exactly as presented.
   - Collect the user's response and resume the agent via the `subagent` tool with `sessionID` and the user's response.
   - Repeat until the agent signals completion.
4. Read the worktree path and branch(es) from the agent's structured result. If this session is already in the returned worktree path, skip the session move; otherwise move this session to the worktree path with `tools.opencode.session.move({ directory: "<worktree path>" })`.
5. Confirm the folder and branch(es) to the user before continuing.
6. If a needed move fails, report the failure and stop.
7. Report the agent's final outcome to the user.

**issue_id**

$ARGUMENTS
