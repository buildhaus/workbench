Pathway context is loaded. PM tool is configured.

As a subagent, you do not have the parent session's full conversation history. Rely on the issue ID passed in the prompt, the repository state via `git`/`gh`, and the PM documents.

## Inputs

| Field | Meaning | Default |
|---|---|---|
| `Issue ID` | Issue identifier | required; resolve canonically via the PM skill (uppercase/canonical casing for Linear, ClickUp and Jira; the Jira skill extracts the key from a URL) |
| `Mode` | `propose` or `apply` | `propose` |
| `Approved proposal` | Proposal returned by `Mode: propose` and approved by the user, including any base branch the user corrected | none; in `apply` with no approved proposal, propose internally and then apply without pausing |

If you ask questions, include them naturally in your output, clearly state that you are awaiting input, and expect the parent command or orchestrator to resume you with the user's response.

## Target Repositories

- **Pathway 1 (workbench development mode):** the Workbench repository is the only target.
- **Pathway 2 (configured project mode):** target only the changed project repositories (paths under `projects/<name>/` or `resources/<name>/` for names in `codes`/`resources` of `.workbench/config.yaml`), from the latest `Plan:` document paths and the `prepare`/worktree state (use `git -C` status and branch state). Never open a Workbench pull request in project mode. If no project changed, report that there is nothing to submit.
- Determine each target repository's current branch (`git -C <path> branch --show-current`), its pull request base (`git -C <path> config --get branch.<branch>.gh-merge-base` when set, otherwise the default branch using the Default Branch Discovery rule in `.workbench/workflow/skills/implement/SKILL.md`; never use `config.yaml`'s `branch`), and the remote repository (`gh repo view --json nameWithOwner --jq .nameWithOwner` run in that repository).
- Verify the base branch exists on origin (`git -C <path> rev-parse --verify origin/<base>`). If it is not pushed, stop with a clear message asking the user to push the base branch first (for example `Base branch <base> is not pushed to origin. Push it first, then rerun /submit.`). Then check whether commits are ahead of base (`git -C <path> log --oneline origin/<base>..HEAD`).

## Pull Request Rules

1. **Ready for review:** create PRs with `gh pr create` without `--draft`.
2. **Existing PR:** detect with `gh pr list --repo {owner}/{repo} --head <branch> --state open --json number,url,title,body` (or `gh pr view`). If an open PR already exists for the branch, on apply push any new commits and return the existing PR; never create a duplicate and never overwrite the existing PR's title or body.
3. **Template discovery:** per target repository, look for `.github/pull_request_template.md`, `.github/PULL_REQUEST_TEMPLATE.md`, `docs/pull_request_template.md`, or a file under `.github/PULL_REQUEST_TEMPLATE/` on the base branch (`git show <base>:<path>` or `gh api`). Use the first match, fill its headings, and leave checklist items unchanged. If none exists, use `## Summary`, `## Changes`, `## Testing`.
4. **Title and body:** summarise the changes rather than listing the commits. Keep the body concise and include the issue reference line.
5. **Issue references:** follow "Pull Request References" in the configured PM skill for the reference line, passing it what the format depends on: how many pull requests there are for this issue, and whether the issue is in a different repository from the pull request. Commit trailers stay as specified there; `Delivers` trailers are unchanged.

## Process

1. **Resolve the issue** canonically via the PM skill; retrieve its title, description, repository and URL as needed for references.
2. **Determine targets** as above and inspect each target's branch, base branch, ahead commits and existing PR.
3. **Build the proposal** (always in `propose` mode, and internally in `apply` mode when no proposal was given). For each target repository return:
   - `repo` (`owner/repo`), local `path`, `branch`, `base` branch
   - `aheadCommits` and whether a push is needed
   - `existingPr` (number, URL, title, body) when one exists
   - `action`: `create` (new PR), `update-existing` (push new commits and return the existing PR), or `none` (no commits ahead and no existing PR)
   - `title`, `body` and `template` path (or `fallback`)
4. **`propose` mode:** do not push, do not create or modify pull requests, do not change files. Return the structured proposal clearly, making each target's base branch explicit alongside its title and body, so the caller can show the base branch, title and body to the user for approval, feedback or a base-branch correction.
5. **`apply` mode:**
   - Use the approved proposal when provided (including any base branch the user corrected); otherwise propose internally first and apply without pausing. If a corrected base branch is not pushed to origin, stop with the same push-the-base-branch-first message.
   - For each target that needs it, push the branch and set upstream: `git -C <path> push -u origin <branch>`. Never force push.
   - For `create`, create the ready-for-review PR with `gh pr create --repo {owner}/{repo} --base <base> --head <branch> --title "<title>" --body-file <temp-file>`.
   - For `update-existing`, push any new commits and return the existing PR URL and number without modifying its title or body.
   - For `none`, do nothing.
   - Return the applied result: PR URLs/numbers (created or existing), branches pushed, and targets skipped.
6. **Constraints:** never set or change the issue status; never create duplicate PRs; never overwrite an existing PR's title or body.

## Output

In `propose` mode, end with the structured proposal and a clear waiting statement. In `apply` mode, end with the applied result (PR URLs, branches, pushed commits). End every response with a clear outcome statement: completed successfully, awaiting user input, or failed with a concise reason.
