# GitHub Pull Request Operations

GitHub API mechanics for the pull request commands. The command flows live in the skills that load this reference, and target repository and pull request resolution live in `.workbench/workflow/skills/github-pull-requests/SKILL.md`; this reference covers the `gh` calls the flows need. In the examples, `{marker}` stands for the hidden marker the calling command puts on its reviews or replies.

Review comments and threads are hosted on GitHub. On Windows PowerShell, use the forms in [windows.md](windows.md) for GraphQL, JSON body files and multi-line text.

## Pull request lookup

All lookups take `{owner}/{repo}`. Replace `{o}`/`{r}` with the resolved target repository's owner and repo, and `<path>` with its local path. Resolve the target repository first, as described under "Target repository" in `.workbench/workflow/skills/github-pull-requests/SKILL.md`.

### Typed number: pull request or issue

First try the number as a pull request:

```bash
gh pr view {n} --repo {o}/{r} --json number,title,url,state,headRefName,headRefOid,baseRefName,isDraft
```

If that fails because the number is an issue, find the pull requests linked to the issue and keep the open ones:

```bash
gh api graphql -f query='query { repository(owner:"{o}", name:"{r}") { issue(number:{n}) { closedByPullRequestsReferences(first: 10, includeClosedPrs: true) { nodes { number title url state headRefName headRefOid baseRefName isDraft } } } } }'
```

Filter `nodes` with `state == "OPEN"`. This covers closing keywords and manually linked pull requests.

### Issue in the conversation

Use the same linked-pull-request query for the issue number from the conversation, and keep the open pull requests.

### Open pull request for the current branch

Read the current branch in the target repository with `git -C <path> branch --show-current`, then:

```bash
gh pr list --repo {o}/{r} --head "{branch}" --state open --json number,title,url,headRefName,headRefOid,baseRefName
```

### Pull request details for naming

Before starting a flow, name the chosen pull request with:

```bash
gh pr view {n} --repo {o}/{r} --json number,title,url,state,headRefName,headRefOid,baseRefName,isDraft
```

## Review threads

List all review threads for the pull request. Paginate with `$endCursor` and the `pageInfo` fields because GitHub has no server-side unresolved filter — filter `isResolved == false` on the client:

```bash
gh api graphql --paginate -f query='query($owner: String!, $name: String!, $number: Int!, $endCursor: String) { repository(owner: $owner, name: $name) { pullRequest(number: $number) { reviewThreads(first: 100, after: $endCursor) { pageInfo { hasNextPage endCursor } nodes { id isResolved isOutdated path line originalLine comments(first: 100) { nodes { id fullDatabaseId databaseId body author { login } createdAt replyTo { id } } } } } } } }' -f owner={o} -f name={r} -F number={n}
```

Key fields:

- `id` — the thread node ID (`PRRT_...`), used by `resolveReviewThread`.
- `path`, `line`, `originalLine`, `isOutdated` — where the thread sits in the diff. `line` is `null` on outdated threads; fall back to `originalLine`.
- `isResolved` — filter to `false` for open threads.
- `comments.nodes` — the root comment first, then replies. `body` is the comment text, `author.login` the author, `replyTo.id` points at the comment being replied to.
- `fullDatabaseId` — the integer REST comment id for the root comment; use it when replying to the thread. Do not use the `PRRC_...` node id for the REST reply endpoint.

Threads include comments from every author, not only comments posted by Workbench.

## Reviews and markers

List the pull request's reviews, newest first:

```bash
gh api repos/{o}/{r}/pulls/{n}/reviews --paginate
```

Each review has `id`, `body`, `state`, `submitted_at`, `commit_id`, `user.login`. Then:

- Ignore reviews whose `state` is `PENDING` or whose `submitted_at` is `null`.
- A marked review is one whose `body` contains the calling command's review marker.
- The latest marked review is the one with the newest `submitted_at`; break a tie on `submitted_at` by the highest numeric `id`.
- Its `commit_id` is the recorded commit. `commit_id` is `null` when the commit was deleted or the force-push made it unreachable — treat `null` as "full review needed".

