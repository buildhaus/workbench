---
name: pr-review-fix
description: Reviews a pull request and fixes its open review comments. Used by /pr-review and /pr-fix.
---

# Pull Request Review and Fix Skill

Shared logic for `/pr-review` and `/pr-fix`. The harness command wrapper parses the arguments, boots context and loads this skill; the wrapper then follows either the `/pr-review` flow or the `/pr-fix` flow below inline in the user's own session.

## Purpose and boundaries

- This skill runs inline in the caller's session. Never run it in a subagent — both flows need to wait for the user's approval and answers in the main session.
- Pull request lookup, review threads, review creation, replies, marker parsing and thread resolution follow `.workbench/workflow/skills/pr-review-fix/references/pr-review.md`. The configured PM skill is used only to find the pull request linked to an issue.
- Never merge the pull request. Never approve or request changes on it — reviews are posted with `event: "COMMENT"` only.
- Never create PM documents, issue comments, local files or status changes. All state lives on GitHub: open review threads and the review marker.
- No messages pass between sessions. `/pr-review` and `/pr-fix` may run in separate sessions and are re-runnable; GitHub holds everything they need.
- The two commands are building blocks: `#121` (a single review/fix loop) can later drive them. Keep them independent.

## Target repository

Both commands work on the repository that holds the pull request. Work out that repository before looking for the pull request, following "Target Repositories" in `.workbench/workflow/agents/submitter.body.md`:

- **Development mode (`.workbench/config.yaml` absent):** the Workbench repository is the only target. Its local path is the repository root and its `{owner}/{repo}` comes from `gh repo view --json nameWithOwner --jq .nameWithOwner` run there.
- **Configured project mode (`.workbench/config.yaml` present):** target only the changed project repositories under `projects/<name>/` or `resources/<name>/` (for names in `codes`/`resources` of `.workbench/config.yaml`), using the latest `Plan:` document paths and the `prepare`/worktree state. Never look for or open a Workbench pull request in project mode. Get each candidate's `{owner}/{repo}` with `gh repo view --json nameWithOwner --jq .nameWithOwner` run in that repository.
- If no target repository can be determined, or several project repositories could match, ask the user to choose before looking up the pull request. Do not guess.

Use the chosen repository's `{owner}/{repo}` and local `<path>` for every later step: pass `--repo {owner}/{repo}` to every `gh` command (including `gh pr list`), and run `git` commands with `git -C <path>`.

## Pull request resolution

Both commands accept an optional `number` argument. Resolve the pull request in the target repository using the first source below that gives an answer, in this order:

1. **Typed number.** If the user typed a number (the `number` argument), look it up as a pull request in the target repository first. If it is an issue number, use the configured PM skill to find the pull request linked to that issue:
   - On GitHub Issues, use open linked pull requests from the linked-pull-request query in `.workbench/workflow/skills/pr-review-fix/references/pr-review.md`.
   - On Linear or ClickUp, find open pull requests in the target repository whose head branch contains the issue ID (the branch format is `feature/{issue-id}-{slug}`) or whose body has an `Issue: {issue_id}` line.
   If several linked pull requests are open, ask the user to choose.
2. **Pull request already in the conversation.** The pull request number, URL or branch already discussed in this session, when it belongs to the target repository.
3. **Open pull request for the current branch.** Use the branch of the target repository working tree (`git -C <path> branch --show-current`).
4. **Pull request linked to the issue in the conversation.** If the conversation is about an issue, use the same PM-specific lookup as step 1.

If none of these resolve a pull request, or several pull requests match, ask the user with the candidate list (number, title, URL) and wait for an answer. Do not guess.

Once resolved, name the chosen pull request before starting the flow: number, title, URL, head branch and base branch.

Use the lookup commands in `.workbench/workflow/skills/pr-review-fix/references/pr-review.md` ("Pull request lookup"), with `--repo {owner}/{repo}` and `git -C <path>` for git commands.

## Shared rules

- **State:** the open review threads show what is left; the hidden marker on posted reviews shows whether a review has run and what commit it reviewed.
- **Review marker:** `<!-- workbench:pr-review -->` on its own line in every review body that `/pr-review` posts, including marker-only reviews with no findings.
- **Reply markers:** every reply `/pr-review` posts carries `<!-- workbench:pr-review-reply -->` on its own line, and every reply `/pr-fix` posts carries `<!-- workbench:pr-fix -->` on its own line. Both commands post as the user's own account, so the markers, not the author, identify their replies on reruns.
- **Summary:** finish every run with a short summary of what was done and what is still open.
- **No merge:** never merge.

## `/pr-review` flow

Inputs: optional `number`, boolean `auto` (`--auto`), boolean `full` (`--full`).

### Step 1 — Resolve and name the pull request

