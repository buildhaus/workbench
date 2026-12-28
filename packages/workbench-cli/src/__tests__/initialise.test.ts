import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { existsSync } from "node:fs"
import type { OutputStream } from "crustjs"
import { runNonInteractiveInit, type InitOptions } from "../commands/initialise.ts"

const NAME = "workbench-gh-check-probe"
const REPOSITORY = "https://example.invalid/api"

const stream = Object.assign(() => {}, { write: () => true }) as unknown as OutputStream
const io = { stdout: stream, stderr: stream }

function initOptions(overrides: Partial<InitOptions>): InitOptions {
  return {
    name: NAME,
    source: "file:///missing-workbench-source",
    remote: false,
    tui: false,
    codeRepositories: [],
    resourceRepositories: [],
    codeBranch: "main",
    resourceBranch: "main",
    pm: "github-issues",
    ...overrides,
  } as InitOptions
}

// With an empty PATH, gh is missing, and so is git: a run that passes the gh check fails at the clone.
describe("init --no-tui gh check", () => {
  const originalPath = process.env.PATH

  beforeEach(() => {
    process.env.PATH = ""
  })

  afterEach(() => {
    process.env.PATH = originalPath
  })

  test.each([
    ["--remote", { remote: true, org: "probe" }],
    ["a code repository without --org", { codeRepositories: [REPOSITORY] }],
    ["a resource repository without --org", { resourceRepositories: [REPOSITORY] }],
  ])("requires gh before cloning with %s", async (_name, overrides) => {
    await expect(runNonInteractiveInit(initOptions(overrides), io)).rejects.toThrow(/cli\.github\.com/)
    expect(existsSync(NAME)).toBe(false)
  })

  test.each([
    ["no remote or repositories", {}],
    ["repositories with --org", { org: "probe", codeRepositories: [REPOSITORY] }],
  ])("does not require gh with %s", async (_name, overrides) => {
    expect(await runNonInteractiveInit(initOptions(overrides), io)).toBe(1)
  })
})
