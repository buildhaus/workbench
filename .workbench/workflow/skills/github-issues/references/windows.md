# GitHub Issues on Windows PowerShell

Windows PowerShell 5.1 strips embedded double quotes from arguments passed to native commands. Any `gh` argument that relies on `'... "..." ...'` — such as the GraphQL query in the skill or a `--jq` expression containing `"` — arrives at `gh` with the quotes removed (for example `invalid value (buildhaus)` or `accepts 1 arg(s), received N`). Use the PowerShell-safe forms below on Windows; the POSIX forms in `SKILL.md` remain valid on macOS/Linux.

## GraphQL queries

PowerShell 5.1 — write the query to a temp file and pass it with uppercase `-F query=@<file>` (lowercase `-f` does not expand `@file`):

```powershell
$gqlPath = Join-Path $env:TEMP 'query.graphql'
$query = @'
query { repository(owner:"buildhaus", name:"workbench") { issue(number:154) { subIssues(first: 50) { nodes { number title repository { nameWithOwner } } } parent { number title repository { nameWithOwner } } } } }
'@
[System.IO.File]::WriteAllText($gqlPath, $query, [System.Text.UTF8Encoding]::new($false))
gh api graphql -F "query=@$gqlPath"
```

A JSON body file passed with `--input <file>` (`{"query":"..."}`) works the same way. GraphQL variables without embedded double quotes also work: `gh api graphql -f 'query=query($owner: String!, $name: String!) { repository(owner:$owner, name:$name) { issue(number:154) { number } } }' -f owner=buildhaus -f name=workbench`.

## Text encoding

PowerShell 5.1 does not use UTF-8 by default, so dashes, arrows and other non-ASCII characters are corrupted (`—` becomes `?` or `â€”`) unless every step names the encoding:

- **Sending text to `gh`:** write it to a temp file with `[System.IO.File]::WriteAllText($path, $content, [System.Text.UTF8Encoding]::new($false))` and pass the file. Do not pipe text to `gh`: the pipe converts it to ASCII. Do not use `Set-Content -Encoding UTF8` or `Out-File -Encoding utf8`: they add a BOM that breaks `--input` and `-F query=@file`.
- **Sending an existing UTF-8 file:** pass its path straight to `--body-file` without reading it first. If you must read it, use `Get-Content -Raw -Encoding UTF8 <path>`; the default encoding corrupts it.
- **Capturing `gh` output:** run this first in the same shell call, before assigning or piping any output that can contain issue text:

```powershell
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
```

## Structured output and `--jq`

Quote-free `--jq` expressions (e.g. `--jq '.labels[].name'`, `--jq '.number'`) are safe on PowerShell 5.1. Avoid embedded double quotes in `--jq`; parse JSON in PowerShell instead:

```powershell
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
$comments = gh api "repos/$owner/$repo/issues/$n/comments" | ConvertFrom-Json
$comments | Where-Object { $_.body.Contains('<!-- workbench:document:Ticket -->') } | ForEach-Object { $_.id }
```

Wrap array results with `@(...)` when you need to iterate or count them. `gh ... --json <fields> | ConvertFrom-Json` works the same way.

## Bodies

Pass multi-line Markdown bodies with `--body-file <path>`, using a temp path under `$env:TEMP`:

```powershell
$bodyPath = Join-Path $env:TEMP 'body.md'
$body = @'
### Ticket: 154 - Topic

Content...

<!-- workbench:document:Ticket -->
'@
[System.IO.File]::WriteAllText($bodyPath, $body, [System.Text.UTF8Encoding]::new($false))
gh issue comment 154 --repo "$owner/$repo" --body-file $bodyPath
```

For [Preserve Original PRD](../SKILL.md#decomposition-protocol), set the output encoding before capturing the issue body, then build the comment in a variable, write it to a temp file and post it the same way.

Note the flag collision: `-F` means `--body-file` on `gh issue comment` / `gh issue edit` / `gh issue create`, but `--field` on `gh api` — always write `--body-file` explicitly.

## PowerShell equivalents for the Bash snippets

The `$(...)`, `grep`, `cut`, `[ -n ... ] &&` snippets in [Label Management](../SKILL.md#label-management) and [Priority and Estimate](../SKILL.md#priority-and-estimate) are POSIX shell. On PowerShell 5.1 use:

```powershell
# Read labels and filter (replaces: ... --jq '.labels[].name' | grep '^priority:' | cut -d: -f2)
$labels = gh issue view 154 --repo "$owner/$repo" --json labels --jq '.labels[].name'
$priority = $labels | Where-Object { $_ -like 'priority:*' } | ForEach-Object { $_.Split(':')[1] }

# Remove the old label if present, then add the new one (replaces: [ -n ... ] && ...)
if ($priority) { gh issue edit 154 --repo "$owner/$repo" --remove-label "priority:$priority" }
gh issue edit 154 --repo "$owner/$repo" --add-label 'priority:high'

# Label existence check (replaces: EXISTING=$(...); if [ -z "$EXISTING" ]; then ... fi)
$existing = gh label list --repo "$owner/$repo" --search 'priority:high' --json name --jq '.[].name'
if (-not $existing) { gh label create 'priority:high' --repo "$owner/$repo" --color '#d9730d' --description 'Workbench: Priority' }
```

`&&` is not valid in PowerShell 5.1 — use separate statements or `if`.

## Expected non-zero responses

`gh api` returns HTTP 404 for a genuinely absent resource (for example `gh api repos/{owner}/{repo}/issues/{n}/parent`), and that is an expected outcome, not a command failure. In PowerShell, never merge stderr with `2>&1` for these calls — PowerShell wraps the stderr line as a `NativeCommandError`. Redirect stderr to `$null` and check `$LASTEXITCODE`:

```powershell
$parent = gh api "repos/$owner/$repo/issues/$n/parent" --jq '.number' 2>$null
if ($LASTEXITCODE -ne 0) {
    # No parent issue (expected HTTP 404)
} else {
    $parent
}
```

On non-zero exit, stdout can still contain the error JSON body, so parse the result only when `$LASTEXITCODE -eq 0`. Do not rely on `$?` (assignments reset it). `--silent` suppresses the response body but not stderr. See [Sub-Issue Operations](../SKILL.md#sub-issue-operations) for the `Get parent` usage.

## Tool fallback

If the shell reports `The term 'gh' is not recognized...` or `The term 'git' is not recognized...`, the shell was spawned without the binary on `PATH`. Follow `### Windows Tool Fallback (gh / git)` in `AGENTS.md`.
