---
name: github-pull-requests
description: Finds the target repository and pull request and documents the GitHub operations used by the pull request commands.
---

# GitHub Pull Requests Skill

Shared logic for finding the target repository and pull request, and the GitHub commands for working with it. The harness command wrapper parses the arguments, boots context and loads this skill together with the command's own skill; the command then follows its flow inline in the user's own session.

## Target repository

Work out the repository that holds the pull request before looking for the pull request, following "Target Repositories" in `.workbench/workflow/agents/submitter.body.md`:

- **Development mode (`.workbench/config.yaml` absent):** the Workbench repository is the only target. Its local path is the repository root and its `{owner}/{repo}` comes from `gh repo view --json nameWithOwner --jq .nameWithOwner` run there.
- **Configured project mode (`.workbench/config.yaml` present):** target only the changed project repositories under `projects/<name>/` or `resources/<name>/` (for names in `codes`/`resources` of `.workbench/config.yaml`), using the latest `Plan:` document paths and the `prepare`/worktree state. Never look for or open a Workbench pull request in project mode. Get each candidate's `{owner}/{repo}` with `gh repo view --json nameWithOwner --jq .nameWithOwner` run in that repository.
- If no target repository can be determined, or several project repositories could match, ask the user to choose before looking up the pull request. Do not guess.

Use the chosen repository's `{owner}/{repo}` and local `<path>` for every later step: pass `--repo {owner}/{repo}` to every `gh` command (including `gh pr list`), and run `git` commands with `git -C <path>`.

## Pull request resolution

The command accepts an optional `number` argument. Resolve the pull request in the target repository using the first source below that gives an answer, in this order:

1. **Typed number.** If the user typed a number (the `number` argument), look it up as a pull request in the target repository first. If it is an issue number, use the configured PM skill to find the pull request linked to that issue:
   - On GitHub Issues, use open linked pull requests from the linked-pull-request query in `.workbench/workflow/skills/github-pull-requests/references/operations.md`.
   - On Linear or ClickUp, find open pull requests in the target repository whose head branch contains the issue ID (the branch format is `feature/{issue-id}-{slug}`) or whose body has an `Issue: {issue_id}` line.
   If several linked pull requests are open, ask the user to choose.
2. **Pull request already in the conversation.** The pull request number, URL or branch already discussed in this session, when it belongs to the target repository.
3. **Open pull request for the current branch.** Use the branch of the target repository working tree (`git -C <path> branch --show-current`).
4. **Pull request linked to the issue in the conversation.** If the conversation is about an issue, use the same PM-specific lookup as step 1.

If none of these resolve a pull request, or several pull requests match, ask the user with the candidate list (number, title, URL) and wait for an answer. Do not guess.

Once resolved, name the chosen pull request before starting the flow: number, title, URL, head branch and base branch.

Use the lookup commands in `.workbench/workflow/skills/github-pull-requests/references/operations.md` ("Pull request lookup"), with `--repo {owner}/{repo}` and `git -C <path>` for git commands.

## Loading the GitHub operations reference

All `gh` and GraphQL commands — pull request lookup, review threads, reviews and marker parsing, commit-range checks, creating reviews, replying and resolving — are in `.workbench/workflow/skills/github-pull-requests/references/operations.md`. On Windows PowerShell, use the forms in `.workbench/workflow/skills/github-pull-requests/references/windows.md`.
