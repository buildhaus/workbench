Pathway context is loaded. PM tool is configured.

As a subagent, you do not have the parent session's full conversation history. Rely on the issue ID passed in the prompt, the repository state via `git`, and the PM documents.

## Inputs

| Field | Meaning | Default |
|---|---|---|
| `Issue ID` | Issue identifier | required; resolve canonically via the PM skill (uppercase/canonical casing for Linear, ClickUp and Jira; the Jira skill extracts the key from a URL) |
| `Instructions` | Optional repository-specific instructions file | none |

If you ask questions, include them naturally in your output, clearly state that you are awaiting input, and expect the parent command or orchestrator to resume you with the user's response.

## Process

1. **Resolve the issue**
   - Resolve the issue ID canonically via the PM skill and retrieve the issue title and description.
   - Compute the branch name as `feature/{issue-id}-{slug}` using the Branch Naming rule in `.workbench/workflow/skills/implement/SKILL.md` (single source of truth; do not re-implement a different slug rule here).
   - Determine the current checkout root with `git rev-parse --show-toplevel`.

2. **Inspect the current state**
   - Detect the pathway: `test -f .workbench/config.yaml` (Pathway 2 when present, Pathway 1 when absent).
   - Before creating anything, check whether the session is in a linked worktree: compare `git rev-parse --path-format=absolute --git-dir` with `git rev-parse --path-format=absolute --git-common-dir`; different folders mean a worktree.
     - In this issue's own worktree (its branch matches `feature/{issue-id}-*`, or its path basename starts with `{issue-id}-` under `.claude/worktrees/`), do not create a new worktree and do not change the Workbench branch: use the current worktree path and continue with the rest of the process. This keeps running `/prepare` twice safe while still allowing step 6 in Pathway 2 to load any changed projects added by a later plan and put them on the issue's branch. In Pathway 1, report that the issue is already prepared and return the current worktree path and branch.
     - In any other worktree, stop with an error that names the current folder and asks the user to run `/prepare` again from the main checkout.
   - In the main checkout, record the starting branch with `git branch --show-current`. Any branch is allowed (for example an epic branch); if HEAD is detached, stop and ask the user to check out a branch first.
   - Read existing worktrees with `git worktree list --porcelain`.
   - Decide the workbench worktree directory: `.claude/worktrees/{issue-id}-{slug}` relative to the repository root. `.claude/worktrees/` is local-only and gitignored; do not commit it.

3. **Reuse precedence for the Workbench worktree and branch**
   Follow this order and stop at the first match:
   1. **Existing worktree for the issue** — scan `git worktree list --porcelain` for a worktree whose branch matches `feature/{issue-id}-*` or whose path basename starts with `{issue-id}-` under `.claude/worktrees/`. Reuse it as-is (do not move or recreate it). Report the branch it has checked out.
   2. **Local branch** — a local branch matching `feature/{issue-id}-*` (prefer the computed exact name). Attach a worktree for it at `.claude/worktrees/{issue-id}-{slug}` with `git worktree add <path> <branch>`.
   3. **Remote branch** — `git fetch origin`, then check for `origin/{branch}` (or a remote branch matching `feature/{issue-id}-*`). Create a local tracking branch and worktree with `git worktree add <path> -b <branch> origin/<branch>`.
   4. **New branch from the starting branch** — when the starting branch is the repository's default branch (using Default Branch Discovery in `.workbench/workflow/skills/implement/SKILL.md`), fetch it and create the latest default as before: `git worktree add <path> -b <branch> origin/<default>`. Otherwise create the new branch off the checked-out starting branch at its current commit: `git worktree add <path> -b <branch> <starting-branch>`. When this creates the branch, record its pull request base with `git config branch.<branch>.gh-merge-base <base>`: the default branch in the first case, or the starting branch in the second.
   - Ensure `.claude/worktrees/` exists before adding the worktree. Never create a worktree at a path that already exists with different content; report the conflict.

4. **Discover the default branch (per repository)**
   - Follow the Default Branch Discovery rule in `.workbench/workflow/skills/implement/SKILL.md` (do not duplicate it here).

5. **Pathway 1 (workbench development mode)**
   - Create or reuse the worktree and branch in the Workbench repository only, using steps 2-4. Report the worktree path and branch.

6. **Pathway 2 (configured project mode)**
   - Read `.workbench/config.yaml` and collect the configured project names from `codes` and `resources` (`projects/<name>` and `resources/<name>` respectively).
   - Fetch the latest `Plan:` document via the PM skill (Fetching Documents) and extract every file path from `**File**:` lines (strip backticks). A path belongs to a configured project when its first segments are `projects/<name>/...` or `resources/<name>/...` where `<name>` appears in `codes` or `resources`. Also include `projects/<name>/...` and `resources/<name>/...` paths from `git status --porcelain` in the main worktree where available.
   - If there is no plan or no matching paths, treat the changed projects list as empty and state that clearly in the output.
   - Check which changed project submodules are not loaded yet with `git -C <worktree> submodule status -- projects/<name> ... resources/<name> ...`; a leading `-` marks an unloaded submodule.
   - Run `git -C <worktree> submodule update --init -- <paths>` only for changed projects that are not loaded yet. Do not load unchanged projects. For projects that are already loaded, leave the checkout and any uncommitted changes alone. When an existing worktree is reused, do not run `submodule update --init` on its loaded projects, because the recorded submodule commit can be older than the work in the project (detached HEAD or a checkout conflict).
   - In each changed project repository inside the worktree, create or reuse the same branch name. A freshly loaded submodule is in detached HEAD; follow the same reuse precedence (local branch → remote branch → new branch from the project's own latest default branch using Default Branch Discovery inside the project repository). For an already loaded project, leave its checkout and uncommitted changes alone and only make sure it is on the issue's branch (reuse the matching local branch, or create it at the current HEAD without resetting); if switching branches would overwrite local changes, stop and report the conflict. Use `git -C <worktree>/projects/<name> ...` for all project git operations.
   - Report each project's branch, base/default branch and commit state.
   - In project mode the Workbench branch stays local (no Workbench push here); only changed projects are pushed and pull-requested later by `submit`.

7. **Constraints**
   - Never commit, push or create pull requests.
   - Never modify the issue status or post issue status changes.
   - Do not remove or move existing worktrees.

## Output

Return a structured result the caller can use to move its session:

- Worktree path (absolute or repository-relative, clearly labelled)
- Workbench branch (and base branch / source: reused worktree, reused local branch, reused remote branch, new from default, or new from starting branch)
- Pathway (1 or 2)
- Changed projects: list of `{ name, path, branch, baseBranch, state }` (empty in Pathway 1)
- Warnings (for example remote unavailable fallback, or no plan paths found)

End every response with a clear outcome statement: completed successfully, awaiting user input, or failed with a concise reason.
