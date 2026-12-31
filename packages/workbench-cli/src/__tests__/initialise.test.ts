import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { load } from "js-yaml"
import type { OutputStream } from "crustjs"
import {
  executeInitialise,
  runNonInteractiveInit,
  type InitOptions,
  type InitialiseState,
} from "../commands/initialise.ts"
import type { InitProgress } from "../commands/init.ts"
import { missingReleaseTagMessage, releaseTag } from "../utils/source.ts"
import { readPackageVersion } from "../version.ts"

const NAME = "workbench-gh-check-probe"
const REPOSITORY = "https://example.invalid/api"
const TAG = releaseTag()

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

const noopProgress: InitProgress = {
  onLine: () => {},
  startThrottle: () => {},
  stopThrottle: () => {},
}

function git(cwd: string, args: string[]): string {
  const proc = Bun.spawnSync(["git", ...args], {
    cwd,
    env: process.env,
    stdout: "pipe",
    stderr: "pipe",
  })
  if (proc.exitCode !== 0) {
    throw new Error(`git ${args.join(" ")} failed: ${proc.stderr.toString()}`)
  }
  return proc.stdout.toString()
}

function write(dir: string, relativePath: string, content: string): void {
  const fullPath = join(dir, relativePath)
  mkdirSync(dirname(fullPath), { recursive: true })
  writeFileSync(fullPath, content)
}

function makeOrigin(
  dir: string,
  files: Record<string, string>,
  options: { branch?: string; tag?: string } = {}
): void {
  mkdirSync(dir, { recursive: true })
  git(dir, ["init", "-b", options.branch ?? "main"])
  for (const [path, content] of Object.entries(files)) write(dir, path, content)
  git(dir, ["add", "."])
  git(dir, ["commit", "-m", "initial"])
  if (options.tag) git(dir, ["tag", options.tag])
}

interface InitialiseWorld {
  startDir: string
  origin: string
  probe: string
}

async function withInitialiseWorld(
  run: (world: InitialiseWorld) => Promise<void>
): Promise<void> {
  const startDir = realpathSync(mkdtempSync(join(tmpdir(), "workbench-init-")))
  const configPath = join(startDir, "test-gitconfig")
  writeFileSync(
    configPath,
    "[user]\n\tname = Workbench Test\n\temail = workbench@example.test\n[commit]\n\tgpgsign = false\n"
  )
  const envKeys = ["GIT_CONFIG_GLOBAL", "GIT_CONFIG_NOSYSTEM", "GIT_ALLOW_PROTOCOL"] as const
  const previousEnv = Object.fromEntries(envKeys.map((key) => [key, process.env[key]]))
  const previousCwd = process.cwd()
  process.env.GIT_CONFIG_GLOBAL = configPath
  process.env.GIT_CONFIG_NOSYSTEM = "1"
  process.env.GIT_ALLOW_PROTOCOL = "file"
  try {
    const origin = join(startDir, "origin")
    const probe = join(startDir, "probe")
    process.chdir(startDir)
    await run({ startDir, origin, probe })
  } finally {
    process.chdir(previousCwd)
    for (const key of envKeys) {
      if (previousEnv[key] === undefined) delete process.env[key]
      else process.env[key] = previousEnv[key]
    }
    rmSync(startDir, { recursive: true, force: true })
  }
}

function readConfigFile(dir: string): Record<string, unknown> {
  return load(readFileSync(join(dir, ".workbench/config.yaml"), "utf-8")) as Record<string, unknown>
}

function state(overrides: Partial<InitialiseState> = {}): InitialiseState {
  return { name: "probe", source: "buildhaus/workbench", ...overrides }
}

const baseOriginFiles = {
  "README.md": "readme\n",
  ".workbench/settings.yml": "project_management: github-issues\n",
}

describe("executeInitialise", () => {
  test("clones the release tag for the official source and records it", async () => {
    await withInitialiseWorld(async ({ origin, probe }) => {
      makeOrigin(origin, baseOriginFiles, { tag: TAG })
      writeFileSync(join(origin, "README.md"), "newer main\n")
      git(origin, ["add", "-A"])
      git(origin, ["commit", "-m", "newer"])
      const lines: string[] = []
      const progress: InitProgress = {
        ...noopProgress,
        onLine: (line) => lines.push(line),
      }

      const result = await executeInitialise(state(), progress, {
        officialCloneUrl: `file://${origin}`,
      })

      expect(result.success).toBe(true)
      expect(readFileSync(join(probe, "README.md"), "utf-8")).toBe("readme\n")
      const config = readConfigFile(probe)
      expect(config.source).toEqual({ repository: "buildhaus/workbench", branch: TAG })
      expect(process.cwd()).toBe(probe)
      expect(lines.join("\n")).not.toContain("detached HEAD")
    })
  })

  test("fails with the missing tag message, leaves no folder and restores cwd", async () => {
    await withInitialiseWorld(async ({ startDir, origin, probe }) => {
      makeOrigin(origin, baseOriginFiles)

      const result = await executeInitialise(state(), noopProgress, {
        officialCloneUrl: `file://${origin}`,
      })

      expect(result.success).toBe(false)
      expect(result.error).toBe(missingReleaseTagMessage(TAG))
      expect(existsSync(probe)).toBe(false)
      expect(process.cwd()).toBe(startDir)
    })
  })

  test("reports a generic clone failure for an official source without calling it a missing tag", async () => {
    await withInitialiseWorld(async ({ startDir, probe }) => {
      const result = await executeInitialise(state(), noopProgress, {
        officialCloneUrl: "file:///missing-workbench-source",
      })

      expect(result.success).toBe(false)
      expect(result.error).toBeDefined()
      expect(result.error).not.toContain("Release tag")
      expect(result.error).not.toContain("not found in buildhaus/workbench")
      expect(existsSync(probe)).toBe(false)
      expect(process.cwd()).toBe(startDir)
    })
  })

  test("clones a custom source's default branch and records it", async () => {
    await withInitialiseWorld(async ({ origin, probe }) => {
      makeOrigin(origin, baseOriginFiles, { branch: "trunk" })
      const source = `file://${origin}`

      const result = await executeInitialise(state({ source }), noopProgress)

      expect(result.success).toBe(true)
      const config = readConfigFile(probe)
      expect(config.source).toEqual({ repository: source, branch: "trunk" })
    })
  })

  test("removes the target folder and restores cwd when cleanup fails after cloning", async () => {
    await withInitialiseWorld(async ({ startDir, origin, probe }) => {
      makeOrigin(origin, {
        "README.md": "readme\n",
        ".workbench/settings.yml": "- not a mapping\n",
      })

      const result = await executeInitialise(state({ source: `file://${origin}` }), noopProgress)

      expect(result.success).toBe(false)
      expect(result.error).toContain("Invalid .workbench/settings.yml")
      expect(existsSync(probe)).toBe(false)
      expect(process.cwd()).toBe(startDir)
    })
  })

  test("releaseTag default matches the package version", () => {
    expect(TAG).toBe(`v${readPackageVersion()}`)
  })
})
