---
name: pr-review
description: Reviews a pull request and posts approved findings, or checks and resolves existing review threads on later runs. Used by /pr-review.
---

# Pull Request Review Skill

Logic for `/pr-review`. The harness command wrapper parses the arguments, boots context and loads this skill and `github-pull-requests`; the wrapper then follows the flow below inline in the user's own session.

## Purpose and boundaries

- This skill runs inline in the caller's session. Never run it in a subagent — the flow needs to wait for the user's approval and answers in the main session.
- Target repository and pull request resolution, and the GitHub commands for pull request lookup, review threads, reviews, marker parsing, commit-range checks, review creation, replies and thread resolution, follow the `github-pull-requests` skill (`.workbench/workflow/skills/github-pull-requests/SKILL.md` and `.workbench/workflow/skills/github-pull-requests/references/operations.md`).
- Never merge the pull request. Never approve or request changes on it — reviews are posted with `event: "COMMENT"` only.
- Never create PM documents, issue comments, local files or status changes. All state lives on GitHub: the open review threads show what is left, and hidden markers show what the command has done.
  - Every review body this skill posts contains `<!-- workbench:pr-review -->` on its own line, including marker-only reviews with no findings.
  - Every reply this skill posts contains `<!-- workbench:pr-review-reply -->` on its own line. Replies are posted as the user's own account, so the marker, not the author, identifies them on reruns.
- Runs may happen in separate sessions and be re-run; GitHub holds everything needed, including the review and reply markers.
- Finish every run with a short summary of what was done and what is still open.

## `/pr-review` flow

Inputs: optional `number`, boolean `auto` (`--auto`), boolean `full` (`--full`).

### Step 1 — Resolve and name the pull request

Resolve the target repository and pull request following the `github-pull-requests` skill, and name the pull request. Remember the repository's `{owner}/{repo}` and local `<path>`, and the pull request's `headRefOid` (the current head commit) and `headRefName` (head branch).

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
- **Problem not fixed** → reply on the thread with what is still missing only when there has been an attempted fix since this skill's last comment on that thread (use the root comment as the baseline when this skill has not posted there). An attempted fix is any reply after that comment that does not contain the `<!-- workbench:pr-review-reply -->` marker. Otherwise leave the thread as it is and list it as still open. When replying, be specific and actionable, reference the current code, end the reply with the `<!-- workbench:pr-review-reply -->` marker, and leave the thread open. This needs no user approval.
- **A reply disagrees with the comment or asks for a decision** → leave the thread open for the user unless the user has already decided in the thread or in this session. Do not resolve it against the reply, and do not reply on the user's behalf to argue a decision. List it in the final summary as awaiting the user.
- A thread with no reply that has not been addressed yet is "not fixed": leave it open and list it as still open rather than posting a reminder before any attempted fix. If a fix has already been pushed and it is simply awaiting re-review, the code check will show it fixed and resolve it.

Thread checks, resolutions and replies do not need approval. On a first run, skip this step.

### Step 4 — Review the code

- **Whole-pull-request review** (first run, `--full`, or recorded commit missing from history): review the full pull request diff for conflicts, flaws, unnecessary complexity, poor readability (for people and agents) and low quality.
- **Incremental review** (later run with a valid recorded commit): review the code pushed since the recorded commit (plus affected context) with the same criteria.

Produce a list of findings. Findings are problems that should change in this pull request — not praise, not style preferences with no concrete problem, not things that need no change.

### Step 5 — Format and approve findings

Write each finding in the comment style described under "Comment style" below, anchored to the most relevant changed line or range.

- **Default (no `--auto`):** show the user the numbered findings with their file, line and full text. Wait for the user's response. Post only the findings the user approves; respect any edits or rewording they make. Findings they drop are not posted.
- **`--auto`:** post every finding without asking.
- If there are no findings, say so.

For each approved finding, choose the anchor:

- Most relevant line or range in the diff: `path`, `line`, `side` (`"RIGHT"` for new-side lines, `"LEFT"` for removed old-side lines), and `start_line`/`start_side` for a range. The line must be part of the pull request's diff on that side.
- If a finding cannot be anchored to a changed line, include it in the review `body` and tell the user this during approval.

### Step 6 — Post the review

Post **one review** for the run containing all approved findings as inline comments, with `commit_id` set to the `headRefOid` saved in Step 1 (the commit that was reviewed) and `<!-- workbench:pr-review -->` on its own line in the review `body`.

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

## Comment style

Every posted finding follows this comment style, so another agent can fix it without further context:

1. **Problem in one bold sentence.** State what is wrong and the result it causes.
2. **Why it matters** — a short paragraph with the evidence: the file, setting, requirement, behaviour or other code that shows the problem. Describe the result of the problem, not the author.
3. **What to change** — the specific change to make, including related files or tests. Use a list only when there are several separate changes.

Rules:

- One finding per comment, anchored on the line or range where the fix belongs.
- Plain language, full sentences, about the code — not the author. No praise or filler.
- Be definite about what has been checked and do not claim checks that were not run.
- Do not include findings that need no change.

When a finding is not going ahead, leave the decision in the thread (or in the approval step when the user drops it).
