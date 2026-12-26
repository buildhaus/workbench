# Contributing to workbench

Thank you for your interest in contributing! This document covers how to get set up, the project structure, and how to submit changes.

## Who uses this

workbench is built and used by the [buildhaus](https://buildhaus.ai) team internally and is open for community contributions.

## Project structure

```
workbench/
├── packages/
│   └── workbench-cli/   # The `workbench` CLI tool (TypeScript, Bun)
├── projects/            # Git submodules for code repos
├── resources/           # Git submodules for documentation repos
├── scripts/             # Helper scripts
└── thoughts/            # Planning notes and research docs
```

## Setting up locally

**Prerequisites:**
- [Bun](https://bun.sh) installed
- [gh CLI](https://cli.github.com) installed and authenticated

```bash
git clone https://github.com/buildhaus/workbench.git
cd workbench/packages/workbench-cli
bun install
```

## Development workflow

All CLI source lives in `packages/workbench-cli/src/`.

```bash
# Type-check
bun tsc --noEmit

# Build
bun run build

# Run directly without building
bun run src/index.ts --help

# Smoke test the built output
./dist/index.js --help
```

## Documentation site

The user documentation lives in `docs/`, a self-contained [Astro Starlight](https://starlight.astro.build) site with its own dependencies and lockfile. Building it needs Node 22.23.4 or later (the CLI itself uses Bun). Contributor documentation stays in `CONTRIBUTING.md`, not on the site.

```bash
cd docs
npm install
npm run dev    # local preview with hot reload
npm run build  # production build; also checks internal links
```

The site is served from the root of `workbench.buildhaus.ai` and is deployed to GitHub Pages by `.github/workflows/docs.yml` as part of each release, after npm and JSR have succeeded. It can also be published by hand with the **Docs** workflow. Deployments run from release tags, so the `github-pages` environment must allow `v*` tags. A pull request that touches `docs/` runs the build and the internal link check, and a broken internal link fails the check.

## Submitting a pull request

1. Fork the repo and create a branch from `main`.
2. Make your changes in `packages/workbench-cli/src/`.
3. Run type-check and build to make sure nothing is broken.
4. Open a PR against `main` — the CI workflow will run automatically.
5. Describe what you changed and why in the PR description.

## Releases

Release notes are kept in a draft [GitHub release](https://github.com/buildhaus/workbench/releases) that is updated each time a PR merges to `main`. Every merged PR is listed by title.

### How PRs are grouped

A PR's title sets its label, and the label sets its group:

| Title starts with | Label | Group |
|---|---|---|
| `feat:`, or Add, Introduce, Implement, Support, Enable, Ship, Enhance, Improve, Automate, Create, Allow | `enhancement` | Features |
| `fix:`, or Fix, Resolve, Correct, Prevent, Restore, Harden | `bug` | Fixes |
| anything else | none | Other |

PRs from this repository are labelled when they open, and PRs from forks when they merge. To correct a group, change the label. An existing `enhancement` or `bug` label is never replaced. If you change a PR's title after it has been labelled, the label doesn't change, so update it by hand if the group is now wrong. If the PR has already merged, the draft picks up the change at the next merge, or when you run the **Release draft** workflow.

### Making a release

Maintainers can release in either of two ways. Both publish to [npm](https://www.npmjs.com/package/@buildhaus/workbench), [JSR](https://jsr.io/@buildhaus/workbench), GitHub Releases and the documentation site. The draft is called `vNext` until the version bump merges, and must not be published under that name.

**With the release script.** From `packages/workbench-cli`, on an up-to-date `main`:

```bash
./scripts/release.sh patch   # or minor, or major
```

This bumps the version, commits, tags and pushes. Once npm and JSR have succeeded, the GitHub release is published and the documentation site is deployed. Its notes are regenerated, so any edits you made to the draft are lost.

**From GitHub.** Use this way if you want to edit the notes. You must be a member of the JSR `buildhaus` scope.

1. Merge a PR that sets the new version in both `packages/workbench-cli/package.json` and `packages/workbench-cli/jsr.json`. Edit the files by hand: the `npm version` scripts also create a tag.
2. Wait for the draft to change from `vNext` to the new version, then edit the notes if you need to. The next merge to `main` overwrites your edits.
3. Publish the draft without changing its tag. This creates the tag, which starts the npm and JSR publish and the documentation site deployment.

If you publish before the version PR merges, the publish workflow fails and nothing reaches npm or JSR. Delete the release and its tag, then start again.

### If a release fails

1. **Only the `github-release` job failed.** Choose **Re-run failed jobs**.
2. **Only the `docs` job failed.** Choose **Re-run failed jobs**. The documentation site is deployed again without publishing to npm or JSR.
3. **It failed before npm accepted the version.**
   - If the GitHub release is already public, delete it.
   - Delete the tag on GitHub and locally: `git push origin --delete v<version>` and `git tag -d v<version>`. A leftover local tag would be pushed again by `release.sh`, which uses `--tags`.
   - Merge the fix, then tag the updated `main` with the same version and push only that tag: `git tag v<version> && git push origin v<version>`.
   - Don't run `release.sh` again for this version, because it bumps the version.
4. **npm accepted the version, but JSR failed.** Keep the tag, because npm won't accept the same version twice. **Re-run failed jobs** won't work either, because it repeats the npm step. From the tagged commit, in `packages/workbench-cli`, run `bunx jsr publish --allow-slow-types`. Then, if the GitHub release isn't public yet, set the draft's tag and name to that version and publish it.

## Reporting bugs

Open an issue using the [bug report template](https://github.com/buildhaus/workbench/issues/new?template=bug_report.md).

## Code of Conduct

Please read and follow our [Code of Conduct](CODE_OF_CONDUCT.md).
