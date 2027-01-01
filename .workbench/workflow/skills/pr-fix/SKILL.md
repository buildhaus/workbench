---
name: pr-fix
description: Fixes the open review comments on a pull request, one commit per comment, pushes and replies to each thread without resolving it. Used by /pr-fix.
---

# Pull Request Fix Skill

Logic for `/pr-fix`. The harness command wrapper parses the arguments, boots context and loads this skill and `github-pull-requests`; the wrapper then follows the flow below inline in the user's own session.

## Purpose and boundaries

- This skill runs inline in the caller's session. Never run it in a subagent — the flow needs to wait for the user's answers in the main session.
- Target repository and pull request resolution, and the GitHub commands for pull request lookup, review threads, reviews, marker parsing, replying and commit checks, follow the `github-pull-requests` skill (`.workbench/workflow/skills/github-pull-requests/SKILL.md` and `.workbench/workflow/skills/github-pull-requests/references/operations.md`).
- Never merge the pull request.
- Never resolve a review thread.
- Never create PM documents, issue comments or status changes. All state lives on GitHub: the open review threads show what is left, and hidden markers show what the command has done.
  - Every reply this skill posts contains `<!-- workbench:pr-fix -->` on its own line. Replies are posted as the user's own account, so the marker, not the author, identifies them on reruns.
- Runs may happen in separate sessions and be re-run; GitHub holds everything needed, including the reply marker.
- Finish every run with a short summary of what was done and what is still open.

## `/pr-fix` flow

Input: optional `number`.

### Step 1 — Resolve and name the pull request

Resolve the target repository and pull request following the `github-pull-requests` skill, and name the pull request. Remember the repository's `{owner}/{repo}` and local `<path>`.

### Step 2 — Check the working tree

Before changing anything:

- The current branch in the target repository (`git -C <path> branch --show-current`) must be the pull request's `headRefName`.
- The working tree must be clean (`git -C <path> status --porcelain` is empty).
- Fetch the pull request's head branch (`git -C <path> fetch origin <headRefName>`) and check that local `HEAD` (`git -C <path> rev-parse HEAD`) equals the pull request's `headRefOid`. If it does not, use `git -C <path> rev-list --left-right --count HEAD...origin/<headRefName>` to tell the user whether the local branch is behind, ahead or both.

If the branch does not match, the tree is not clean, or local `HEAD` does not equal `headRefOid`, stop before changing anything, make no changes, ask the user to switch to the head branch, clean the tree or sync the branch with the pull request, then re-run. Do not commit, stash or switch branches on your own.

### Step 3 — Fetch the open review threads

Fetch all unresolved review threads (`isResolved == false`) on the pull request, from every author — not only comments posted by Workbench. Read each thread's root comment, all replies and the latest code at the thread's path and line.

Skip a thread when its latest comment is a reply from this skill (its body contains the `<!-- workbench:pr-fix -->` marker): record it as waiting for review or for the user's decision based on that reply, do not change code or post another reply.

If there are no open threads, report that there is nothing to fix and finish (do not push or create commits).

### Step 4 — Handle each thread in turn

Process every open thread. For each one:

- **Disagree with the comment, or the fix needs a design decision** (the fix is ambiguous, would require changing agreed behaviour, or the comment conflicts with other code or requirements): reply on the thread with the reasons clearly stated, end the reply with the `<!-- workbench:pr-fix -->` marker, leave the thread open, record it for the final list, and continue with the rest. Do not implement a speculative fix.
- **Agrees and the fix is clear:**
  1. Implement the fix for this comment only, keeping the change minimal and consistent with the repository.
  2. Run the relevant checks for the change (the repository's documented checks, for example `bun run check` or the affected package's test/typecheck/build commands).
  3. If the checks fail, do not push broken changes: report the failure, keep the thread open, record it and continue with the rest.
  4. If the checks pass, create **one commit per comment** in conventional commit style consistent with the repository (for example `fix(scope): ...` referencing the change), then push the branch (`git push`).
  5. Reply on the thread with a brief summary of the fix and the commit (short SHA or commit link), ending with the `<!-- workbench:pr-fix -->` marker.

Rules for `/pr-fix`:

- If pushing fails, report it and stop; leave remaining threads untouched and list them.

### Step 5 — Summarise

Finish with a short summary:

- Fixed comments and their commits (with pushed status).
- Comments left open with reasons (disagreements and design decisions), threads skipped because they already have a `/pr-fix` reply (awaiting review or a decision), and the remaining open threads.
- Whether the branch was pushed.
- Confirmation that no thread was resolved and the pull request was not merged.