No marked review means this is a first run.

## Commit-range check

Check whether the recorded commit is still in the head branch history:

Run these in the target repository's local path `<path>`:

```bash
git -C <path> fetch origin {headRefName}
git -C <path> merge-base --is-ancestor "{recorded_commit}" "{head_sha}"
```

`git merge-base --is-ancestor` exits 0 when the commit is an ancestor of the head commit, and non-zero when it is not (force-pushed or rewritten history) or the commit is unknown. A non-zero exit means the recorded commit is gone — do a full review. `git rev-parse --verify "{recorded_commit}^{commit}"` alone only checks that the object exists locally; the ancestry check is what matters.

Remote alternative when the object is not local:

```bash
gh api "repos/{o}/{r}/compare/{recorded_commit}...{head_sha}" --jq '.status'
```

A 404 or 422 response means the commit is not in the branch history — do a full review.

## Create a review

Create a review with `POST /repos/{o}/{r}/pulls/{n}/reviews`. Pass the JSON body from a temp file with `--input`:

```json
{
  "commit_id": "{head_sha}",
  "body": "<!-- workbench:{marker} -->",
  "event": "COMMENT",
  "comments": [
    {
      "path": "path/to/file.ts",
      "line": 42,
      "side": "RIGHT",
      "body": "Finding text..."
    }
  ]
}
```

```bash
gh api -X POST repos/{o}/{r}/pulls/{n}/reviews --input review.json
```

Rules:

- `event` must be set explicitly. Omitting it creates a `PENDING` review that is not visible until submitted. Use `"COMMENT"` — never `"APPROVE"` or `"REQUEST_CHANGES"`.
- `commit_id` is the `headRefOid` saved before reviewing (the commit that was reviewed), not a newer head if someone pushed while findings were being approved.
- `comments` is optional. A marker-only review (no `comments`) is used when there are no approved findings but new code was reviewed, so later runs know a review happened.
- Inline comment anchors must be valid diff positions:
  - `line` is the line number in the side identified by `side`; `side` is `"RIGHT"` for the new file and `"LEFT"` for the old file.
  - `path` is the file path relative to the repository root, as shown in the diff.
  - For a multi-line range, add `start_line` and `start_side` (`start_line` < `line`; both sides must be consistent, usually both `"RIGHT"`).
  - The anchored line must be part of the pull request's diff. If a finding cannot be anchored to a changed line, put it in the review `body` instead.
- The review `body` must contain the calling command's hidden marker on its own line, on every posted review including marker-only reviews. Additional text in the body is fine as long as the marker is present.

## Reply to a thread

Reply to the thread's root comment with `POST /repos/{o}/{r}/pulls/{n}/comments/{comment_id}/replies`:

```bash
gh api -X POST "repos/{o}/{r}/pulls/{n}/comments/{comment_id}/replies" --input reply.json
```

where `reply.json` is `{"body": "Reply text...\n\n<!-- workbench:{marker} -->"}` and `comment_id` is the root comment's integer `fullDatabaseId` from the review-threads query — not the `PRRC_...` node id. Replies keep the thread open.

Every reply includes the calling command's hidden marker on its own line in `body`. Commands post as the user's own account, so reruns read the latest comment's `body` (already returned by the review-threads query) to tell which replies each command has already posted.

## Resolve a thread

Resolve the thread with the GraphQL `resolveReviewThread` mutation. The `threadId` is the thread's node ID (`PRRT_...`):

```bash
gh api graphql -f query='mutation($threadId: ID!) { resolveReviewThread(input: {threadId: $threadId}) { thread { id isResolved } } }' -f threadId="{thread_id}"
```

`resolveReviewThread` is idempotent. Do not use `unresolveReviewThread`.

## Windows forms

On Windows PowerShell, write the GraphQL query and every JSON request body to temp files with UTF-8 encoding and pass them with `-F "query=@$gqlPath"` and `--input <file>`, and parse the JSON with `ConvertFrom-Json` instead of quoted `--jq`. See [windows.md](windows.md#pull-request-operations).
