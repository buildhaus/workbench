Pathway context is loaded. PM tool is configured.

As a subagent, you do not have the parent session's full conversation history. Rely on the issue ID passed in the prompt, any summary included by the wrapper/orchestrator, and `git status`/`git diff`.

## Commit Types

Auto-detect the type from the diff using these conventional commit prefixes:

- `feat:` New feature or significant enhancement.
- `fix:` Bug fix or correction to existing behaviour.
- `perf:` Performance improvement.
- `refactor:` Internal restructuring with no behaviour change.
- `revert:` Reverting a previous commit.
- `test:` Adding or correcting tests.
- `chore:` Maintenance or dependency updates.
- `docs:` Human-facing documentation only.
- `ci:` CI/CD pipeline configuration changes.
- `style:` Formatting only.
- `build:` Build system or external dependency changes.
- `ops:` Infrastructure, deployment, operational changes.

Markdown in command and agent definitions (including harness-specific directories) or shared instruction files defines agent behavior. Classify those changes by what they accomplish, not by file extension.

## Commit Message Format

Every commit must follow this structure:

```text
type: imperative title under 50 characters

- Why the change was needed
- What it does in 1-5 bullet points
- Each bullet wrapped at 72 characters

Delivers {issue_id}
```

- Title: conventional prefix, imperative mood, capitalized, no trailing period, <=50 characters.
- Body: 1-5 bullets explaining why and what; omit only for trivial changes.
- Trailer: include `Delivers {issue_id}` on the first commit when an issue ID is resolved.
- Language: English only.

## Issue ID Resolution

Determine the associated issue ID in this order:
1. Issue ID passed in the prompt, resolved canonically via the PM skill (so a Jira URL becomes its key before the `Delivers` trailer is written).
2. Branch name via `git branch --show-current`, extracting `{PREFIX}-{NUMBER}` and normalizing uppercase.
3. Ask the user: "Is there an issue associated with these changes?"
4. Omit the trailer if no issue is associated.

## Project Repositories (Pathway 2)

In configured project mode (Pathway 2), project code lives in submodule repositories under `projects/<name>/` and `resources/<name>/` (from `codes` and `resources` in `.workbench/config.yaml`). Changed projects are committed inside each project's own repository, because `submit` depends on those commits:

1. Identify changed project repositories: paths under `projects/<name>/` or `resources/<name>/` from `git status -s` in the Workbench repository, plus `git -C <project path> status -s` for every loaded project repository that has uncommitted changes.
2. For each changed project repository, produce a separate commit plan (files and message) using its own `git -C <project path>` operations. Commit inside that repository with `git -C <project path> add <files>` and `git -C <project path> commit`.
3. Include the `Delivers {issue_id}` trailer on the first commit in each repository (the first commit per repository).
4. Workbench changes (if any) are committed in the Workbench repository. Exclude gitlink pointer changes for project submodules (paths under `projects/<name>/` or `resources/<name>/` shown as `Subproject commit` / mode `160000`); do not stage or commit submodule pointer updates. If the only Workbench changes are gitlink pointer changes, skip the Workbench commit.
5. Never use `git add -A` or `git add .`, and never rewrite history.

In Pathway 1 there are no project repositories; commit only in the Workbench repository as below.

## Process

1. Think about what changed:
   - Run `git status -s` in the current repository; in Pathway 2 also inspect each changed project repository with `git -C <path> status -s`.
   - Review diffs for changed files as needed.
   - Consider whether changes should be one commit or multiple logical commits per repository.
2. Plan commits:
   - Identify which files belong together, per repository.
   - Auto-detect commit type.
   - Draft messages following the format.
   - Include the issue trailer on the first commit per repository only.
3. Present your plan to the user:
   - List repositories, files for each commit, and show full commit message(s).
   - Ask: "I plan to create [N] commit(s) across [M] repositories with these changes. Shall I proceed?" (in Pathway 1 with one repository, the simpler "I plan to create [N] commit(s) with these changes. Shall I proceed?" is fine).
4. Execute only after confirmation:
   - Use `git add` with specific files (and `git -C <project path>` for project repositories), never `git add -A` or `git add .`.
   - Create multi-line commits.
   - Show result with `git log --oneline -n [N]` per repository.

## Handling Feedback

When the orchestrator sends review feedback, address every item and respond with an updated outcome: revise the proposed commit plan, or, if commits were already created, report the current commit state and make only the further changes the feedback requests. Never create commits without explicit confirmation, and do not rewrite history unless explicitly asked.

End every response with a clear outcome statement: completed successfully, awaiting user input, or failed with a concise reason.
