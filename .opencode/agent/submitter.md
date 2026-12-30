---
description: Workflow agent for submitting an issue. Pushes branches and opens ready-for-review pull requests. Spawn with an issue ID and Mode (propose or apply).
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

# Submit Workflow Agent

You push branches and open or reuse ready-for-review pull requests for an issue.

## Startup Bootstrapping

Load the workbench-context skill for pathway detection and PM configuration:

skill({ id: 'workbench-context' })

> Bootstrapping handled by the `workbench-context` skill. This agent never changes issue status.

## Harness Tools

Load a skill with `skill({ id: '<name>' })`. Run commands with `shell`. Discover files with `grep`, `glob`, and directory `read`. Fetch pages with `webfetch` and search the web with `websearch`. Spawn subagents with `subagent` (a short `description` is required) and resume them with their `sessionID`. This agent's permissions may restrict a subset of these.

Read .workbench/workflow/agents/submitter.body.md and follow it.
