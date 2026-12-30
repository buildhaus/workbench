---
name: issue-context
description: Gathers and synthesises issue context from the configured project management tool for one or more issue IDs. Used by /context and /implement.
---
# Skill: issue-context

Gathers and synthesises issue context for one or more issue IDs so a caller can understand the issue, its parent, its direct sub-issues and its linked documents.

## Purpose and boundaries

- Accepts one or more issue IDs (space-separated or supplied by the caller) and normalises them to uppercase (for example `pap-123` → `PAP-123`).
- Runs inline in the caller's own session, never in a spawned subagent, so the caller keeps the gathered context in its conversation.
- Only gathers and synthesises context. It never prints the `/context` summary, invites questions, answers user questions, writes PM documents or status, or reads local `thoughts/` files.
- Uses the PM skill already resolved by the caller. If the PM skill is not loaded yet, load the configured PM skill first.
- Works entirely from PM data through the PM skill's generic operations.

## Gathering

For **each** issue ID, in parallel:

1. **The issue** — retrieve its `title` and `description` with the PM skill's `Retrieve an issue` operation (or the equivalent field-bearing operation for the provider).
2. **Parent** — retrieve the parent issue when one exists, including the parent's `title` and `description`. Use the PM skill's parent/relations operation; where the relations response omits the parent's `description`, call `Retrieve an issue` for the parent.
3. **Direct sub-issues (sub-tasks on ClickUp)** — retrieve direct sub-issues one level deep only, including each sub-issue's `title`, `description` and `state`. Do not recurse into their sub-issues. Discover related IDs through the PM skill's relations or sub-issue/sub-task listing operations, then call `Retrieve an issue` for each related issue where the relations response omits `description` or `state`. Use whatever `state` the provider's `Retrieve an issue` exposes; do not map it to the workbench status label.
4. **Linked workbench documents** — retrieve every linked workbench document on the issue and its full content through the PM skill's `List documents for an issue`, `Retrieve a document` and `Fetching Documents` flow, including split-part assembly where the PM skill defines it. Do not assume the relations response includes a `documents` array.

Use the PM skill's generic operations rather than provider-specific response fields; "sub-issues (sub-tasks on ClickUp)" covers the ClickUp naming.

Do not gather issue labels or the main issue's state. Do not add truncation or summarisation limits beyond the linked document content the provider returns.

## Synthesis

For each issue, distill the gathered information into a concise understanding covering:

- What the issue is about (problem/feature)
- Key scope boundaries from the description
- Notable context from linked documents and parent issues
- Sub-issue breakdown when present

## Output

Output the synthesised context inline in the caller's conversation for the supplied issue IDs, including each issue ID and title so the caller can present or use it.
