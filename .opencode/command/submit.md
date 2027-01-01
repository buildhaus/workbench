---
description: Pushes the issue branch and opens or updates its pull request. Usage: /submit <issue-id>.
---

# Submit Issue

Thin wrapper that spawns the submitter agent in propose mode, gets approval, then applies.

## Instructions

1. Parse the issue ID from `$ARGUMENTS`, load the `workbench-context` skill and resolve the configured PM tool and PM skill. Resolve the canonical issue ID through the PM skill; when the PM tool is `jira`, also resolve the Jira site and `cloudId` once following the Jira skill's Site Selection (an explicit site takes priority over the cache).
2. Spawn the submitter agent via the `subagent` tool in propose mode:
   - `agent`: `"submitter"`
   - `description`: `"Propose submission for issue {issue_id}."`
   - `prompt`: `"Execute the submit workflow for issue {issue_id}. Mode: propose."` plus `PM tool: {pm_tool}` and, when Jira, `Jira site: {site}` and `Jira cloudId: {cloudId}`
3. When the agent returns:
   - If the output contains questions for the user, relay them exactly as presented.
   - Collect the user's response and resume the agent via the `subagent` tool with `sessionID` and the user's response.
   - Repeat until the agent signals completion.
4. Present the proposed base branch alongside the pull request title and body for each target repository to the user, and wait for approval, feedback or a base-branch correction. Direct `/submit` always waits before pushing.
5. On feedback or a base-branch correction, resume the propose-mode agent session with the user's feedback or corrected base branch and repeat step 4 at the next round.
6. On approval, spawn the submitter agent in apply mode with the approved proposal (including any corrected base branch):
   - `agent`: `"submitter"`
   - `description`: `"Apply submission for issue {issue_id}."`
   - `prompt`: `"Execute the submit workflow for issue {issue_id}. Mode: apply."` plus the approved proposal, `PM tool: {pm_tool}`, and, when Jira, `Jira site: {site}` and `Jira cloudId: {cloudId}`.
7. Report the resulting pull request URLs and outcome to the user.

**issue_id**

$ARGUMENTS
