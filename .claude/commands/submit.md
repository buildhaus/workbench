---
description: Pushes the issue branch and opens or updates its pull request after approval. Provide an issue ID as the argument.
---

# Submit Issue

Thin wrapper that bootstraps context, spawns the submitter agent in propose mode, gets approval, then applies.

## Instructions

1. **Parse arguments**
   Extract the issue ID from `$ARGUMENTS`. Resolve the canonical issue ID through the PM skill and use it in the prompt.

2. **Bootstrap context** following the Workbench Context section in `AGENTS.md`. When `pm_tool` is `jira`, also resolve the Jira site and `cloudId` once following the Jira skill's Site Selection (an explicit site takes priority over the cache).

3. **Spawn the submitter agent in propose mode** via the Agent tool:
   - `subagent_type`: `"claude"`
   - Include in the prompt:
     - The resolved pathway context block (see the Context Passing Format in AGENTS.md)
     - `PM tool: {pm_tool}`
     - When `pm_tool` is `jira`: `Jira site: {site}` and `Jira cloudId: {cloudId}`
     - `Issue ID: {issue_id}`
     - `Mode: propose`
     - `Read .workbench/workflow/agents/submitter.body.md and follow those instructions for issue {issue_id}.`

4. **Relay questions to the user**: if the agent's output contains questions, relay them exactly. Collect the user's response and resume the agent via SendMessage with the agent ID. Repeat until the agent signals completion.

5. **Present the proposal** (base branch alongside the pull request title and body per target repository) and wait for approval, feedback or a base-branch correction. Direct `/submit` always waits before pushing.

6. **On feedback or a base-branch correction**, resume the propose-mode agent with the feedback or corrected base branch and repeat step 5 at the next round.

7. **On approval**, spawn the submitter agent in apply mode with the approved proposal (including any corrected base branch):
   - `subagent_type`: `"claude"`
   - Include the same context (including the Jira site and `cloudId` when `pm_tool` is `jira`) and `Issue ID`, `Mode: apply`, the approved proposal, and the body file instruction.

8. **Report** the resulting pull request URLs and outcome to the user.

**issue_id**

$ARGUMENTS
