---
description: Reviews the implementation of an issue against its plan. Provide an issue ID as the argument.
---

# Review Implementation

Thin wrapper that bootstraps context and spawns the reviewer agent.

## Instructions

1. **Parse arguments**
   Extract the issue ID from `$ARGUMENTS`. Resolve the canonical issue ID through the PM skill and use it in the prompt.

2. **Bootstrap context** following the Workbench Context section in `AGENTS.md`. When `pm_tool` is `jira`, also resolve the Jira site and `cloudId` once following the Jira skill's Site Selection (an explicit site takes priority over the cache).

3. **Spawn the reviewer agent** via the Agent tool:
   - `subagent_type`: `"claude"`
   - Include in the prompt:
     - The resolved pathway context block (see the Context Passing Format in AGENTS.md)
     - `PM tool: {pm_tool}`
     - When `pm_tool` is `jira`: `Jira site: {site}` and `Jira cloudId: {cloudId}`
     - `Read .workbench/workflow/agents/reviewer.body.md and follow those instructions for issue {issue_id}.`

4. **Relay questions to the user**: if the agent's output contains questions, relay them exactly. Collect the user's response and resume the agent via SendMessage with the agent ID. Repeat until the agent signals completion.

5. **Report** the agent's final outcome to the user.

**issue_id**

$ARGUMENTS
