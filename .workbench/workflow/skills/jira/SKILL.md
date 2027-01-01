---
name: jira
description: Jira Cloud project management integration using Atlassian's MCP server. Provides tool mappings, status protocols, attachment-based document operations, and workflow patterns for Jira. Load this skill when the configured project management tool is 'jira'.
---

# Jira Cloud Project Management Skill

All project management operations use Atlassian's MCP server at `https://mcp.atlassian.com/v2/mcp`. This skill maps generic operations to Jira-specific operations and defines protocol patterns for common workflows.

## Critical Rules

1. **The PM tool is the sole source of truth.** The Jira issue's fields, comments and attachments are the inputs. Do not read local `thoughts/` files as inputs — they are convenience copies only.
2. **Never replace or update an existing attachment.** Revisions always add a new attachment file. The only exception is `/revert`, which may delete attachments (see [Deleting Documents](#deleting-documents)).
3. **Preserve non-status labels** when updating issue status. Editing labels in Jira replaces the whole list, so always read the current labels and write back every label that is not a `status:` label.
4. **Content is literal Markdown.** When creating attachments or updating descriptions, use literal newlines and special characters — do not escape them.

## Tool Mapping

Atlassian's MCP server exposes some tools directly (primary tools such as `getJiraIssue`, `editJiraIssue`, `createJiraIssue`, `searchJiraIssuesUsingJql` and `getAccessibleAtlassianResources`) and the rest as **deferred catalog tools**. For any operation:

1. If the harness exposes the tool directly, call it directly with the exact tool name and arguments.
2. If it is not exposed directly, use `discover` to find the operation in the deferred tool catalog and confirm its exact name, arguments and runner.
3. Run a deferred operation through the matching runner: `executeRead` for reads and downloads, `executeWrite` for edits and uploads, `executeDestructive` for deletions.
4. The exact catalog names and runner assignment may vary by harness and server version; always confirm deferred operations through `discover` rather than assuming. Report a blocker only when both a direct call and `discover` fail.

| Generic Operation | Jira MCP Operation |
|---|---|
| Retrieve an issue | `getJiraIssue` with `cloudId` and the issue key; request `summary`, `description`, `labels`, `issuetype`, `parent`, `project`, `status` (read-only) and `attachment` fields — `getJiraIssue({ cloudId, issueIdOrKey, fields })` — plus `listJiraIssueComments({ cloudId, issueIdOrKey })` (paged) |
| List issue comments | `listJiraIssueComments({ cloudId, issueIdOrKey })` — read every page until `isLast` is true |
| Retrieve an issue with relations | `getJiraIssue` with `cloudId` including `parent` and `issuetype`; select parent/children using JQL with `searchJiraIssuesUsingJql` and `cloudId` (for example `searchJiraIssuesUsingJql({ cloudId, jql: "parent = {key}" })`) |
| Update an issue | `editJiraIssue` with `cloudId` |
| Overwrite issue description | `editJiraIssue` with `cloudId` and the full new description |
| Update issue labels | `editJiraIssue` with `cloudId` and the **complete** new labels list — Jira replaces the whole list, so include every preserved label |
| List documents for an issue | `getJiraIssue({ cloudId, issueIdOrKey, fields: ["attachment"] })` — the response lists the issue's attachments |
| Retrieve a document | Download the attachment with `downloadJiraIssueAttachment({ cloudId, attachmentId })` (deferred; confirm via `discover`), then read the downloaded Markdown file (see [Fetching Documents](#fetching-documents)) |
| Create a document | Upload the Markdown file with the two-call `uploadAttachmentToJiraIssue` flow using `cloudId` (deferred; confirm via `discover`, see [Creating Documents](#creating-documents)) |
| Delete a document (`/revert`) | Deferred `deleteJiraIssueAttachment({ cloudId, attachmentId })` (runner likely `executeDestructive`; confirm via `discover`) — see [Deleting Documents](#deleting-documents) |
| Create a sub-issue/child | `createJiraIssue` with `cloudId` and fields including the child issue type and the parent link to the epic key (confirm the exact parent field via `discover` when it is not exposed directly) |
| List sub-issues | `searchJiraIssuesUsingJql` with `cloudId` and `parent = {key}` (or the relationship returned by `getJiraIssue`) |
| List project issue types | Deferred project metadata operation `listJiraProjectIssueTypesMetadata` with `cloudId` (confirm exact name via `discover`) |
| Resolve site/cloudId | `getAccessibleAtlassianResources` to map the site to its `cloudId` |
| Create a label | Not required — Jira creates labels implicitly when added to an issue (see [Ensure-Label-Exists](#ensure-label-exists)) |

**Tool invocation shape**: call a tool directly when it is exposed. For a deferred operation, first call `discover` with the operation or intent, read the returned schema, then invoke the returned tool through `executeRead`, `executeWrite` or `executeDestructive` with the confirmed arguments. Never guess a deferred tool name or runner — confirm it through `discover`. Report a blocker only when both the direct call and `discover` fail; name the missing operation.

## Issue ID and Site Resolution

### Canonical Issue ID

Accept either a ticket key (`PROJ-123`) or a full ticket URL (`https://{site}.atlassian.net/browse/PROJ-123...`). Parse URLs case-insensitively because command wrappers may pass the URL through unchanged or uppercased.

- A full URL supplies the site (the host, `{site}.atlassian.net`) and the ticket key.
- The **canonical issue ID** is the uppercase ticket key (`PROJ-123`).
- Use the canonical key everywhere an issue ID appears: attachment file names, local paths, branch names, commit trailers and pull request references. Never use a full URL in those places.

### PM Context

The Jira skill defines these optional PM context values:

- `Jira site: {site}` — the selected Jira Cloud site.
- `Jira cloudId: {cloudId}` — the cloud ID of that site.

Resolve both once per command or `/implement` run in [Site Selection](#site-selection) and include them in every spawned agent prompt alongside the canonical issue key. An explicit site or `cloudId` supplied by the user or a parent prompt takes priority over the cache. Committer-lite mode skips PM context resolution because the commit trailer needs only the key.

### Site Selection

Resolve the Jira site and its `cloudId` once at the start of the command or `/implement` run; these are the Jira skill's PM context values. Pass both explicitly in every spawned agent's prompt alongside the canonical issue key (`Jira site: {site}`, `Jira cloudId: {cloudId}`). An explicit site takes priority over the cache. An agent that receives `Jira site: {site}` and `Jira cloudId: {cloudId}` in its prompt uses them directly and does not read the cache.

1. **Full URL given**: use the site from the URL and resolve its `cloudId`. No site selection or cache is needed beyond that.
2. **Explicit site in the prompt**: use the supplied site and `cloudId` directly; ignore the cache.
3. **Key only, single-site account**: use the account's only site and resolve its `cloudId`.
4. **Key only, several sites**: ask once which site to use and reuse the answer for the current command or `/implement` run. Cache the chosen site and its `cloudId` in a short-lived per-worktree cache under the worktree's git directory (for example `<git-dir>/workbench-jira-site.json`, 30-minute TTL, storing `site` and `cloudId`). Use `git rev-parse --git-dir` (not `--git-common-dir`) so concurrent worktrees do not share one cache file. When the cache is missing or expired, ask again. A later run may ask again. No setting is added. Once resolved, pass the site and `cloudId` in every spawned agent prompt so a long `/implement` run does not depend on the cache staying alive.
5. Resolve `cloudId` from the selected site (accessible resources) before the first Jira call when it was not supplied. Pass `cloudId` to every site-specific operation — `getJiraIssue`, `listJiraIssueComments`, `editJiraIssue`, `createJiraIssue`, `searchJiraIssuesUsingJql`, project issue-type metadata and every attachment operation (upload, download, delete). The accessible-resources lookup that resolves `cloudId` is the only exception. Never call a site-specific Jira operation without `cloudId`.

### Repo Resolution

Jira has no `owner/repo`. Repository resolution is **not applicable**; the equivalent is the site/project resolution above. Project key comes from the ticket key (`PROJ-123` → project `PROJ`).

## Retrieving Issue Content

A "retrieve issue" operation returns the issue's summary, description, comments, labels, issue type, parent, project, Jira status and attachments.

- **Issue fields used**: `summary` (title), `description`, `labels`, `issuetype` (issue type, including `Epic`), `parent` (for child issues), `project` (project key and ID), `status` (read-only if present) and `attachment`.
- **Comments**: read them with `listJiraIssueComments({ cloudId, issueIdOrKey })`, reading every page until `isLast` is true. Comments are an input alongside the description and attachments; requirements may live only in comments.
- **Jira's own status is ignored** for workflow state — Workbench tracks status with `status:` labels. Never read Jira's status field to decide workflow state and never change it.
- **Attachments**: list them with `getJiraIssue({ cloudId, issueIdOrKey, fields: ["attachment"] })`. Attachments are the Workbench documents. Select the latest of each type as described in [Fetching Documents](#fetching-documents). Do not dump every attachment into context.
- Original requirement context may live in the issue description, its comments or its attachments.

## Status Management

### Status Values

The status lifecycle follows this order:

```
status:open → status:researched → status:planned → status:implemented → status:reviewed
status:decomposed (terminal — epic has been split; workflow does not continue on this issue)
status:needs-revision (set by the orchestrator when a review requests changes; valid at any point in the flow)
```

These are the default workflow statuses. Status is tracked with labels named `status:{value}`. The allowed set is computed dynamically from the resolved `workflow`: the flow's statuses plus `needs-revision` and `decomposed`. Do not hard-code the default list; the guard and preservation protocols validate against the resolved set.

Compare `status:` labels case-insensitively (`status:planned` and `Status:Planned` are the same status), and write lowercase names.

Never read or modify Jira's own status field or Jira workflow transitions. Do not use `priority:*` or `estimate:*` labels.

### Status Guard

Before performing a workflow operation, verify the issue has the expected status:

1. Retrieve the issue and resolve the issue ID/site first.
2. Inspect the issue `labels[]` for entries matching `/^status:/i` — extract the portion after `status:` and compare case-insensitively.
3. Validate:
   - Zero `status:` labels (`none`) → valid start state
   - Exactly one allowed value (from the resolved workflow's statuses plus `needs-revision` and `decomposed`) → valid
   - Multiple `status:` labels → **invalid — hard stop**
   - A `status:` value outside the allowed set → **invalid — hard stop**
4. On validation failure, stop immediately with:

```text
Status-ticket validation failed
- Found: <values from status: labels>
- Allowed: <the resolved workflow's statuses plus needs-revision and decomposed>
- Reason: multiple values | invalid value
- Remediation: keep exactly one status: label with an allowed value, or remove all status: labels to reset to start state
```

With the default flow the Allowed line is `open, researched, planned, implemented, reviewed, needs-revision, decomposed`.

5. If the `status:` label value does not match the expected value (but is valid), surface a warning:
   > "The `status:` label is currently `{status}`, not `{expected}`. {Operation} is intended to run after {previous step}. Do you want to proceed anyway?"
6. Wait for explicit confirmation before continuing if the status is valid-but-not-expected.
7. **Explicitly ignore** Jira's own status field — the status guard inspects only `status:` labels.

**Exception for `/revert`**: the valid-but-unexpected status warning (step 5) is satisfied for `/revert` by the explicit revert plan and confirmation. The guard must not block an intentional backward revert.

### Label Preservation Protocol

Editing labels in Jira replaces the whole list. Always read the current labels first and write back every preserved label together with the new status in one update.

When updating the issue status:

1. Resolve the issue and fetch its current labels with `getJiraIssue`, passing `cloudId`.
2. Validate current `status:` state using the same Status Guard model:
   - `none` is valid
   - one allowed value is valid
   - multiple values or invalid values must stop immediately
3. On malformed pre-state, fail immediately and do not modify any label:

```text
Status-ticket validation failed
- Found: <values from status: labels>
- Allowed: <the resolved workflow's statuses plus needs-revision and decomposed>
- Reason: multiple values | invalid value
- Remediation: keep exactly one status: label with an allowed value, or remove all status: labels to reset to start state
```

4. Confirm the new status is allowed by the resolved workflow.
5. Compute `preserved` = every current label whose name does not match `/^status:/i`.
6. Write the whole list in one `editJiraIssue({ cloudId, ... })` call: `[...preserved, "status:{new_status}"]`. Never send a partial label list and never drop a non-status label.
7. Treat the label-list update as atomic: it swaps the old status label(s) for the new one without an intermediate zero-status state. There is no separate ensure/create step because Jira creates labels implicitly (see [Ensure-Label-Exists](#ensure-label-exists)).

**Example**: Issue has labels `["status:researched", "Improvement"]`. Setting status to `"planned"`:
- Validate `status:researched` is allowed
- Keep `"Improvement"` (non-status label)
- Write the whole list `["Improvement", "status:planned"]` in one `editJiraIssue({ cloudId, ... })` call
- Never send `["status:planned"]` alone — that would drop `"Improvement"`

### Ensure-Label-Exists

Jira creates labels implicitly when they are added to an issue, so no separate label-creation call is required. The [Label Preservation Protocol](#label-preservation-protocol) write is the ensure step: the new `status:{value}` label is included in the whole-list update and exists after the update succeeds. Do not create labels in a separate step and never drop preserved labels while ensuring the status label.

### Removing Status (original state)

To remove the status entirely (returning the issue to the original state before any workflow step):

1. Retrieve the issue and validate the current `status:` state with the same Status Guard model (malformed pre-state stops with the status-validation error and modifies nothing).
2. Compute `preserved` = every current label whose name does not match `/^status:/i`.
3. Write `preserved` only (no `status:` label added) in one `editJiraIssue({ cloudId, ... })` call. Preserve every non-status label.

### Epic And Decomposed Status

Jira's **Epic issue type** is the epic marker. Use the native Epic issue type and **never add an `Epic` label**, including as a fallback. Status transitions never change the issue type and must never remove or add an issue type.

`status:decomposed` is a **status label** and the terminal state of a decomposed epic. Once an issue reaches `status:decomposed`, no further workflow steps apply.

**Child creation pattern**: When creating child tickets during decomposition, child tickets start with **no** `status:` label — the user begins the workflow on each individually.

## Document Operations

**Rule:** Each Workbench document is attached to the ticket as one Markdown file. Documents are never split, and existing attachments are never replaced. Follow-up documents are new attachment files with unique names. No summary comments are added to the ticket — attachments are the only document storage.

### Document File Names

Translate the generic document titles to dashed attachment filenames (a colon is not valid in Windows file names):

| Type | Attachment file name |
|---|---|
| Ticket | `Ticket - {key} - {subject}.md` |
| Research | `Research - {key} - {topic}.md` |
| Plan | `Plan - {key} - {topic}.md` |
| Execution Notes | `Execution Notes - {key}.md` and `Execution Notes - {key} (part N).md` |
| Implementation Report | `Implementation Report - {key} - YYYY-MM-DDTHH-MM-SSZ.md` |
| Review | `Review - {key} - {step} (round N).md` or `Review - {key} - {step} (manual round N).md` |
| Original PRD | `Original PRD - {key}.md` |

- Translate generic agent titles from `Prefix: {key} - ...` to `Prefix - {key} - ....md`. Titles without a topic translate to `Prefix - {key}.md` instead; Execution Notes are `Execution Notes - {key}.md` or `Execution Notes - {key} (part N).md`.
- Remove characters that are invalid in Windows file names from topics: `< > : " / \ | ? *`, control characters, and trailing dots or spaces. Replace them with a space or dash as appropriate and collapse repeated spaces.
- Names must be unique on the ticket because Jira accepts two attachments with the same name. Include `(part N)` for follow-up/split-output parts when the source title has one, and round numbers for `Review` files. For `Implementation Report` use the timestamp in the name.
- Before uploading, check the issue's existing attachments (`getJiraIssue({ cloudId, issueIdOrKey, fields: ["attachment"] })`) for the filename. If a collision remains, add a distinguishing suffix such as ` (2)` and recheck.
- Never overwrite or replace an existing attachment.

### Creating Documents

1. Create a unique per-invocation temporary directory in the OS temp directory in its own shell call and write the Markdown content to a file named with the attachment file name.
   - Keep the directory's literal path and pass it explicitly to later calls. Each shell call can start a new shell, so do not rely on a `trap` or `finally` set in the creating call and do not assign to `TMPDIR` or another system environment variable.
   - POSIX: `mktemp -d`.
   - Windows PowerShell: create a unique folder under `$env:TEMP`.
   - Delete the directory in an explicit final step on both success and failure (see [Temporary Files](#temporary-files)).
2. Call the deferred `uploadAttachmentToJiraIssue` through `executeWrite` (confirm the exact name and arguments via `discover`) with `{ cloudId, issueIdOrKey, filePath }`. The response returns an `uploadCommand` (a short-lived `curl` command targeting `https://mcp.atlassian.com/v2/upload/...`, which redirects to `api.media.atlassian.com`), plus `collection` and `fileName`.
3. Run the returned command. Keep `-L` so `curl` follows the redirect from `https://mcp.atlassian.com/v2/upload/...` to `api.media.atlassian.com`; do not reject a valid command because it targets `mcp.atlassian.com`. Use `curl` on POSIX and `curl.exe` on Windows PowerShell (because `curl` may be an alias for a different command). The response JSON contains the media `fileId` (often `data.id` or `id`).
4. Call `uploadAttachmentToJiraIssue` again with `{ cloudId, issueIdOrKey, fileId }` to attach the uploaded file to the ticket.
5. **Expiry and retry (D7)**: upload links work once and expire after about two minutes. On any non-2xx response from the media host, a missing file ID, or a phase-2 unknown-fileId failure, request a fresh upload link by repeating from step 2 and retry **once**. If the retry fails, stop and report the error actionably.
6. Never send file bytes through the model. In an explicit final step, delete the temporary directory after use on both success and failure (see [Temporary Files](#temporary-files)). If an earlier step fails, still run the explicit deletion step before reporting the failure.

### Fetching Documents

1. List the issue's attachments with `getJiraIssue({ cloudId, issueIdOrKey, fields: ["attachment"] })`. Each attachment includes its name, id and created date. Do not dump every attachment into context.
2. Filter attachments by the dashed prefix for the document type. Match the canonical uppercase key at a prefix boundary: `{Prefix} - {key}` followed by ` - `, ` (` or `.md`. For example `Plan - PROJ-123 - topic.md`, `Execution Notes - PROJ-123.md` and `Execution Notes - PROJ-123 (part 2).md` match, while `PROJ-12` does not match `PROJ-123`.
3. Select the latest attachment of each needed type:
   - Prefer the highest `(part N)` for multi-part follow-ups; a name without a part number is part 1.
   - For `Review` and `Implementation Report`, select the newest created date because agent and manual review round numbering are separate.
4. Download each needed attachment with the deferred `downloadJiraIssueAttachment({ cloudId, attachmentId })` through `executeRead` (confirm exact runner/arguments via `discover`). It returns a short-lived signed URL on `api.media.atlassian.com` and a local save command.
   - Fetch without an `Authorization` header (the URL is signed).
   - Pin the request host to `api.media.atlassian.com`; reject any other host.
5. Save the downloaded file into the per-invocation temporary directory, read the file, then delete the directory in an explicit final step on both success and failure (see [Temporary Files](#temporary-files)).

### Temporary Files

- Create a unique temporary directory per invocation in one shell call in the OS temp directory (`mktemp -d` on POSIX; a unique folder under `$env:TEMP` in PowerShell). Keep its literal path and pass it to later calls.
- Delete the directory in an explicit final step on both success and failure. Each shell call can start a new shell, so a `trap` or `finally` block from the creating call does not survive to the later upload or download calls. Do not set or override `TMPDIR` or another system environment variable.
- Never write temporary files into the repository or worktree, and never leave files behind after a failure.

### Deleting Documents

Deletion is the explicit `/revert` exception to the append-only rule. It is **conditionally supported** and depends on both an MCP capability and a Jira project permission.

1. List the issue's attachments with `getJiraIssue({ cloudId, issueIdOrKey, fields: ["attachment"] })`.
2. Select only Workbench-created attachments whose names match the reverted dashed prefixes (including `(part N)` and round variants), using the same `{Prefix} - {key}` boundary rule as [Fetching Documents](#fetching-documents) (` - `, ` (` or `.md`). Never delete:
   - `Original PRD - {key}.md` files;
   - attachments Workbench did not create (any filename that is not a Workbench document name for this issue);
   - human content or unrelated files.
3. **Permission (R2, R3)**: deletion requires two layers:
   - **MCP capability**: `deleteJiraIssueAttachment` belongs to the `delete_jira` permission group, which is disabled by default. An organisation admin must enable it, and the user must then reconnect their OAuth session. If `discover` shows the deletion tool is unavailable (group disabled), **stop before any change** and tell the user that deletion isn't available, that an organisation admin needs to enable it, and that they then need to reconnect. Make no document, label, branch, commit or local file changes.
   - **Jira project permission**: the underlying deletion needs the project permission "Delete own attachments" or "Delete all attachments" and returns a permission/403-style error otherwise. This cannot be confirmed up front, so **the first attachment deletion is the permission check**. Attempt it before any other change (including labels, branches, commits and local files). If it fails with a permission/403-style error, stop immediately with nothing else changed and tell the user which permission is missing.
4. If deletion is available, delete each selected attachment with the deferred `deleteJiraIssueAttachment({ cloudId, attachmentId })` through `executeDestructive` (confirm the runner and arguments via `discover`), passing the attachment and the resolved `cloudId`.
5. **Later failure (R4)**: if a deletion fails after the first succeeded, stop, report which attachments were and were not deleted, and leave the status label unchanged.
6. **No documents to delete (R5)**: if there are no attachments to delete, no permission is needed — do not attempt a deletion or probe permission.
7. Treat an attachment that is already absent as already deleted and continue.

## Decomposition Protocol

When the ticketer decomposes an epic into sub-issues:

1. **Use Jira's Epic issue type (E1)**. Never add an `Epic` label, including as a fallback.
2. **Convert an existing non-Epic ticket first (E2)**. Before any other decomposition change, check the issue type. If it is not `Epic`, try changing its issue type to `Epic` via `editJiraIssue` with `cloudId` (confirm the editable field and value via `discover`). If Jira refuses, stop with nothing else changed and ask the user to convert the ticket to Epic in Jira. Do not overwrite the description or apply labels on a refused conversion.
3. **Preserve the original description**. Before overwriting the description, fetch the full description and attach it as `Original PRD - {key}.md` using the two-call upload flow in [Creating Documents](#creating-documents). Never delete this file.
4. **Look up child ticket types (E3)**. List the project's available issue types with the project issue-type metadata operation (for example `listJiraProjectIssueTypesMetadata` with `cloudId`, confirmed via `discover` when deferred). Determine which issue types can be children of an Epic in this project instead of assuming `Sub-task`. If more than one candidate child type exists, ask the user which one to use.
5. **Overwrite the description** with the epic template using `editJiraIssue` with `cloudId`.

   ```markdown
   ## Purpose
   {brief description of the epic's goal}

   ## Scope
   {boundaries — what's in and what's out}

   ## Sub-Issues

   | # | Issue | Depends On |
   |---|-------|-----------|
   | 1 | {title} | — |
   | 2 | {title} | #1 |
   | ... | ... | ... |

   ## Implementation Order
   {recommended sequence}

   ## Notes
   {additional context}
   ```

6. **Set `status:decomposed`** through the [Label Preservation Protocol](#label-preservation-protocol). `status:decomposed` is terminal — no further workflow steps apply.
7. **Create child tickets (E4)**. For each child, create a Jira issue with `createJiraIssue` with `cloudId` using the looked-up child issue type and linking it to the epic parent (`parent` field; confirm the exact field via `discover`). Child tickets must start with **no** `status:` label — the user begins the workflow on each individually. Do not add an `Epic` label or copy the parent's status label to children.
8. **List the children** (`searchJiraIssuesUsingJql` with `cloudId` and `parent = {key}` or the created issue keys), report them, and terminate.

## Dependencies — Not Supported

Dependency/blocking relations are not supported in this version of the Jira skill. The Tool Mapping has no dependency operation. When a dependency operation is requested, stop before making any change and report that dependency/blocking relations are not supported for Jira. Do not fake dependency markers, silently omit the operation, or invent tools.

## Issue References

### Issue URL

Format: `https://{site}.atlassian.net/browse/{key}`

Use this format when referencing issues in documents or plans. The site comes from [Issue ID and Site Resolution](#issue-id-and-site-resolution).

### Commit Trailer

Format: `Delivers {key}`

Example:

```
Delivers PROJ-123
```

Use the canonical uppercase ticket key. Include this trailer on the first commit only when an issue ID is associated with the changes.

### Issue ID in Branch Names

Workflow branches use the Branch Naming rule in `.workbench/workflow/skills/implement/SKILL.md` with the canonical ticket key, for example `feature/PROJ-123-slug`. A full Jira URL is resolved to its key before the branch name is built; never put the URL in a branch name.

### Pull Request References

Jira issues are referenced in pull requests as `Issue: {key}` (plus the issue URL when available), for example `Issue: PROJ-123`. Never use GitHub closing keywords such as `Closes` for Jira issues; commit trailers stay `Delivers {key}`.

## Startup and Errors

- **Startup**: no command checks; operations rely on the Atlassian MCP connection being authenticated through the harness. Sign-in is handled by the harness MCP setup (`opencode mcp auth jira` / `/mcp` for Claude Code). No Jira token is stored in `.workbench/settings.yml`.
- **Site selection**: resolve the site and `cloudId` once per command or `/implement` run and pass them in every spawned agent prompt alongside the canonical key (`Jira site: {site}`, `Jira cloudId: {cloudId}`). An explicit site from a URL, user answer or prompt takes priority over the cache. A key-only lookup on an account with several sites asks once per command or `/implement` run; the short-lived per-worktree cache under the git directory supports reuse without sharing across worktrees.
- **Missing tools are blockers**: if a required Jira MCP operation — especially the attachment upload/download/deletion operations or issue/project metadata — is not exposed directly and cannot be found with `discover`, report a blocker naming the missing operation and stop. Do not invent alternative paths.
- **Errors**: surface Jira MCP error messages actionably; never fail silently.
- **Platform commands**:
  - Windows PowerShell uses `curl.exe` for the upload command because `curl` may be an alias for a different command. Check `$LASTEXITCODE` after native commands, create temporary folders under `$env:TEMP`, and delete them in an explicit final step on success and failure (PowerShell 5.1 does not support `&&`; do not rely on a `finally` block in the creating call).
  - macOS and Linux use `curl` and `mktemp -d`, keeping the literal directory path and deleting it in an explicit final step on success and failure rather than a `trap` in the creating call. Temporary files are always deleted on success and failure.
