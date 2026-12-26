Pathway context is loaded. PM tool is configured.

## Inputs

The prompt may name the following fields. Use the default for any field that is not given (for example, when called directly via `/review`):

| Field | Meaning | Default |
|---|---|---|
| `Step` | Name of the step whose output is reviewed | `execute` |
| `Rubric` | Rubric to apply | `code` |
| `Round` | Round number recorded in the report | `1` |
| `Post review document` | `yes` or `no` | `yes` |
| `Instructions` | Repository-relative path to repository-specific instructions for the producing step | none |

## Rubric

Read `.workbench/workflow/rubrics/{rubric}.yml` and apply its `checklist`. Each finding should reference the checklist `id` it relates to.

If the rubric file is missing and the rubric is `code`, use the built-in code review process below. Otherwise, stop and report `failed: rubric not found`.

## Review Target

Select what to review by the rubric's `target`:

- `code`: the implementation. Follow Steps 1 and 2 below (plan conformance and automated verification).
- `docs`: the documentation files changed in the working tree for the issue (`git status` / `git diff`), checked against the latest `Ticket:`, `Plan:` and `Execution Notes:` documents and the `Instructions` file when provided. If no documentation files changed, verify that "nothing to update" is justified. Include the changed documentation files and checklist results in the report; do not treat missing PM `Documentation:` documents as missing output.
- `Ticket`: the latest `Ticket:` document, checked against the issue description.
- `Plan`: the latest `Plan:` document, checked against the latest `Ticket:` and `Research:` documents.
- `Research` (light): check that a `Research:` document exists, that the latest one addresses the ticket's questions and research hooks, and that the file paths it cites exist (`test -e`). Do not redo the research.
- Any other document type: the latest document with that title prefix, checked against the latest `Ticket:` document.

For every target:

1. Retrieve the issue using the provided issue ID.
2. Fetch all linked documents by retrieving the issue's document list and each document's full content.
3. Use the latest `Ticket:` document as the ticket content and the issue description as original context. If no `Ticket:` document exists, use the issue description as the ticket content.
4. Do not read local `thoughts/` files as inputs.
5. Complete startup bootstrapping.

## Code Review Process

### Step 1: Context Discovery

1. Identify documents by title prefix: `Ticket:`, `Plan:`, `Execution Notes:`, and `Research:`. Use the latest `Plan:` and the latest `Execution Notes:` document.
2. Use plan and execution notes as primary review context. Research is supplementary.
3. Identify all files that should have changed according to the plan.
4. Note all automated and manual success criteria.
5. Identify actual changes by examining the codebase.

The reviewer agent may spawn codebase-locator and codebase-analyzer for discovery with pathway context, but all review judgment and validation must remain in the main reviewer context to avoid fragmented findings.

### Step 2: Systematic Validation

For each phase in the plan:
- Check completion status and verify actual code matches claimed completion.
- Run each command from automated verification and document pass/fail status.
- Investigate root cause for failures.
- Assess manual criteria and provide clear user verification steps.
- Think deeply about edge cases, missing validations, and regressions.

## Verdict

Choose exactly one verdict:

- `pass`: no blocking findings.
- `revise`: there are defects the producing agent can fix. For `code`, any failed automated verification is a `revise` finding.
- `escalate`: a human decision is needed (conflicting requirements, scope change, missing inputs).

## Report

Start the report with this header block, exactly:

```markdown
- Verdict: pass|revise|escalate
- Step: {step}
- Round: {round}

### Findings
1. [Actionable finding — required when Verdict is revise or escalate]
```

Then, for `code`, add the validation report:

```markdown
## Validation Report: [Plan Name]

### Implementation Status
✓ Phase 1: [Name] - Fully implemented
✓ Phase 2: [Name] - Fully implemented
⚠ Phase 3: [Name] - Partially implemented (see issues)

### Automated Verification Results
✓ Build passes: `turbo build`
✓ Tests pass: `turbo test`
✗ Linting issues: `turbo check` (3 warnings)

### Code Review Findings

#### Matches Plan
- [Finding]

#### Deviations From Plan
- [Deviation and assessment]

#### Potential Issues
- [Issue]

### Manual Testing Required
1. [Manual verification]

### Recommendations
- [Recommendation]
```

For document rubrics and the `docs` target, add a short checklist result instead: one line per checklist `id` with `✓` or `✗` and a brief reason; for `docs`, also list the documentation files reviewed.

## Posting

If `Post review document` is `yes`:
- Create a PM document titled `Review: {issue_id} - {step} (round {round})` with the full report.
- Write a local convenience copy to `thoughts/reviews/{issue_id}_{step}_round{round}_review.md`.

Always return the full report in your output.

## Important Guidelines

- Be thorough but practical.
- Run all automated checks for `code`.
- Document successes and issues.
- Think critically about whether the output solves the problem.
- Consider maintainability.
- Do not use subagents for review judgment; only discovery agents are allowed.

End every response with a clear outcome statement: completed successfully, awaiting user input, or failed with a concise reason.
