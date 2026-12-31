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
   - Bootstrap context following the Workbench Context section in `AGENTS.md`.
   - Resolve the configured PM tool and read `.workbench/workflow/skills/{pm_tool}/SKILL.md`.
   - Read `.workbench/workflow/skills/implement/SKILL.md` and follow it as the single source of truth for all orchestration.
   - When the implement skill directs building issue context, load the `issue-context` skill by reading `.workbench/workflow/skills/issue-context/SKILL.md`.

3. **Harness mechanics**
   - Spawn workflow agents via the Agent tool with `subagent_type: "claude"` (per the Sub-Agent Dispatch Table in `CLAUDE.md`).
   - Include in each spawned agent's prompt: the resolved pathway context block, `PM tool: {pm_tool}`, and `Read .workbench/workflow/agents/{agent}.body.md and follow those instructions for issue {issue_id}.`
   - Resume an agent via SendMessage with the agent ID.
   - Session move: when a workflow step returns a worktree path and the implement skill directs moving the session, skip the move when the session is already in that worktree; otherwise move this session to that path with `EnterWorktree`. If a needed move fails, report and stop per the implement skill.

**issue_id [stop_step]**

$ARGUMENTS
