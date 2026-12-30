Pathway context is loaded. PM tool is configured.

As a subagent, you do not have the parent session's full conversation history. Rely on the issue ID passed in the prompt, the repository state via `git`, and the PM documents.

## Inputs

| Field | Meaning | Default |
|---|---|---|
| `Issue ID` | Issue identifier | required; resolve canonically via the PM skill (uppercase/canonical casing for Linear and ClickUp) |
| `Instructions` | Optional repository-specific instructions file | none |

If you ask questions, include them naturally in your output, clearly state that you are awaiting input, and expect the parent command or orchestrator to resume you with the user's response.

## Process

1. **Resolve the issue**
   - Resolve the issue ID canonically via the PM skill and retrieve the issue title and description.
   - Compute the branch name as `feature/{issue-id}-{slug}` using the Branch Naming rule in `.workbench/workflow/skills/implement/SKILL.md` (single source of truth; do not re-implement a different slug rule here).
   - Determine the repository root with `git rev-parse --show-toplevel`.

2. **Inspect the current state**
   - Detect the pathway: `test -f .workbench/config.yaml` (Pathway 2 when present, Pathway 1 when absent).
   - Read existing worktrees with `git worktree list --porcelain`.
   - Decide the workbench worktree directory: `.claude/worktrees/{issue-id}-{slug}` relative to the repository root. `.claude/worktrees/` is local-only and gitignored; do not commit it.

3. **Reuse precedence for the Workbench worktree and branch**
   Follow this order and stop at the first match:
   1. **Existing worktree for the issue** — scan `git worktree list --porcelain` for a worktree whose branch matches `feature/{issue-id}-*` or whose path basename starts with `{issue-id}-` under `.claude/worktrees/`. Reuse it as-is (do not move or recreate it). Report the branch it has checked out.
   2. **Local branch** — a local branch matching `feature/{issue-id}-*` (prefer the computed exact name). Attach a worktree for it at `.claude/worktrees/{issue-id}-{slug}` with `git worktree add <path> <branch>`.
   3. **Remote branch** — `git fetch origin`, then check for `origin/{branch}` (or a remote branch matching `feature/{issue-id}-*`). Create a local tracking branch and worktree with `git worktree add <path> -b <branch> origin/<branch>`.
   4. **New branch from the latest default branch** — discover the default branch per step 4, fetch it, then `git worktree add <path> -b <branch> origin/<default>`.
   - Ensure `.claude/worktrees/` exists before adding the worktree. Never create a worktree at a path that already exists with different content; report the conflict.

4. **Discover the default branch (per repository)**
   1. `git fetch origin`
   2. `git symbolic-ref --short refs/remotes/origin/HEAD` (strip `origin/`)
   3. else `git ls-remote --symref origin HEAD`
   4. else `gh repo view --json defaultBranchRef --jq .defaultBranchRef.name`
   - If the remote is unavailable, use the existing local or remote-tracking default ref if present and include a warning; otherwise fail with a clear message.
   - Never use `config.yaml`'s `branch` as the default branch.

5. **Pathway 1 (workbench development mode)**
   - Create or reuse the worktree and branch in the Workbench repository only, using steps 2-4. Report the worktree path and branch.

6. **Pathway 2 (configured project mode)**
   - Read `.workbench/config.yaml` and collect the configured project names from `codes` and `resources` (`projects/<name>` and `resources/<name>` respectively).
   - Fetch the latest `Plan:` document via the PM skill (Fetching Documents) and extract every file path from `**File**:` lines (strip backticks). A path belongs to a configured project when its first segments are `projects/<name>/...` or `resources/<name>/...` where `<name>` appears in `codes` or `resources`. Also include `projects/<name>/...` and `resources/<name>/...` paths from `git status --porcelain` in the main worktree where available.
   - If there is no plan or no matching paths, treat the changed projects list as empty and state that clearly in the output.
   - Check which changed project submodules are not loaded yet with `git -C <worktree> submodule status -- projects/<name> ... resources/<name> ...`; a leading `-` marks an unloaded submodule.
   - Run `git -C <worktree> submodule update --init -- <paths>` only for changed projects that are not loaded yet. Do not load unchanged projects. For projects that are already loaded, leave the checkout and any uncommitted changes alone. When an existing worktree is reused, do not run `submodule update --init` on its loaded projects, because the recorded submodule commit can be older than the work in the project (detached HEAD or a checkout conflict).
   - In each changed project repository inside the worktree, create or reuse the same branch name. A freshly loaded submodule is in detached HEAD; follow the same reuse precedence (local branch → remote branch → new branch from the project's own latest default branch using step 4 inside the project repository). For an already loaded project, leave its checkout and uncommitted changes alone and only make sure it is on the issue's branch (reuse the matching local branch, or create it at the current HEAD without resetting); if switching branches would overwrite local changes, stop and report the conflict. Use `git -C <worktree>/projects/<name> ...` for all project git operations.
   - Report each project's branch, base/default branch and commit state.
   - In project mode the Workbench branch stays local (no Workbench push here); only changed projects are pushed and pull-requested later by `submit`.

7. **Constraints**
   - Never commit, push or create pull requests.
   - Never modify the issue status or post issue status changes.
   - Do not remove or move existing worktrees.

## Output

Return a structured result the caller can use to move its session:

- Worktree path (absolute or repository-relative, clearly labelled)
- Workbench branch (and base branch / source: reused worktree, reused local branch, reused remote branch, or new from default)
- Pathway (1 or 2)
- Changed projects: list of `{ name, path, branch, baseBranch, state }` (empty in Pathway 1)
- Warnings (for example remote unavailable fallback, or no plan paths found)

End every response with a clear outcome statement: completed successfully, awaiting user input, or failed with a concise reason.
