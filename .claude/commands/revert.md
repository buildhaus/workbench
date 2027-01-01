---
description: Reverts an issue to an earlier workflow state (or to the original state when no state is given). Usage: /revert <issue-id> [state] [owner/repo].
---

# Revert Issue State

Thin wrapper that bootstraps context and spawns the reverter agent.

## Instructions

1. **Parse arguments**
   Parse `$ARGUMENTS` into `issue_id`, optional `state`, and optional `owner/repo`:
   - The first argument is `issue_id` (required). Resolve the canonical issue ID through the PM skill and use it in the prompt. If it is missing, fail with the usage message `Usage: /revert <issue-id> [state] [owner/repo]` and do not spawn the agent.
   - An argument containing `/` is treated as `owner/repo` (optional, for GitHub Issues), except an `http://` or `https://` URL, which is the issue ID.
   - The remaining positional argument, if any, is the optional `state`. Normalize it case-insensitively to lowercase.
   - Any extra or unrecognised arguments fail with `Usage: /revert <issue-id> [state] [owner/repo]` and no agent is spawned.
   - Do not validate `state` here: valid states depend on the issue's resolved flow and are validated by the reverter.

2. **Bootstrap context** following the Workbench Context section in `AGENTS.md`. When `pm_tool` is `jira`, also resolve the Jira site and `cloudId` once following the Jira skill's Site Selection (an explicit site takes priority over the cache).

3. **Spawn the reverter agent** via the Agent tool:
   - `subagent_type`: `"claude"`
   - Include in the prompt:
     - The resolved pathway context block (see the Context Passing Format in AGENTS.md)
     - `PM tool: {pm_tool}`
     - When `pm_tool` is `jira`: `Jira site: {site}` and `Jira cloudId: {cloudId}`
     - `State: {state}` when a state was provided, otherwise `State: (omitted — revert to original)`
     - `Repository: {owner}/{repo}` when a repository was provided
     - `Read .workbench/workflow/agents/reverter.body.md and follow those instructions for issue {issue_id}.`

4. **Relay questions to the user**: if the agent's output contains questions, relay them exactly. Collect the user's response and resume the agent via SendMessage with the agent ID. Repeat until the agent signals completion.

5. **Report** the agent's final outcome to the user, including cancelled, no-op, and failed outcomes.

**issue_id [state] [owner/repo]**

$ARGUMENTS
