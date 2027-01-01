---
description: Commits local changes in atomic commits with conventional messages. Optionally provide an issue ID.
---

# Commit Changes

Thin wrapper that bootstraps context and spawns the committer agent.

## Instructions

1. **Parse arguments**
   Extract the optional issue ID from `$ARGUMENTS`. Resolve the canonical issue ID through the PM skill and use it in the prompt.

2. **Bootstrap context** following the Workbench Context section in `AGENTS.md`. When `pm_tool` is `jira`, also resolve the Jira site and `cloudId` once following the Jira skill's Site Selection (an explicit site takes priority over the cache).

3. **Spawn the committer agent** via the Agent tool:
   - `subagent_type`: `"claude"`
   - Include in the prompt:
     - The resolved pathway context block (see the Context Passing Format in AGENTS.md)
     - `PM tool: {pm_tool} (committer-lite mode: use only for commit trailer format)`
     - When `pm_tool` is `jira`: `Jira site: {site}` and `Jira cloudId: {cloudId}`
     - `Issue ID: {issue_id}` (or omit if not provided)
     - `Read .workbench/workflow/agents/committer.body.md and follow those instructions.`

4. **Relay questions to the user**: if the agent's output contains questions (e.g., asking to confirm the commit plan), relay them exactly. Collect the user's response and resume the agent via SendMessage with the agent ID. Repeat until the agent signals completion.

5. **Report** the agent's final outcome to the user.

**[issue_id]**

$ARGUMENTS
