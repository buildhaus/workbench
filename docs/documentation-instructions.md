# Workbench documentation instructions

These instructions apply when the documentation step runs in the Workbench repository. They tell the documentation agent what to update, where, and how.

## Audience

The documentation site is for engineers adopting Workbench in their own repositories. It explains installation, using the workflow and commands, configuring a workbench, and reference material for the CLI and settings. Contributor documentation stays in `CONTRIBUTING.md`, not on the site.

## Where the pages live

Pages live in `docs/src/content/docs/`, grouped by sidebar section:

- **Start here** — `docs/src/content/docs/start-here/`: What is Workbench, Installation, Your first issue.
- **Using it** — `docs/src/content/docs/using-it/`: The workflow, Slash commands, Agents, Reverting an issue, Syncing updates.
- **Configuring it** — `docs/src/content/docs/configuring-it/`: Workflow steps, Review gates and rubrics, Jev quality gate, GitHub Issues, Linear, ClickUp, Jira.
- **Reference** — `docs/src/content/docs/reference/`: CLI commands, `settings.yml`, Troubleshooting.

Navigation and page titles are configured in `docs/astro.config.mjs`. When you add a page, add it to the matching sidebar group there as well.

## Tone and language

Write for engineers adopting Workbench. Use clear, direct language and **Australian English** (for example "behaviour", "organisation", "customise").

## Page presentation

Pages should be easy to scan. Keep to these conventions when you add or change one:

- **Files** — pages are `.mdx`, so they can use Starlight components. Outside code, escape `{`, `}` and `<`, for example `\{status\}`.
- **Opening** — the frontmatter `description` is shown under the title as the lead. Follow it with a short introduction to the topic, not a description of what the page covers.
- **Paragraphs** — keep to one idea and about three sentences. Split longer explanations into subsections, lists or tables.
- **Steps** — use `<Steps>` for a procedure, and `<Tabs>` for alternatives such as GitHub Issues and Linear.
- **Tables** — use them for short values that readers compare. Do not put paragraphs in cells.
- **Problems and error messages** — use one `<details>` block per problem: the message or symptom as the `<summary>`, then **Cause:** and **What to do:**.
- **Asides** — keep `:::note`, `:::tip` and `:::caution` for what a reader must not miss.
- **Links** — link a topic once, where the reader needs it, and end with about four related pages as `<LinkCard>`s.

## What counts as a user-facing change

Update the site when a change affects what an engineer adopting Workbench sees or does, including:

- CLI commands, flags, options, prompts and completion behaviour;
- workflow steps, statuses, settings keys, defaults and the settings schema;
- agents, slash commands and their inputs or behaviour;
- supported project management tools and how they integrate;
- installation, prerequisites and upgrade or release behaviour;
- behaviour changes that alter what users observe.

Internal refactors, tests, CI configuration and build tooling changes alone need no documentation update. When in doubt, check whether an adopting engineer would notice the difference.

## Version notes

The site describes the behaviour on `main`. When a change is unreleased (the version bump has not merged yet), avoid stating a specific version number unless the released version already shows the new behaviour; describe the current behaviour on `main` instead.

## Placeholders and link checking

Pages that are still placeholders show a `caution` block saying the page is not written yet (`:::caution[Coming soon]`). Replace a placeholder with real content only when the change supplies that content, and do not remove a placeholder for an unrelated change.

Internal links must resolve. Use root-relative paths such as `/using-it/workflow/` (or relative page links) and check that linked pages exist. Run `cd docs && npm run build` from the repository root; the build runs `starlight-links-validator` and fails on a broken internal link.
