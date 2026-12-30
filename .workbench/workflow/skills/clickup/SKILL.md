---
name: clickup
description: ClickUp project management integration. Provides tool mappings, status protocols, document operations, and workflow patterns for ClickUp. Load this skill when the configured project management tool is 'clickup'.
---

# ClickUp Project Management Skill

All project management operations use ClickUp MCP tools. This skill maps generic operations to ClickUp-specific tool calls and defines protocol patterns for common workflows.

## Critical Rules

1. **The PM tool is the sole source of truth.** The task description, its comments, attached or linked documents and document pages on ClickUp are the inputs. Do not read local `thoughts/` files as inputs — they are convenience copies only.
2. **Never update an existing document page.** Revisions always add a new page. The only exception is `/revert`, which may archive pages (see [Deleting Documents](#deleting-documents)).
3. **Preserve non-status tags** when updating task status. Never remove tags outside the `status:` prefix group.
4. **Content is literal Markdown.** When creating task descriptions, comments, document pages or markers, use literal newlines and special characters — do not escape them.

## Tool Mapping

| Generic Operation | ClickUp MCP Tool |
|---|---|
| Retrieve an issue | `clickup_get_task({ task_id, include: ["description"] })` (the default truncates descriptions at 10,000 characters) plus `clickup_get_task_comments({ task_id })` (paged) and the attached/linked document references found in marker comments |
| Retrieve an issue with relations | `clickup_get_task({ task_id, include: ["subtasks"] })` — the response lists the task's sub-tasks; use the parent field/relations for the parent |
| Update an issue | `clickup_update_task({ task_id, ...fields })` |
| Overwrite issue description | `clickup_update_task({ task_id, markdown_description: "{content}" })` with the full new description |
| Update task tags | `clickup_add_tag_to_task({ task_id, tag_name })`, `clickup_remove_tag_from_task({ task_id, tag_name })` |
| Create a comment | `clickup_create_comment({ entity_id: "{task_id}", comment_text: "{content}" })` — use this tool, not the legacy `clickup_create_task_comment` alias |
| List task comments | `clickup_get_task_comments({ task_id })` (paged) |
| List documents for an issue | Read the task comments and collect every visible `workbench:doc:{document_id}` marker, then list each document's pages with `clickup_list_document_pages({ document_id })` so the result includes the document's outputs; `clickup_search` is a fallback only |
| Retrieve a document | `clickup_list_document_pages({ document_id })` then `clickup_get_document_pages({ document_id, page_ids: [...], content_format: "text/md" })` |
| Create a document (or add an output) | 1. Look for a `workbench:doc:{document_id}` marker in the task's comments. 2. If there isn't one, use `clickup_search` as a fallback and match on the task ID in the result; if it finds the document, post the missing marker comment. 3. If neither finds a document, create it with `clickup_create_document({ name, parent: { id: "{list_id}", type: "6" }, visibility: "PUBLIC", create_page: false })` in the task's list, attach it and post the marker comment. 4. Add the output as a new page with `clickup_create_document_page({ document_id, name, content })` |
| Attach a document to a task | `clickup_execute_operator({ model: "doc", operator: "update", parameters: { doc_id: "{document_id}" }, body: { parent: { id: "{built-in task ID}", type: 1 } } })` |
| Record a document on a task | `clickup_create_comment({ entity_id: "{task_id}", comment_text })` with a link and the visible marker `workbench:doc:{document_id}` |
| Add a document page | `clickup_create_document_page({ document_id, name, content })` |
| List document pages | `clickup_list_document_pages({ document_id })` |
| Delete a document/page (`/revert`) | `clickup_execute_operator({ model: "page", operator: "archive", parameters: { doc_id: "{document_id}", page_id: "{page_id}" }, body: { archived: true } })` (see [Deleting Documents](#deleting-documents)) |
| Create a sub-task | `clickup_create_task({ name, list_id, parent: "{parent_task_id}" })` |
| List sub-tasks | `clickup_get_task({ task_id, include: ["subtasks"] })` — the response includes `subtasks`; do not use `clickup_filter_tasks` as a primary path |
| Create a space tag | `clickup_create_space_tag({ space_id, name })` |
| Search | `clickup_search` only as a fallback for document discovery |

**Workspace selection**: Every ClickUp tool accepts an optional `workspace_id`. When the user belongs to more than one workspace, pass the user's workspace ID on calls; if the server lists workspace choices, ask the user and reuse the chosen workspace ID for the rest of the task.

**Operators and parameters**: Use `clickup_get_operators` with `model_operators: ["doc.update", "page.archive"]` to confirm the enabled operators and their parameters and request bodies for any tool or operator whose arguments are not shown here.

## Task ID Resolution

Apply this single rule to every ClickUp task lookup — get, update, comment, tag, sub-task and document attach:

1. Try the task ID exactly as supplied.
2. If the tool returns a not-found-type failure, retry once with the alternate casing: uppercase the ID if it contains lowercase letters, or lowercase it if it contains uppercase letters.
3. If both attempts fail, stop with an actionable not-found error naming the task ID and both forms tried.
4. After a successful lookup, use the corrected task ID form everywhere — document names, page names, local files and the commit trailer: use the task's `custom_id` when it has one, otherwise its built-in `id` exactly as ClickUp returns it. Do not reuse the casing supplied to the command once it differs.

Custom task IDs (for example `WB-1`) are uppercase-safe and fail in lowercase; built-in ClickUp IDs are lowercase and fail when uppercased. Some command wrappers normalise issue IDs to uppercase while others pass them unchanged — this skill absorbs the casing retry, and generic command wrappers and branch-name parsing stay unchanged.

## Retrieving Issue Content

A "retrieve issue" operation returns the task description, its comments, and references to attached or linked documents.

- **Task fields used**: `name` (title), `description`, `tags`, `id` (built-in task ID), `custom_id`, `list.id`, `space.id` and the task URL. Take the `list.id`, `space.id` and built-in `id` from the `clickup_get_task` response rather than assuming a form from the supplied identifier. Always pass `include: ["description"]` so long descriptions are not truncated at 10,000 characters.
- **Comments**: read with `clickup_get_task_comments`, paged. For general context, cap reading at 100 comments and note when the cap is hit so large tasks cannot flood context. When locating `workbench:doc:` markers, read all of the task's comments (no cap) and collect every marker before choosing a document; do not stop at the first marker.
- **Document references**: `workbench:doc:{document_id}` markers in comments identify Workbench documents; human comments may also link other ClickUp documents.
- **Document pages**: list pages with `clickup_list_document_pages` first, then fetch only the needed page IDs with `clickup_get_document_pages` using `content_format: "text/md"`. For each page type, select the latest page: the one with the highest `(part N)` (a page without a part number is part 1); for `Review:` and `Implementation Report:` pages, use the newest `date_created` (returned by `clickup_get_document_pages`, not `clickup_list_document_pages`) because agent and manual review rounds are numbered separately. Do not load every page into context.
- Original requirement context may live in the task description, its comments, attached or linked documents, or document pages.

## Status Management

### Status Values

The status lifecycle follows this order:

```
status:open → status:researched → status:planned → status:implemented → status:reviewed
status:decomposed (terminal — epic has been split; workflow does not continue on this issue)
status:needs-revision (set by the orchestrator when a review requests changes; valid at any point in the flow)
```

These are the default workflow statuses. Status is tracked with tags named `status:{value}`. The allowed set is computed dynamically from the resolved `workflow`: the flow's statuses plus `needs-revision` and `decomposed`. Do not hard-code the default list; the guard and preservation protocols validate against the resolved set.

ClickUp stores tag names in lowercase, so compare tag and status names case-insensitively (`status:planned` and `Status:Planned` are the same tag; `Epic` is stored as `epic`). Create tags with lowercase names.

Never read or modify ClickUp's native status field, native priority, or time estimate. Do not use `priority:*` or `estimate:*` tags.

### Status Guard

Before performing a workflow operation, verify the task has the expected status:

1. Retrieve the task: `clickup_get_task` (resolve the task ID first).
2. Inspect the task `tags[]` for tag names matching `/^status:/i` — extract the portion after `status:` and compare case-insensitively.
3. Validate:
   - Zero `status:` tags (`none`) → valid start state
   - Exactly one allowed value (from the resolved workflow's statuses plus `needs-revision` and `decomposed`) → valid
   - Multiple `status:` tags → **invalid — hard stop**
   - A `status:` value outside the allowed set → **invalid — hard stop**
4. On validation failure, stop immediately with:

```text
Status-ticket validation failed
- Found: <values from status: tags>
- Allowed: <the resolved workflow's statuses plus needs-revision and decomposed>
- Reason: multiple values | invalid value
- Remediation: keep exactly one status: tag with an allowed value, or remove all status: tags to reset to start state
```

With the default flow the Allowed line is `open, researched, planned, implemented, reviewed, needs-revision, decomposed`.

5. If the `status:` tag value does not match the expected value (but is valid), surface a warning:
   > "The `status:` tag is currently `{status}`, not `{expected}`. {Operation} is intended to run after {previous step}. Do you want to proceed anyway?"
6. Wait for explicit confirmation before continuing if the status is valid-but-not-expected.
7. **Explicitly ignore** ClickUp's native status field (and native priority/time estimate) — the status guard inspects only `status:` tags.

**Exception for `/revert`**: the valid-but-unexpected status warning (step 5) is satisfied for `/revert` by the explicit revert plan and confirmation. The guard must not block an intentional backward revert.

### Tag Preservation Protocol

When updating the task status:

1. Resolve the task and fetch its tags with `clickup_get_task`.
2. Validate current `status:` state using the same Status Guard model:
   - `none` is valid
   - one allowed value is valid
   - multiple values or invalid values must stop immediately
3. On malformed pre-state, fail immediately and do not modify any tag:

```text
Status-ticket validation failed
- Found: <values from status: tags>
- Allowed: <the resolved workflow's statuses plus needs-revision and decomposed>
- Reason: multiple values | invalid value
- Remediation: keep exactly one status: tag with an allowed value, or remove all status: tags to reset to start state
```

4. Confirm the new status is allowed by the resolved workflow.
5. **Assign first**: `clickup_add_tag_to_task({ task_id, tag_name: "status:{new_status}" })`.
6. If and only if the error is `The tag "…" does not exist in the space.`, create the tag in the task's space with `clickup_create_space_tag({ space_id: "{space.id}", name: "status:{new_status}" })` and assign it once more with `clickup_add_tag_to_task`. Stop on any other error.
7. **Only after assignment succeeds**, remove the old status tag(s) with `clickup_remove_tag_from_task({ task_id, tag_name: "{old_tag_name}" })`, using each old tag's exact stored name. Preserve every non-status tag.

Assigning before removing is deliberate: if a run stops between the two calls, two status tags remain and the status guard stops the next run; removing first could leave none, which looks like a valid start state. Tags belong to a space, so each status tag is created once per space on demand.

**Example**: Task has tags `["status:researched", "Improvement"]`. Setting status to `"planned"`:
- Validate `status:researched` is allowed
- Add `status:planned` with `clickup_add_tag_to_task`
- If it is missing in the space, create `status:planned` in the task's space and add it again
- After assignment succeeds, remove `status:researched` with `clickup_remove_tag_from_task`
- Keep `"Improvement"` untouched

### Removing Status (original state)

To remove the status entirely (returning the task to the original state before any workflow step):

1. Retrieve the task and validate the current `status:` state with the same Status Guard model (malformed pre-state stops with the status-validation error and modifies nothing).
2. Remove every tag whose name matches `/^status:/i` with `clickup_remove_tag_from_task({ task_id, tag_name })` using its exact stored name.
3. Add no status tag and skip `clickup_create_space_tag` (nothing is applied). Preserve every non-status tag.

### Epic Tag And Decomposed Status

`Epic` is a **type tag** stored lowercase (`epic`), NOT a `status:` tag. It is a permanent marker of the task's nature as an epic — status transitions never remove it. Do not add it to any status removal list.

`status:decomposed` is a **status tag** — it is the terminal state of a decomposed epic. Once a task reaches `status:decomposed`, no further workflow steps apply.

**Ensuring tags exist**: `status:decomposed` is applied through the [Tag Preservation Protocol](#tag-preservation-protocol), which creates the tag on demand if it is missing. Before applying the `epic` type tag, ensure it exists in the task's space with `clickup_create_space_tag({ space_id: "{space.id}", name: "epic" })`; `clickup_create_space_tag` is a no-op when the tag already exists.

**Sub-task creation pattern**: When creating sub-tasks during decomposition, sub-tasks start with **no** `status:` tag — the user begins the workflow on each individually.

## Document Operations

**Rule:** When an agent or the orchestrator is told to create a new PM document, add a new page to the task's document instead. This includes `Implementation Report:` and `Review:` outputs — never create a separate PM document for a task output.

### Document Marker Format

Documents are discovered through a comment on the task containing a visible marker:

```
workbench:doc:{document_id}
```

The document ID must appear in the visible comment text because comment reads drop link URLs and `clickup_get_task` does not show attached documents. The marker comment is the primary discovery mechanism.

### Creating Documents

One document per task, named `Workbench: {task_id} - {task title}`. Every step output is added to that document as a new page — never create a second document for a task.

1. Look for a `workbench:doc:{document_id}` marker in the task's comments (see [Fetching Documents](#fetching-documents)). If found, skip to step 4.
2. If there is no marker, use `clickup_search` as a fallback and match on the task ID in the result. If this finds the document, post the missing marker comment and continue from step 4.
3. If neither finds a document, create it in the task's list, attach it, and record it on the task:
   1. Create the document in the task's list:
      `clickup_create_document({ name: "Workbench: {task_id} - {task title}", parent: { id: "{list_id}", type: "6" }, visibility: "PUBLIC", create_page: false })`
      Use the task's `list.id` from `clickup_get_task`.
   2. Attach it to the task with `clickup_execute_operator`:
      `clickup_execute_operator({ model: "doc", operator: "update", parameters: { doc_id: "{document_id}" }, body: { parent: { id: "{built-in task ID}", type: 1 } } })`.
      Use the task's built-in `id` from `clickup_get_task`, not its custom ID.
   3. Record it on the task with `clickup_create_comment({ entity_id: "{task_id}", comment_text })` containing a link to the document and the visible marker `workbench:doc:{document_id}`.
4. Add the step output as a new page with `clickup_create_document_page({ document_id, name, content })` using the page name from [Page Names](#page-names).

### Page Names

One page per step output using the existing prefixes:

| Type | Page name |
|---|---|
| Ticket | `Ticket: {task_id} - {subject}` |
| Research | `Research: {task_id} - {topic}` |
| Plan | `Plan: {task_id} - {topic}` |
| Execution Notes | `Execution Notes: {task_id} - {topic}` |
| Implementation Report | `Implementation Report: {task_id} - YYYY-MM-DDTHH-MM-SSZ` |
| Review | `Review: {task_id} - {step} (round N)` or `(manual round N)` |
| Original PRD | `Original PRD: {task_id}` |

The page name must be the full output title, including the prefix and task ID. Follow-ups and multi-part outputs use `(part N)` (for example `Research: {task_id} - {topic} (part 2)`). Later steps find outputs by these prefixes. Never edit an earlier page — add a new page.

### Adding Pages and Failures

- Add a page with `clickup_create_document_page({ document_id, name, content })`. Content is literal Markdown; tables, code blocks and checkboxes read back intact.
- On a 502, the page may not have been saved: call `clickup_list_document_pages({ document_id })` before retrying so a partial save does not create a duplicate.
- Do not use `clickup_update_document_page`; pages are append-only.
- ClickUp can restart numbered lists after a heading or table. When requirements refer to each other, use explicit IDs such as S1 instead of list numbers.

### Fetching Documents

1. Read all of the task's comments (`clickup_get_task_comments`, paged) and collect every comment containing `workbench:doc:{document_id}` before choosing a document. Do not stop at the first marker — duplicate document markers may exist.
2. Duplicate markers: if a task has two marker comments with different document IDs, write new pages to the oldest document and read existing pages from both.
3. `clickup_search` is a laggy fallback only when the marker cannot be found in comments; match search results on the task ID in the result.
4. For each document, list pages with `clickup_list_document_pages({ document_id })`, then read only the needed page IDs with `clickup_get_document_pages({ document_id, page_ids: [...], content_format: "text/md" })`. Select the latest page per type: the one with the highest `(part N)` (a page without a part number is part 1); for `Review:` and `Implementation Report:` pages, use the newest `date_created` returned by `clickup_get_document_pages` because agent and manual review rounds are numbered separately. Never dump every page into one context.

### Deleting Documents

Deletion is the explicit `/revert` exception to the append-only rule. The MCP has no page delete, so deletion means **archiving the page** with `clickup_execute_operator({ model: "page", operator: "archive", parameters: { doc_id: "{document_id}", page_id: "{page_id}" }, body: { archived: true } })`. The unit of deletion is the page, not the task document container.

1. List the document's pages with `clickup_list_document_pages({ document_id })`.
2. Select only workbench output pages whose names match the reverted prefixes (including `(part N)` and `(round N)` variants). Never archive:
   - `Original PRD:` pages;
   - human content;
   - dependency markers or human comments.
3. Archive each selected page with the `clickup_execute_operator` call above. Archived pages leave `clickup_list_document_pages`, can be restored in ClickUp, and can still be read by ID.
4. Treat a page absent from `clickup_list_document_pages` as already archived and continue.

## Sub-tasks and Decomposition Protocol

- **Create a sub-task**: `clickup_create_task({ name, list_id, parent: "{parent_task_id}", markdown_description })`, passing the original task's ID as `parent` (use `markdown_description` if a sub-task description is needed). Sub-tasks start with no `status:` tag; the user runs the workflow on each individually.
- **List sub-tasks**: use `clickup_get_task({ task_id, include: ["subtasks"] })`; the response contains a `subtasks` array.
- **Decomposition**:
  1. Preserve the original task description as an `Original PRD: {task_id}` page before overwriting it; fetch the full description with `clickup_get_task({ task_id, include: ["description"] })` first so the saved copy is complete, and never archive that page.
  2. Overwrite the task description with the epic template using `clickup_update_task({ task_id, markdown_description })`.
  3. Set `status:decomposed` through the [Tag Preservation Protocol](#tag-preservation-protocol) so the new tag is assigned, created in the task's space only if missing, and the old status tag is then removed. Add the `epic` type tag separately with `clickup_create_space_tag` (if missing) and `clickup_add_tag_to_task`. `Epic` is a type tag and is never removed by status transitions.
  4. Create the sub-tasks with `parent` set to the original task ID, list them, and terminate. `status:decomposed` is terminal — no further workflow steps apply.

## Dependencies — Not Supported

Dependency/blocking relations are not supported in this version of the ClickUp skill. The Tool Mapping has no dependency operation. When a dependency operation is requested, stop before making any change and report that dependency/blocking relations are not supported for ClickUp. Do not fake dependency markers, silently omit the operation, or invent tools.

## Issue References

### Task URL

Format: `https://app.clickup.com/t/{task_id}` — used for both custom and built-in task IDs. Use this format when referencing tasks in documents or plans.

### Commit Trailer

Format: `Delivers #{task_id}`

Example:

```
Delivers #WB-1
```

Use the canonical task ID form from [Task ID Resolution](#task-id-resolution): the task's `custom_id` when it has one, otherwise its built-in `id` as ClickUp returns it. If the ID is not already in that form (for example a command wrapper uppercased it), look up the task first and use the returned `custom_id` or `id` — do not write the uppercased form into the trailer.

ClickUp's GitHub integration links commits that mention the task ID in this form once the space is connected to the repository. Include this trailer on the first commit only when an issue ID is associated with the changes.

### Task ID in Branch Names

No ClickUp-specific branch parsing is performed; generic command wrappers and branch-name handling stay unchanged. The casing differences introduced by command wrappers are absorbed by [Task ID Resolution](#task-id-resolution). Workflow branches use the Branch Naming rule in `.workbench/workflow/skills/implement/SKILL.md` with the canonical task ID.

### Pull Request References

ClickUp tasks are referenced in pull requests as `Issue: {task_id}` (plus the task URL when available). Never use GitHub closing keywords such as `Closes` for ClickUp tasks; commit trailers stay `Delivers #{task_id}`.

## Startup and Errors

- **Startup**: no command checks; operations rely on the ClickUp MCP connection being authenticated. Authentication and workspace selection are handled by the harness MCP setup.
- **Workspace**: pass `workspace_id` when the user belongs to multiple workspaces; ask the user when the server lists workspace choices and reuse the chosen workspace ID.
- **Missing tools are blockers**: if a required ClickUp tool — particularly `clickup_execute_operator` for document attachment and page archiving — is missing in a harness, report a blocker naming the missing tool and stop. Do not invent alternative paths.
- **Errors**: surface ClickUp MCP error messages actionably; never fail silently.
