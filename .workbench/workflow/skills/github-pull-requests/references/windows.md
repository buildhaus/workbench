# Pull Request Operations on Windows PowerShell

These are the PowerShell 5.1 forms of the GitHub pull request operations in [operations.md](operations.md). Write GraphQL queries and JSON request bodies to temp files with UTF-8 encoding (no BOM) and pass them with `-F "query=@$gqlPath"` (uppercase `-F`) and `--input <file>`. In the examples, `{marker}` stands for the hidden marker the calling command puts on its reviews or replies.

### Review threads (GraphQL)

```powershell
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
$gqlPath = Join-Path $env:TEMP 'threads.graphql'
$query = @'
query($owner: String!, $name: String!, $number: Int!, $endCursor: String) {
  repository(owner: $owner, name: $name) {
    pullRequest(number: $number) {
      reviewThreads(first: 100, after: $endCursor) {
        pageInfo { hasNextPage endCursor }
        nodes {
          id isResolved isOutdated path line originalLine
          comments(first: 100) { nodes { id fullDatabaseId databaseId body author { login } createdAt replyTo { id } } }
        }
      }
    }
  }
}
'@
[System.IO.File]::WriteAllText($gqlPath, $query, [System.Text.UTF8Encoding]::new($false))
$response = gh api graphql -F "query=@$gqlPath" -f owner=$owner -f name=$repo -F number=$prNumber | ConvertFrom-Json
$threads = @($response.data.repository.pullRequest.reviewThreads.nodes)
$openThreads = @($threads | Where-Object { -not $_.isResolved })
```

`--paginate` on the GraphQL call returns a JSON array per page; join/parse the pages before filtering, or run one page at a time and check `pageInfo.hasNextPage`/`pageInfo.endCursor`.

### Resolve a thread

```powershell
$gqlPath = Join-Path $env:TEMP 'resolve.graphql'
$query = @'
mutation($threadId: ID!) {
  resolveReviewThread(input: {threadId: $threadId}) { thread { id isResolved } }
}
'@
[System.IO.File]::WriteAllText($gqlPath, $query, [System.Text.UTF8Encoding]::new($false))
gh api graphql -F "query=@$gqlPath" -f threadId=$threadId
```

### Create a review (JSON body file)

```powershell
$bodyPath = Join-Path $env:TEMP 'review.json'
$body = @'
{
  "commit_id": "HEAD_SHA",
  "body": "<!-- workbench:{marker} -->",
  "event": "COMMENT",
  "comments": [
    { "path": "packages/foo/bar.ts", "line": 42, "side": "RIGHT", "body": "Finding text..." }
  ]
}
'@
[System.IO.File]::WriteAllText($bodyPath, $body, [System.Text.UTF8Encoding]::new($false))
gh api -X POST "repos/$owner/$repo/pulls/$prNumber/reviews" --input $bodyPath
```

### Reply to a thread

```powershell
$replyPath = Join-Path $env:TEMP 'reply.json'
$reply = @'
{ "body": "Reply text...\n\n<!-- workbench:{marker} -->" }
'@
[System.IO.File]::WriteAllText($replyPath, $reply, [System.Text.UTF8Encoding]::new($false))
gh api -X POST "repos/$owner/$repo/pulls/$prNumber/comments/$commentId/replies" --input $replyPath
```

### Parsing reviews and threads

Do not use quoted `--jq` on PowerShell 5.1. Parse with `ConvertFrom-Json` and wrap collections in `@(...)`:

```powershell
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
$reviews = @(gh api "repos/$owner/$repo/pulls/$prNumber/reviews" --paginate | ConvertFrom-Json)
$marked = @($reviews | Where-Object { $_.body -and $_.body.Contains('<!-- workbench:{marker} -->') -and $_.submitted_at })
$latest = $marked | Sort-Object @{ Expression = { [datetime]$_.submitted_at }; Descending = $true }, @{ Expression = { [long]$_.id }; Descending = $true } | Select-Object -First 1
```

Ancestry check (`git merge-base --is-ancestor`) sets `$LASTEXITCODE`; check `$LASTEXITCODE -ne 0` rather than combining commands with `&&`.