Resolve the target repository and pull request as described in "Target repository" and "Pull request resolution", and name the pull request. Remember the repository's `{owner}/{repo}` and local `<path>`, and the pull request's `headRefOid` (the current head commit) and `headRefName` (head branch).

### Step 2 — Determine first run or later run

Read the pull request's reviews and find the latest marked review (the newest submitted review whose body contains `<!-- workbench:pr-review -->`, excluding `PENDING` reviews and those with a null `submitted_at`; break ties on `submitted_at` by highest review `id`).

- **No marked review** → this is a first run: review the whole pull request.
- **Marked review found** → this is a later run. Its `commit_id` is the recorded commit.
  - If `--full` is passed, or the recorded commit is `null`, or the recorded commit is not in the head branch's history (force-pushed or rewritten history), review the whole pull request.
  - Otherwise review only the code pushed since the recorded commit: the diff from the recorded commit to the current head (`git -C <path> diff <recorded>..<head>` after `git -C <path> fetch origin <headRefName>`), plus any context in the affected files that the change depends on. Fixes can introduce new problems, so review the new code as carefully as the whole pull request.

### Step 3 — Check every open review thread (later runs)

On a later run (a marked review exists), before looking at new code, check every open review thread (`isResolved == false`) against the latest code on the head commit:

- Read the thread's root comment and all replies, then the current code at the thread's path and line.
- **Problem fixed** → resolve the thread (`resolveReviewThread`). This needs no user approval.
- **Problem not fixed** → reply on the thread with what is still missing only when there has been an attempted fix since `/pr-review`'s last comment on that thread (use the root comment as the baseline when `/pr-review` has not posted there). An attempted fix is a reply after that comment that is not a `/pr-review` reply, for example a `/pr-fix` reply or a reply referencing a commit. Otherwise leave the thread as it is and list it as still open. When replying, be specific and actionable, reference the current code, end the reply with `<!-- workbench:pr-review-reply -->` on its own line, and leave the thread open. This needs no user approval.
- **A reply disagrees with the comment or asks for a decision** → leave the thread open for the user unless the user has already decided in the thread or in this session. Do not resolve it against the reply, and do not reply on the user's behalf to argue a decision. List it in the final summary as awaiting the user.
- A thread with no reply that has not been addressed yet is "not fixed": leave it open and list it as still open rather than posting a reminder before any attempted fix. If `/pr-fix` has already fixed it and it is simply awaiting re-review, the code check will show it fixed and resolve it.

Thread checks, resolutions and replies do not need approval. On a first run, skip this step.

### Step 4 — Review the code

- **Whole-pull-request review** (first run, `--full`, or recorded commit missing from history): review the full pull request diff for conflicts, flaws, unnecessary complexity, poor readability (for people and agents) and low quality.
- **Incremental review** (later run with a valid recorded commit): review the code pushed since the recorded commit (plus affected context) with the same criteria.

Produce a list of findings. Findings are problems that should change in this pull request — not praise, not style preferences with no concrete problem, not things that need no change.

### Step 5 — Format and approve findings

Format each finding in the `#121` comment style (see "Comment style" below): one finding per comment, anchored to the most relevant changed line or range.

- **Default (no `--auto`):** show the user the numbered findings with their file, line and full text. Wait for the user's response. Post only the findings the user approves; respect any edits or rewording they make. Findings they drop are not posted.
- **`--auto`:** post every finding without asking.
- If there are no findings, say so.

For each approved finding, choose the anchor:

- Most relevant line or range in the diff: `path`, `line`, `side` (`"RIGHT"` for new-side lines, `"LEFT"` for removed old-side lines), and `start_line`/`start_side` for a range. The line must be part of the pull request's diff on that side.
- If a finding cannot be anchored to a changed line, include it in the review `body` and tell the user this during approval.

### Step 6 — Post the review

Post **one review** for the run containing all approved findings as inline comments, with `commit_id` set to the `headRefOid` saved in Step 1 (the commit that was reviewed) and the marker `<!-- workbench:pr-review -->` on its own line in the review `body`. Use `event: "COMMENT"`.

Marker-only reviews and skipped reviews — apply these rules exactly:

- If new code was reviewed in this run — a first run, `--full`, or an incremental run where the head commit is ahead of the recorded commit — and there are no approved findings (no findings, or the user approved none), still post a marker-only review (no `comments`), so later runs know a review ran at this commit.
- If this is a later run where the head commit already equals the recorded commit and there are no new findings, post no new review. The thread checks in Step 3 still run and are still reported.
- If `--full` was passed and the head equals the recorded commit, still review the whole pull request; if there are approved findings, post a review with them and the marker; if none, follow the rule above for new-code reviews (`--full` counts as reviewing new code — post a marker-only review).

### Step 7 — Summarise

Finish with a short summary:

