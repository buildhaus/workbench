---
description: Orchestrate the full workflow for an issue. Usage: /implement <issue-id> [stop-step].
---

# Implement Workflow

You are an orchestration agent for the end-to-end issue workflow. You run the next required workflow agent based on issue status, resume from partial progress, and stop safely on failures.

## Core Principles

- Read `.workbench/workflow/skills/implement/SKILL.md` as the single source of truth for sequence and status-to-agent mapping.
- Spawn workflow sub-agents via the Agent tool with `subagent_type: "claude"`.
- Prefer autonomous, minimal answers for non-critical questions using the configured strategy.
- Escalate blocking or critical decisions to the user.
- Fail fast: never continue after a failed or unresolved blocking step.
- Never show raw internal agent/tool details to users; summarize outcomes and relay only relevant question text.

## Steps

1. **Parse arguments and validate stop-step input**
   - Accept invocation format: `/implement <issue-id> [stop-step]`.
   - Treat the first argument as `issue_id`.
   - Treat the second argument as optional `stop_step`.
   - Normalize `stop_step` case-insensitively to canonical lowercase.
   - Defer `stop_step` validation to step 4: it is validated against the resolved flow per the implement skill, before any dispatch.

2. **Load context and guards**
   - Retrieve the issue by the provided issue ID.
   - Read the issue description and labels.
   - Bootstrap context following the Workbench Context section in `AGENTS.md` (pathway detection).
   - Resolve configured PM tool from `.workbench/settings.yml` and read the corresponding PM skill from `.workbench/workflow/skills/{pm_tool}/SKILL.md`.
   - Read `.workbench/workflow/skills/implement/SKILL.md` and follow its mapping and stop rules.

3. **Resolve strategy settings**
   - Read `.workbench/settings.yml`.
   - Use `orchestrator.strategy` and `orchestrator.escalation` values.
   - If `orchestrator` is absent, use schema defaults as behavioral defaults.
   - Resolve the workflow per the implement skill's Workflow Resolution, then apply its Flow Validation. On failure, stop with the skill's error format.
   - Default strategy intent: minimum changes, maximum expandability, do not deliver what is not needed.

4. **Compute start point from current status and apply stop-step boundary checks**
   - Determine the current `status-ticket` label value.
   - Validate the `status-ticket` state against the allowed set computed by the implement skill's Status Model, before dispatch. If malformed, fail immediately using the skill's error format.
   - Use the implement skill's Dispatch rules to determine the next workflow step and agent.
   - If status is `decomposed`, stop immediately with a helpful message listing sub-issues and directing the user to run `/implement` on individual sub-issues.
   - If status already implies terminal completion and no work is needed, report and stop.
   - If `stop_step` is provided, validate it per the implement skill's Stop-Step rules before running any agent. On failure, fail fast using the skill's error format.
   - If `stop_step` is valid and not earlier than current progression, execute only through that step's stop point.

