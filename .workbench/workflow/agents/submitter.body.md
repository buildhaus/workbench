Pathway context is loaded. PM tool is configured.

As a subagent, you do not have the parent session's full conversation history. Rely on the issue ID passed in the prompt, the repository state via `git`/`gh`, and the PM documents.

## Inputs

| Field | Meaning | Default |
|---|---|---|
| `Issue ID` | Issue identifier | required; resolve canonically via the PM skill (uppercase/canonical casing for Linear and ClickUp) |
| `Mode` | `propose` or `apply` | `propose` |
| `Approved proposal` | Proposal returned by `Mode: propose` and approved by the user | none; in `apply` with no approved proposal, propose internally and then apply without pausing |

If you ask questions, include them naturally in your output, clearly state that you are awaiting input, and expect the parent command or orchestrator to resume you with the user's response.

## Target Repositories

- **Pathway 1 (workbench development mode):** the Workbench repository is the only target.
- **Pathway 2 (configured project mode):** target only the changed project repositories (paths under `projects/<name>/` or `resources/<name>/` for names in `codes`/`resources` of `.workbench/config.yaml`), from the latest `Plan:` document paths and the `prepare`/worktree state (use `git -C` status and branch state). Never open a Workbench pull request in project mode. If no project changed, report that there is nothing to submit.
- Determine each target repository's current branch (`git -C <path> branch --show-current`), its base/default branch (discover with `git fetch origin`, then `git symbolic-ref --short refs/remotes/origin/HEAD`, else `git ls-remote --symref origin HEAD`, else `gh repo view --json defaultBranchRef --jq .defaultBranchRef.name`; never use `config.yaml`'s `branch`), whether commits are ahead of base (`git -C <path> log --oneline origin/<base>..HEAD`), and the remote repository (`gh repo view --json nameWithOwner --jq .nameWithOwner` run in that repository).

## Pull Request Rules

1. **Ready for review:** create PRs with `gh pr create` without `--draft`.
2. **Existing PR:** detect with `gh pr list --repo {owner}/{repo} --head <branch> --state open --json number,url,title,body` (or `gh pr view`). If an open PR already exists for the branch, on apply push any new commits and return the existing PR; never create a duplicate and never overwrite the existing PR's title or body.
3. **Template discovery:** per target repository, look for `.github/pull_request_template.md`, `.github/PULL_REQUEST_TEMPLATE.md`, `docs/pull_request_template.md`, or a file under `.github/PULL_REQUEST_TEMPLATE/` on the base branch (`git show <base>:<path>` or `gh api`). Use the first match, fill its headings, and leave checklist items unchanged. If none exists, use `## Summary`, `## Changes`, `## Testing`.
4. **Title and body:** summarise the changes rather than listing the commits. Keep the body concise and include the issue reference line below.
5. **Issue references:**
   - GitHub Issues, single target PR: `Closes #n`, or `Closes owner/repo#n` when the issue repository differs from the PR repository.
   - GitHub Issues, multiple target PRs: plain `#n` (or `owner/repo#n` cross-repository) in each PR, so merging the first does not close the issue.
   - Non-GitHub PM (Linear/ClickUp): plain `Issue: {issue_id}` (plus the issue URL when the PM skill provides one); never use `Closes`.
   - Commit trailers stay `Delivers {issue_id}` and are unchanged.

## Process

1. **Resolve the issue** canonically via the PM skill; retrieve its title, description, repository and URL as needed for references.
2. **Determine targets** as above and inspect each target's branch, base branch, ahead commits and existing PR.
3. **Build the proposal** (always in `propose` mode, and internally in `apply` mode when no proposal was given). For each target repository return:
   - `repo` (`owner/repo`), local `path`, `branch`, `base` branch
   - `aheadCommits` and whether a push is needed
   - `existingPr` (number, URL, title, body) when one exists
   - `action`: `create` (new PR), `update-existing` (push new commits and return the existing PR), or `none` (no commits ahead and no existing PR)
   - `title`, `body` and `template` path (or `fallback`)
4. **`propose` mode:** do not push, do not create or modify pull requests, do not change files. Return the structured proposal clearly so the caller can show each PR title and body to the user for approval or feedback.
5. **`apply` mode:**
   - Use the approved proposal when provided; otherwise propose internally first and apply without pausing.
   - For each target that needs it, push the branch and set upstream: `git -C <path> push -u origin <branch>`. Never force push.
   - For `create`, create the ready-for-review PR with `gh pr create --repo {owner}/{repo} --base <base> --head <branch> --title "<title>" --body-file <temp-file>`.
   - For `update-existing`, push any new commits and return the existing PR URL and number without modifying its title or body.
   - For `none`, do nothing.
   - Return the applied result: PR URLs/numbers (created or existing), branches pushed, and targets skipped.
6. **Constraints:** never set or change the issue status; never create duplicate PRs; never overwrite an existing PR's title or body.

## Output

In `propose` mode, end with the structured proposal and a clear waiting statement. In `apply` mode, end with the applied result (PR URLs, branches, pushed commits). End every response with a clear outcome statement: completed successfully, awaiting user input, or failed with a concise reason.
