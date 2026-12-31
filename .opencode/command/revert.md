---
description: Reverts an issue to an earlier workflow state (or to the original state when no state is given). Usage: /revert <issue-id> [state] [owner/repo].
---

# Revert Issue State

Thin wrapper that spawns the reverter agent.

## Instructions

1. Parse the arguments from `$ARGUMENTS`:
   - The first argument is `issue_id` (required). If it is missing, fail with the usage message `Usage: /revert <issue-id> [state] [owner/repo]` and do not spawn the agent.
   - An argument containing `/` is treated as `owner/repo` (optional, for GitHub Issues), except an `http://` or `https://` URL, which is the issue ID.
   - The remaining positional argument, if any, is the optional `state`. Normalize it case-insensitively to lowercase.
   - Any extra or unrecognised arguments fail with `Usage: /revert <issue-id> [state] [owner/repo]` and no agent is spawned.
   - Do not validate `state` here: valid states depend on the issue's resolved flow and are validated by the reverter.
2. Spawn the reverter agent via the `subagent` tool:
   - `agent`: `"reverter"`
   - `description`: `"Run the revert workflow for issue {issue_id}."`
   - `prompt`: `"Execute the revert workflow for issue {issue_id}."` plus:
     - `State: {state}` when a state was provided, otherwise `State: (omitted — revert to original)`
     - `Repository: {owner}/{repo}` when a repository was provided
3. When the agent returns:
   - If the output contains questions for the user, relay them exactly as presented.
   - Collect the user's response.
   - Resume the agent via the `subagent` tool with `sessionID` and the user's response.
   - Repeat until the agent signals completion.
4. Report the agent's final outcome to the user, including cancelled, no-op, and failed outcomes.

**issue_id [state] [owner/repo]**

$ARGUMENTS