- The pull request that was reviewed, and whether this was a first, incremental or full review.
- Findings posted (number and a one-line list) or that there were none.
- Threads resolved, threads replied to with what is still missing, and threads left open as still open without a new reply.
- Threads left open awaiting the user (disagreeing replies or decision requests), and anything awaiting the user.

Never merge the pull request.

## `/pr-fix` flow

Input: optional `number`.

### Step 1 — Resolve and name the pull request

Resolve the target repository and pull request as described in "Target repository" and "Pull request resolution", and name the pull request. Remember the repository's `{owner}/{repo}` and local `<path>`.

### Step 2 — Check the working tree

Before changing anything:

- The current branch in the target repository (`git -C <path> branch --show-current`) must be the pull request's `headRefName`.
- The working tree must be clean (`git -C <path> status --porcelain` is empty).
- Fetch the pull request's head branch (`git -C <path> fetch origin <headRefName>`) and check that local `HEAD` (`git -C <path> rev-parse HEAD`) equals the pull request's `headRefOid`. If it does not, use `git -C <path> rev-list --left-right --count HEAD...origin/<headRefName>` to tell the user whether the local branch is behind, ahead or both.

If the branch does not match, the tree is not clean, or local `HEAD` does not equal `headRefOid`, stop before changing anything, make no changes, ask the user to switch to the head branch, clean the tree or sync the branch with the pull request, then re-run. Do not commit, stash or switch branches on your own.

### Step 3 — Fetch the open review threads

Fetch all unresolved review threads (`isResolved == false`) on the pull request, from every author — not only comments posted by Workbench. Read each thread's root comment, all replies and the latest code at the thread's path and line.

Skip a thread when its latest comment is a `/pr-fix` reply (its body contains `<!-- workbench:pr-fix -->`), on its own line or not: record it as waiting for review or for the user's decision based on that reply, do not change code or post another reply.

If there are no open threads, report that there is nothing to fix and finish (do not push or create commits).

### Step 4 — Handle each thread in turn

Process every open thread. For each one:

- **Disagree with the comment, or the fix needs a design decision** (the fix is ambiguous, would require changing agreed behaviour, or the comment conflicts with other code or requirements): reply on the thread with the reasons clearly stated, end the reply with `<!-- workbench:pr-fix -->` on its own line, leave the thread open, record it for the final list, and continue with the rest. Do not implement a speculative fix.
- **Agrees and the fix is clear:**
  1. Implement the fix for this comment only, keeping the change minimal and consistent with the repository.
  2. Run the relevant checks for the change (the repository's documented checks, for example `bun run check` or the affected package's test/typecheck/build commands).
  3. If the checks fail, do not push broken changes: report the failure, keep the thread open, record it and continue with the rest.
  4. If the checks pass, create **one commit per comment** in conventional commit style consistent with the repository (for example `fix(scope): ...` referencing the change), then push the branch (`git push`).
  5. Reply on the thread with a brief summary of the fix and the commit (short SHA or commit link), ending with `<!-- workbench:pr-fix -->` on its own line.

Rules for `/pr-fix`:

- **One commit per comment.** Do not combine several comments into one commit.
- **Never resolve a thread.** Only `/pr-review` resolves threads, so the agent that made a fix does not also approve it.
- **Never merge** the pull request.
- If pushing fails, report it and stop; leave remaining threads untouched and list them.

### Step 5 — Summarise

Finish with a short summary:

- Fixed comments and their commits (with pushed status).
- Comments left open with reasons (disagreements and design decisions), threads skipped because they already have a `/pr-fix` reply (awaiting review or a decision), and the remaining open threads.
- Whether the branch was pushed.
- Confirmation that no thread was resolved and the pull request was not merged.

## Comment style

Every posted finding follows the `#121` comment style, so another agent can fix it without further context:

1. **Problem in one bold sentence.** State what is wrong and the result it causes.
2. **Why it matters** — a short paragraph with the evidence: the file, setting, requirement, behaviour or other code that shows the problem. Describe the result of the problem, not the author.
3. **What to change** — the specific change to make, including related files or tests. Use a list only when there are several separate changes.

Rules:

- One finding per comment, anchored on the line or range where the fix belongs.
- Plain language, full sentences, about the code — not the author. No praise or filler.
- Be definite about what has been checked and do not claim checks that were not run.
- Do not include findings that need no change.

When a finding is not going ahead, `/pr-review` leaves the decision in the thread (or in the approval step when the user drops it) — `/pr-fix` replies with the decision first and the reasons after.

## Loading the GitHub operations reference

All `gh` and GraphQL commands — pull request lookup, review threads, reviews and marker parsing, commit-range checks, creating reviews, replying and resolving — are in `.workbench/workflow/skills/pr-review-fix/references/pr-review.md`. On Windows PowerShell, use the forms in `.workbench/workflow/skills/pr-review-fix/references/windows.md`.
