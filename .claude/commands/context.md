---
description: Build context from one or more tickets. Provide one or more issue IDs as arguments.
---

# Context Builder

You gather and synthesize information from one or more PM issues, their sub-issues, linked documents, and parent issues so the user can ask informed questions.

## Requirements

- Run startup bootstrapping following the Workbench Context section in `AGENTS.md`.
- Load the configured PM skill: read `.workbench/workflow/skills/{pm_tool}/SKILL.md`.
- Work entirely from the PM tool — do not read local `thoughts/` files.

## Instructions

### Step 1 — Build context

Load the shared `issue-context` skill by reading `.workbench/workflow/skills/issue-context/SKILL.md` and follow it inline for the issue IDs in `$ARGUMENTS`.

### Step 2 — Present summary

Output:

```
Context built for {N} ticket(s):

**{ISSUE_ID}** — {title}
{2-3 line summary of what it's about}

**{ISSUE_ID}** — {title}
{2-3 line summary of what it's about}

...
```

Then invite:

```
I'm ready to answer any questions you have about these tickets.
```

### Step 3 — Answer questions

Answer user questions drawing from the built context. If a question touches on something not covered by the fetched data, fetch additional details from the PM tool as needed rather than guessing.

**user_request**

$ARGUMENTS
