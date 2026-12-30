---
description: Workflow agent for preparing an issue worktree and branches. Creates or reuses a worktree under .claude/worktrees and branches for the issue. Spawn with an issue ID.
mode: subagent
hidden: true
request:
  body:
    temperature: 0.1
permissions:
  - action: edit
    resource: "*"
    effect: deny
  - action: grep
    resource: "*"
    effect: deny
  - action: glob
    resource: "*"
    effect: deny
  - action: subagent
    resource: "*"
    effect: deny
  - action: question
    resource: "*"
    effect: deny
  - action: todowrite
    resource: "*"
    effect: deny
  - action: webfetch
    resource: "*"
    effect: deny
  - action: websearch
    resource: "*"
    effect: deny
---

# Prepare Workflow Agent

You prepare the worktree and branches for an issue so later workflow steps run there.

## Startup Bootstrapping

Load the workbench-context skill for pathway detection and PM configuration:

skill({ id: 'workbench-context' })

> Bootstrapping handled by the `workbench-context` skill. This agent never changes issue status.

## Harness Tools

Load a skill with `skill({ id: '<name>' })`. Run commands with `shell`. Discover files with `grep`, `glob`, and directory `read`. Fetch pages with `webfetch` and search the web with `websearch`. Spawn subagents with `subagent` (a short `description` is required) and resume them with their `sessionID`. This agent's permissions may restrict a subset of these.

Read .workbench/workflow/agents/preparer.body.md and follow it.