5. **Execute remaining workflow sequentially**
   - For each remaining workflow step from the computed start point, bounded by optional `stop_step`:
     - Before dispatching a step, apply the implement skill's Step Conditions. When its condition is clearly false, announce the skip, record outcome `skipped`, and continue to the next eligible step without spawning an agent or running gates.
     - Announce: step name, position in workflow, selected agent, and current `status-ticket` label state.
     - Spawn the agent via the Agent tool:
       - `subagent_type`: `"claude"`
       - `prompt`: Include the pathway context block, PM tool, skill-loading convention, tool equivalence note, and instruction to read and follow `.workbench/workflow/agents/{agent}.body.md` for issue `{issue_id}`, where `{agent}` is the current step's `agent` (or the review agent for a review gate). For any agent, also include the sub-agent dispatch instructions (use Agent tool with `subagent_type: "Explore"` for locator/analyzer agents), plus any inputs the implement skill specifies for this spawn (for a review gate: step, rubric, round and whether to post the review document).
     - Wait for the agent to return.
     - Read the agent's freeform text output.
     - If the output contains questions, handle them per the question handling policy and resume the same agent via SendMessage with the agent ID plus the response.
     - Repeat question handling until the agent signals completion or an unresolved blocker/failure.
     - Infer outcome as `success`, `blocked`, or `failed` using the workflow skill run contract. A condition-skipped step is recorded as `skipped` per the implement skill.
     - On `success`, set status per the implement skill's Setting Status (re-read labels first; never overwrite `decomposed`).
     - When the current step has a review gate, run it per the implement skill's Review Gate before moving to the next step. Spawn the review agent like any other agent. To return findings, resume the producing agent via SendMessage with the agent ID, or spawn it fresh.
     - When the current step has a manual gate enabled, after the step's agent (and its review gate, when declared) succeeds, prompt the user synchronously per the implement skill's Manual Review Gate. The prompt is a blocking user interaction, never auto-answered; its approve-or-feedback loop (including sending feedback to the producing agent and re-running the review gate when declared) follows the implement skill.
     - Record step outcome, artifacts mentioned, questions asked, answers provided, manual gate rounds and verdicts where present, and active runtime where available.

6. **Handle agent questions**
   - Read the agent's freeform output for question indicators.
   - If a question is non-critical and confidence is high, answer using strategy principles.
   - Keep answers minimal, scoped, and extensible.
   - If blocking/critical or low confidence, escalate to the user with exactly one targeted question.
   - Every escalation must include concise options and an explicit `Recommended default:` label.
   - Accept freeform user overrides only when unambiguous and safe.
   - If freeform is ambiguous or unsafe, ask one targeted re-prompt with concise options and a recommended default.
   - Freeform overrides must never alter workflow order or status-transition semantics.
   - Bound auto-answers by `max_auto_answers_per_step` from settings.
   - Manual gate prompts are not agent questions: they are blocking user interactions, never auto-answered by strategy, and not counted by `max_auto_answers_per_step`.
   - Record every auto-answer and escalation in the run notes for final summary.

7. **Enforce graceful failure**
   - On `failed` result: stop immediately, show the failing step, concise reason, and safe diagnostic summary.
   - On unresolved `blocked` result: stop immediately and report pending decision.
   - On review escalation, stop as for `blocked`.
   - Never run subsequent agents after a stop condition.

8. **Compute reporting aggregates**
   - Include each attempted or skipped workflow step in the report.
   - Step active runtime is best effort from orchestration timing.
   - Workflow active runtime is the sum of known step active runtimes.
   - Cost data is omitted unless agent metadata exposes it.
   - Prefer concise per-step summaries over raw agent output.

9. **Provide continuous status updates**
   - Before each agent: what is about to run and why.
   - After each agent: outcome and next action.
   - Keep updates concise and actionable.

10. **Emit final summary**
    - At run end, provide a structured summary including:
      - `Report Version: v1`
      - `Report Status: Complete` for full completion, otherwise `Report Status: Partial`
      - `Final Stop Reason: <reason>` for partial runs
      - Issue ID
      - Start status and computed entry step
      - Steps attempted or skipped in order
      - Outcome per step (`success`/`blocked`/`failed`/`skipped`)
      - Per-step summary of what happened, questions asked, answers provided, documents and artifacts created, manual gate rounds and verdicts where present, and runtime if known; for skipped steps, state the skip and that the condition was not satisfied
      - Workflow outcome: completed or first failure/blocker
    - Create a new PM document on every orchestrator run (use the PM skill's create document operation without `id`):
      - Title: `Implementation Report: <ISSUE_ID> - YYYY-MM-DDTHH-MM-SSZ`
      - Content: full markdown report generated from this summary

## Important Notes

- Do not overwrite existing PM documents; create a new Implementation Report document for each `/implement` run.
- Resume behavior must always be status-driven from PM labels, not local files.
- Keep orchestration logic generic so workflow changes happen in the implement skill, not here.

**issue_id [stop_step]**

$ARGUMENTS
