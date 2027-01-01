import { describe, expect, test } from "bun:test"
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { executeSync, type SyncResult } from "../commands/sync.ts"
import { hashFile, writeSyncManifest } from "../utils/syncManifest.ts"
import { releaseTag } from "../utils/source.ts"

const SOURCE_REPO = "buildhaus/workbench"
const TAG = releaseTag()
const SYNC_PATHS = [".opencode", "README.md", "AGENTS.md"]

interface SyncWorld {
  root: string
  source: string
  workbench: string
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

function writeFiles(dir: string, files: Record<string, string>): void {
  for (const [path, content] of Object.entries(files)) write(dir, path, content)
}

function settingsYaml(pm = "github-issues", paths: string[] = SYNC_PATHS): string {
  return `project_management: ${pm}\nsync:\n  paths:\n${paths.map((p) => `    - ${p}`).join("\n")}\n`
}

function configYaml(): string {
  return `source:\n  repository: ${SOURCE_REPO}\n  branch: main\ngithub:\n  org: probe\ncodes: []\nresources: []\n`
}

function initRepo(dir: string, commitMessage: string): void {
  mkdirSync(dir, { recursive: true })
  git(dir, ["init", "-b", "main"])
  git(dir, ["add", "."])
  git(dir, ["commit", "-m", commitMessage])
}

function commitAll(dir: string, message: string): void {
  git(dir, ["add", "-A"])
  git(dir, ["commit", "-m", message])
}

function convertWorktreeToCrlf(dir: string): void {
  git(dir, ["config", "core.autocrlf", "true"])
  for (const file of [
    ".workbench/config.yaml",
    ".workbench/settings.yml",
    ".workbench/sync-manifest.json",
    ".opencode/opencode.json",
    "README.md",
    "AGENTS.md",
  ]) {
    rmSync(join(dir, file), { force: true })
  }
  git(dir, ["checkout", "--", "."])
}

function recordManifest(dir: string, paths: string[]): Record<string, string> {
  const entries: Record<string, string> = {}
  for (const path of paths) {
    if (existsSync(join(dir, path))) entries[path] = hashFile(join(dir, path))
  }
  writeSyncManifest(dir, entries)
  return entries
}

function linearOpencodeText(): string {
  return `${JSON.stringify(
    {
      mcp: {
        servers: {
          linear: {
            type: "remote",
            url: "https://mcp.linear.app/mcp",
            codemode: false,
          },
        },
      },
    },
    null,
    2
  )}\n`
}

function setupLinearWorkbench(world: SyncWorld): void {
  writeFileSync(join(world.workbench, ".opencode/opencode.json"), linearOpencodeText())
  recordManifest(world.workbench, [".opencode/opencode.json", "README.md", "AGENTS.md"])
  commitAll(world.workbench, "add linear server")
}

function baseSourceFiles(overrides: Record<string, string> = {}): Record<string, string> {
  return {
    ".workbench/settings.yml": settingsYaml(),
    ".opencode/opencode.json": '{\n  "mcp": {\n    "servers": {}\n  }\n}\n',
    "README.md": "readme\n",
    "AGENTS.md": "agents\n",
    ...overrides,
  }
}

function makeSource(root: string, overrides: Record<string, string> = {}): string {
  const dir = join(root, "source")
  writeFiles(dir, baseSourceFiles(overrides))
  initRepo(dir, "initial")
  git(dir, ["tag", TAG])
  return dir
}

interface WorkbenchOptions {
  pm?: string
  overrides?: Record<string, string>
  sourceOverrides?: Record<string, string>
  manifestEntries?: Record<string, string> | null
  manifestPaths?: string[]
}

function makeWorkbench(root: string, options: WorkbenchOptions = {}): SyncWorld {
  const source = makeSource(root, options.sourceOverrides)
  const workbench = join(root, "workbench")
  const files: Record<string, string> = {
    ".workbench/config.yaml": configYaml(),
    ".workbench/settings.yml": settingsYaml(options.pm ?? "github-issues"),
    ".opencode/opencode.json": '{\n  "mcp": {\n    "servers": {}\n  }\n}\n',
    "README.md": "readme\n",
    "AGENTS.md": "agents\n",
  }
  writeFiles(workbench, files)
  if (options.manifestEntries) {
    writeSyncManifest(workbench, options.manifestEntries)
  } else if (options.manifestEntries !== null) {
    recordManifest(workbench, options.manifestPaths ?? [".opencode/opencode.json", "README.md", "AGENTS.md"])
  }
  initRepo(workbench, "Source Import")
  if (options.overrides) {
    writeFiles(workbench, options.overrides)
    commitAll(workbench, "local changes")
  }
  return { root, source, workbench }
}

async function withSyncWorld(
  options: WorkbenchOptions,
  run: (world: SyncWorld) => Promise<void>
): Promise<void> {
  const root = mkdtempSync(join(tmpdir(), "workbench-sync-"))
  const configPath = join(root, "gitconfig")
  writeFileSync(
    configPath,
    "[user]\n\tname = Workbench Test\n\temail = workbench@example.test\n[commit]\n\tgpgsign = false\n[core]\n\tautocrlf = false\n"
  )
  const envKeys = ["GIT_CONFIG_GLOBAL", "GIT_CONFIG_NOSYSTEM", "GIT_ALLOW_PROTOCOL"] as const
  const previousEnv = Object.fromEntries(envKeys.map((key) => [key, process.env[key]]))
  process.env.GIT_CONFIG_GLOBAL = configPath
  process.env.GIT_CONFIG_NOSYSTEM = "1"
  process.env.GIT_ALLOW_PROTOCOL = "file"
  try {
    const world = makeWorkbench(root, options)
    await run(world)
  } finally {
    for (const key of envKeys) {
      if (previousEnv[key] === undefined) delete process.env[key]
      else process.env[key] = previousEnv[key]
    }
    rmSync(root, { recursive: true, force: true })
  }
}

interface RunOutcome {
  result: SyncResult
  output: string
  prompts: string[]
  commitCount: number
}

async function runSync(
  world: SyncWorld,
  options: { force?: boolean; accept?: boolean; sourceUrl?: string } = {}
): Promise<RunOutcome> {
  const before = Number(git(world.workbench, ["rev-list", "--count", "HEAD"]).trim())
  const previousCwd = process.cwd()
  const logs: string[] = []
  const prompts: string[] = []
  const originalLog = console.log
  console.log = (...args: unknown[]) => logs.push(args.map(String).join(" "))
  process.chdir(world.workbench)
  try {
    const result = await executeSync({
      force: options.force,
      sourceUrl: options.sourceUrl ?? `file://${world.source}`,
      confirm: async (prompt) => {
        prompts.push(prompt)
        return options.accept ?? true
      },
    })
    const after = Number(git(world.workbench, ["rev-list", "--count", "HEAD"]).trim())
    return { result, output: logs.join("\n"), prompts, commitCount: after - before }
  } finally {
    process.chdir(previousCwd)
    console.log = originalLog
  }
}

describe("executeSync", () => {
  test("updates managed files, re-adds the tracker server, updates the manifest and commits", async () => {
    await withSyncWorld(
      {
        pm: "linear",
        sourceOverrides: {
          ".opencode/opencode.json": '{\n  "skills": []\n}\n',
          "README.md": "readme v2\n",
        },
      },
      async (world) => {
        // Source opencode has empty mcp servers; target file initially matches.
        writeFileSync(
          join(world.source, ".opencode/opencode.json"),
          '{\n  "mcp": {\n    "servers": {}\n  },\n  "skills": []\n}\n'
        )
        commitAll(world.source, "upgrade")
        git(world.source, ["tag", "-f", TAG])

        const outcome = await runSync(world)
        expect(outcome.result.success).toBe(true)
        expect(outcome.result.commitMessage).toBe(`chore: sync workbench from buildhaus/workbench@${TAG}`)
        expect(readFileSync(join(world.workbench, "README.md"), "utf-8")).toBe("readme v2\n")
        const opencodeText = readFileSync(join(world.workbench, ".opencode/opencode.json"), "utf-8")
        const opencode = JSON.parse(opencodeText)
        expect(opencode.mcp.servers.linear).toEqual({
          type: "remote",
          url: "https://mcp.linear.app/mcp",
          codemode: false,
        })
        expect(opencode.skills).toEqual([])
        const manifest = JSON.parse(
          readFileSync(join(world.workbench, ".workbench/sync-manifest.json"), "utf-8")
        ) as Record<string, string>
        expect(manifest[".opencode/opencode.json"]).toBe(hashFile(join(world.workbench, ".opencode/opencode.json")))
        expect(manifest["README.md"]).toBe(hashFile(join(world.workbench, "README.md")))
        expect(git(world.workbench, ["status", "--porcelain"]).trim()).toBe("")
        expect(git(world.workbench, ["log", "-1", "--pretty=%s"]).trim()).toBe(
          outcome.result.commitMessage
        )
        expect(outcome.output).toContain("✅ Sync complete. Commit created:")
      }
    )
  })

  test("adds a missing tracker server when opencode.json matches the source and is not skipped", async () => {
    await withSyncWorld({ pm: "linear" }, async (world) => {
      const outcome = await runSync(world)
      expect(outcome.result.success).toBe(true)
      expect(outcome.result.skipped).toEqual([])
      const opencode = JSON.parse(
        readFileSync(join(world.workbench, ".opencode/opencode.json"), "utf-8")
      )
      expect(opencode.mcp.servers.linear).toEqual({
        type: "remote",
        url: "https://mcp.linear.app/mcp",
        codemode: false,
      })
      const manifest = JSON.parse(
        readFileSync(join(world.workbench, ".workbench/sync-manifest.json"), "utf-8")
      ) as Record<string, string>
      expect(manifest[".opencode/opencode.json"]).toBe(
        hashFile(join(world.workbench, ".opencode/opencode.json"))
      )
      expect(outcome.commitCount).toBe(1)
      expect(git(world.workbench, ["status", "--porcelain"]).trim()).toBe("")
    })
  })

  test("re-applies the jira tracker server to opencode.json", async () => {
    await withSyncWorld({ pm: "jira" }, async (world) => {
      const outcome = await runSync(world)
      expect(outcome.result.success).toBe(true)
      const opencode = JSON.parse(
        readFileSync(join(world.workbench, ".opencode/opencode.json"), "utf-8")
      )
      expect(opencode.mcp.servers.jira).toEqual({
        type: "remote",
        url: "https://mcp.atlassian.com/v2/mcp",
        codemode: false,
      })
    })
  })

  test("skips a locally changed file, keeps its hash, and reports the --force hint", async () => {
    await withSyncWorld(
      {
        sourceOverrides: { "README.md": "readme v2\n", "AGENTS.md": "agents v2\n" },
        overrides: { "AGENTS.md": "my local agents\n" },
      },
      async (world) => {
        const beforeManifest = JSON.parse(
          readFileSync(join(world.workbench, ".workbench/sync-manifest.json"), "utf-8")
        ) as Record<string, string>

        const first = await runSync(world)
        expect(first.result.success).toBe(true)
        expect(first.result.skipped).toEqual([
          { path: "AGENTS.md", reason: "locally changed" },
        ])
        expect(readFileSync(join(world.workbench, "AGENTS.md"), "utf-8")).toBe("my local agents\n")
        expect(readFileSync(join(world.workbench, "README.md"), "utf-8")).toBe("readme v2\n")
        const afterManifest = JSON.parse(
          readFileSync(join(world.workbench, ".workbench/sync-manifest.json"), "utf-8")
        ) as Record<string, string>
        expect(afterManifest["AGENTS.md"]).toBe(beforeManifest["AGENTS.md"])
        expect(afterManifest["README.md"]).toBe(hashFile(join(world.workbench, "README.md")))
        expect(first.output).toContain("  ⚠  Skipped AGENTS.md (locally changed)")
        expect(first.output).toContain(
          "1 file(s) skipped because of local changes. Your workbench may now mix source versions."
        )
        expect(first.output).toContain("Run `workbench sync --force` to overwrite local changes with the source version.")
        expect(git(world.workbench, ["status", "--porcelain"]).trim()).toBe("")

        const second = await runSync(world)
        expect(second.result.upToDate).toBe(true)
        expect(second.result.skipped).toEqual([
          { path: "AGENTS.md", reason: "locally changed" },
        ])
        expect(second.commitCount).toBe(0)
        expect(second.output).toContain("already up to date")
        expect(second.output).toContain("  ⚠  Skipped AGENTS.md (locally changed)")
      }
    )
  })

  test("skips a locally deleted file, does not restore it, and --force restores it", async () => {
    await withSyncWorld({}, async (world) => {
      rmSync(join(world.workbench, "AGENTS.md"))
      commitAll(world.workbench, "delete agents")

      const normal = await runSync(world)
      expect(normal.result.success).toBe(true)
      expect(normal.result.skipped).toEqual([{ path: "AGENTS.md", reason: "deleted locally" }])
      expect(existsSync(join(world.workbench, "AGENTS.md"))).toBe(false)

      const forced = await runSync(world, { force: true })
      expect(forced.result.success).toBe(true)
      expect(forced.result.skipped).toEqual([])
      expect(readFileSync(join(world.workbench, "AGENTS.md"), "utf-8")).toBe("agents\n")
      expect(git(world.workbench, ["status", "--porcelain"]).trim()).toBe("")
    })
  })

  test("skips a colliding new upstream file and --force overwrites it", async () => {
    await withSyncWorld(
      {
        sourceOverrides: { ".opencode/new-server.md": "upstream\n" },
        overrides: { ".opencode/new-server.md": "local\n" },
      },
      async (world) => {
        const normal = await runSync(world)
        expect(normal.result.success).toBe(true)
        expect(normal.result.skipped).toEqual([
          { path: ".opencode/new-server.md", reason: "local file differs from source; no recorded hash" },
        ])
        expect(readFileSync(join(world.workbench, ".opencode/new-server.md"), "utf-8")).toBe("local\n")

        const forced = await runSync(world, { force: true })
        expect(forced.result.success).toBe(true)
        expect(readFileSync(join(world.workbench, ".opencode/new-server.md"), "utf-8")).toBe("upstream\n")
        expect(forced.output).toContain("  .opencode/new-server.md")
      }
    )
  })

  test("keeps skipping a colliding file on later syncs after a sync commit contains it", async () => {
    await withSyncWorld(
      {
        sourceOverrides: {
          ".opencode/new-server.md": "upstream\n",
          "README.md": "readme v2\n",
        },
        overrides: { ".opencode/new-server.md": "local\n" },
      },
      async (world) => {
        const first = await runSync(world)
        expect(first.result.success).toBe(true)
        expect(first.result.skipped).toEqual([
          { path: ".opencode/new-server.md", reason: "local file differs from source; no recorded hash" },
        ])
        expect(first.commitCount).toBe(1)
        expect(readFileSync(join(world.workbench, ".opencode/new-server.md"), "utf-8")).toBe("local\n")

        const second = await runSync(world)
        expect(second.result.success).toBe(true)
        expect(second.result.skipped).toEqual([
          { path: ".opencode/new-server.md", reason: "local file differs from source; no recorded hash" },
        ])
        expect(second.commitCount).toBe(0)
        expect(readFileSync(join(world.workbench, ".opencode/new-server.md"), "utf-8")).toBe("local\n")
      }
    )
  })

  test("skips a colliding file on the first sync of an existing workbench whose last sync commit contains it", async () => {
    await withSyncWorld(
      {
        sourceOverrides: { ".opencode/mine.md": "upstream\n" },
        overrides: { ".opencode/mine.md": "local\n" },
        manifestEntries: null,
      },
      async (world) => {
        writeFileSync(join(world.workbench, "README.md"), "old synced\n")
        commitAll(world.workbench, "chore: sync workbench from buildhaus/workbench@old1234")

        const outcome = await runSync(world)
        expect(outcome.result.success).toBe(true)
        expect(outcome.result.skipped).toEqual([
          { path: ".opencode/mine.md", reason: "local file differs from source; no recorded hash" },
        ])
        expect(readFileSync(join(world.workbench, ".opencode/mine.md"), "utf-8")).toBe("local\n")
      }
    )
  })

  test("keeps skipping a colliding file after the manifest is deleted", async () => {
    await withSyncWorld(
      {
        sourceOverrides: {
          ".opencode/new-server.md": "upstream\n",
          "README.md": "readme v2\n",
        },
        overrides: { ".opencode/new-server.md": "local\n" },
      },
      async (world) => {
        const first = await runSync(world)
        expect(first.result.success).toBe(true)
        expect(first.commitCount).toBe(1)

        rmSync(join(world.workbench, ".workbench/sync-manifest.json"), { force: true })
        commitAll(world.workbench, "delete manifest")

        const second = await runSync(world)
        expect(second.result.success).toBe(true)
        expect(second.result.skipped).toEqual([
          { path: ".opencode/new-server.md", reason: "local file differs from source; no recorded hash" },
        ])
        expect(readFileSync(join(world.workbench, ".opencode/new-server.md"), "utf-8")).toBe("local\n")
      }
    )
  })

  test("adopts an identical local file silently and records its hash", async () => {
    await withSyncWorld(
      {
        manifestEntries: {},
      },
      async (world) => {

        const outcome = await runSync(world)
        expect(outcome.result.success).toBe(true)
        expect(outcome.result.skipped).toEqual([])
        expect(outcome.output).not.toContain("Skipped")
        const manifest = JSON.parse(
          readFileSync(join(world.workbench, ".workbench/sync-manifest.json"), "utf-8")
        ) as Record<string, string>
        expect(manifest["AGENTS.md"]).toBe(hashFile(join(world.workbench, "AGENTS.md")))
        expect(manifest["README.md"]).toBe(hashFile(join(world.workbench, "README.md")))
      }
    )
  })

  test("force requires a clean tree, lists overwrites and rebuilds a corrupt manifest", async () => {
    await withSyncWorld(
      {
        overrides: {
          "README.md": "locally edited\n",
          ".workbench/sync-manifest.json": "{corrupt",
          "user-only.txt": "keep me\n",
        },
      },
      async (world) => {
        writeFileSync(join(world.workbench, "dirty.txt"), "dirty\n")
        const dirty = await runSync(world, { force: true })
        expect(dirty.result.success).toBe(false)
        expect(dirty.result.error).toContain("Working tree is not clean")
        expect(dirty.prompts).toEqual([])
        rmSync(join(world.workbench, "dirty.txt"))

        const forced = await runSync(world, { force: true })
        expect(forced.result.success).toBe(true)
        expect(forced.output).toContain("Files to overwrite:")
        expect(forced.output).toContain("  README.md")
        expect(forced.output).not.toContain("  AGENTS.md")
        expect(readFileSync(join(world.workbench, "README.md"), "utf-8")).toBe("readme\n")
        expect(readFileSync(join(world.workbench, "user-only.txt"), "utf-8")).toBe("keep me\n")
        const manifest = JSON.parse(
          readFileSync(join(world.workbench, ".workbench/sync-manifest.json"), "utf-8")
        ) as Record<string, string>
        expect(manifest["README.md"]).toBe(hashFile(join(world.workbench, "README.md")))
        expect(Object.keys(manifest).sort()).toEqual([
          ".opencode/opencode.json",
          "AGENTS.md",
          "README.md",
        ])
      }
    )
  })

  test("force reports (none) and stays up to date when nothing differs", async () => {
    await withSyncWorld({}, async (world) => {
      const outcome = await runSync(world, { force: true })
      expect(outcome.result.success).toBe(true)
      expect(outcome.result.upToDate).toBe(true)
      expect(outcome.result.skipped).toEqual([])
      expect(outcome.output).toContain("Files to overwrite:")
      expect(outcome.output).toContain("  (none)")
      expect(outcome.commitCount).toBe(0)
    })
  })

  test("force succeeds with a missing manifest and rebuilds it", async () => {
    await withSyncWorld({ manifestEntries: null }, async (world) => {
      expect(existsSync(join(world.workbench, ".workbench/sync-manifest.json"))).toBe(false)
      const outcome = await runSync(world, { force: true })
      expect(outcome.result.success).toBe(true)
      expect(existsSync(join(world.workbench, ".workbench/sync-manifest.json"))).toBe(true)
      const manifest = JSON.parse(
        readFileSync(join(world.workbench, ".workbench/sync-manifest.json"), "utf-8")
      ) as Record<string, string>
      expect(manifest["README.md"]).toBe(hashFile(join(world.workbench, "README.md")))
    })
  })

  test("normal sync fails on a corrupt manifest before writing any file", async () => {
    await withSyncWorld(
      {
        sourceOverrides: { "README.md": "readme v2\n" },
        overrides: { ".workbench/sync-manifest.json": "{corrupt" },
      },
      async (world) => {
        const outcome = await runSync(world)
        expect(outcome.result.success).toBe(false)
        expect(outcome.result.error).toMatch(/^Error: Failed to read \.workbench\/sync-manifest\.json:/)
        expect(readFileSync(join(world.workbench, "README.md"), "utf-8")).toBe("readme\n")
        expect(outcome.prompts).toEqual([])
      }
    )
  })

  test("normal sync fails on malformed local settings before writing any file", async () => {
    await withSyncWorld(
      {
        sourceOverrides: { "README.md": "readme v2\n" },
        overrides: { ".workbench/settings.yml": "project_management: [unterminated\n" },
      },
      async (world) => {
        const outcome = await runSync(world)
        expect(outcome.result.success).toBe(false)
        expect(outcome.result.error).toMatch(/^Error: Failed to read \.workbench\/settings\.yml:/)
        expect(readFileSync(join(world.workbench, "README.md"), "utf-8")).toBe("readme\n")
      }
    )
  })

  test("missing local settings behaves as github-issues and sync never creates .mcp.json", async () => {
    await withSyncWorld(
      {
        sourceOverrides: {
          ".opencode/opencode.json": '{\n  "mcp": {\n    "servers": {}\n  },\n  "v": 2\n}\n',
          ".mcp.json": '{"mcpServers":{"linear":{}}}\n',
          "README.md": "readme v2\n",
        },
        overrides: { ".mcp.json": '{"mcpServers":{"mine":{}}}\n' },
        manifestEntries: null,
      },
      async (world) => {
        rmSync(join(world.workbench, ".workbench/settings.yml"))
        commitAll(world.workbench, "remove settings")

        const outcome = await runSync(world)
        expect(outcome.result.success).toBe(true)
        expect(JSON.parse(readFileSync(join(world.workbench, ".opencode/opencode.json"), "utf-8")).mcp.servers)
          .toEqual({})
        expect(readFileSync(join(world.workbench, ".mcp.json"), "utf-8")).toBe(
          '{"mcpServers":{"mine":{}}}\n'
        )
        expect(readFileSync(join(world.workbench, "README.md"), "utf-8")).toBe("readme v2\n")
      }
    )
  })

  test("commits a manifest-only change with the sync message", async () => {
    await withSyncWorld({ manifestEntries: {} }, async (world) => {
      const outcome = await runSync(world)
      expect(outcome.result.success).toBe(true)
      expect(outcome.result.commitMessage).toBe(`chore: sync workbench from buildhaus/workbench@${TAG}`)
      expect(outcome.commitCount).toBe(1)
      expect(outcome.output).toContain("✅ Sync complete. Commit created:")
      const committed = git(world.workbench, ["show", "--name-only", "--pretty=format:", "HEAD"])
      expect(committed.trim()).toBe(".workbench/sync-manifest.json")
    })
  })

  test("reports up to date with no commit when nothing at all changes", async () => {
    await withSyncWorld({}, async (world) => {
      const outcome = await runSync(world)
      expect(outcome.result.success).toBe(true)
      expect(outcome.result.upToDate).toBe(true)
      expect(outcome.commitCount).toBe(0)
      expect(outcome.output).toContain("✅ Your workbench is already up to date.")
    })
  })

  test("updates cleanly in a CRLF checkout when the source changed", async () => {
    await withSyncWorld({ sourceOverrides: { "README.md": "readme v2\n" } }, async (world) => {
      convertWorktreeToCrlf(world.workbench)
      expect(readFileSync(join(world.workbench, "README.md"), "utf-8")).toContain("\r\n")
      expect(readFileSync(join(world.workbench, ".workbench/sync-manifest.json"), "utf-8")).toContain(
        "\r\n"
      )

      const outcome = await runSync(world)
      expect(outcome.result.success).toBe(true)
      expect(outcome.result.skipped).toEqual([])
      expect(outcome.commitCount).toBe(1)
      expect(readFileSync(join(world.workbench, "README.md"), "utf-8")).toBe("readme v2\n")
      expect(git(world.workbench, ["status", "--porcelain"]).trim()).toBe("")
    })
  })

  test("reports up to date in a CRLF checkout when nothing changed", async () => {
    await withSyncWorld({}, async (world) => {
      convertWorktreeToCrlf(world.workbench)
      expect(readFileSync(join(world.workbench, "README.md"), "utf-8")).toContain("\r\n")
      expect(readFileSync(join(world.workbench, ".workbench/sync-manifest.json"), "utf-8")).toContain(
        "\r\n"
      )

      const outcome = await runSync(world)
      expect(outcome.result.success).toBe(true)
      expect(outcome.result.upToDate).toBe(true)
      expect(outcome.result.skipped).toEqual([])
      expect(outcome.commitCount).toBe(0)
      expect(outcome.output).toContain("✅ Your workbench is already up to date.")
      expect(git(world.workbench, ["status", "--porcelain"]).trim()).toBe("")
    })
  })

  test("reports up to date in a CRLF checkout for linear when nothing changed", async () => {
    await withSyncWorld({ pm: "linear" }, async (world) => {
      setupLinearWorkbench(world)
      convertWorktreeToCrlf(world.workbench)
      expect(readFileSync(join(world.workbench, ".opencode/opencode.json"), "utf-8")).toContain(
        "\r\n"
      )

      const outcome = await runSync(world)
      expect(outcome.result.success).toBe(true)
      expect(outcome.result.upToDate).toBe(true)
      expect(outcome.result.skipped).toEqual([])
      expect(outcome.commitCount).toBe(0)
      const opencode = JSON.parse(
        readFileSync(join(world.workbench, ".opencode/opencode.json"), "utf-8")
      )
      expect(opencode.mcp.servers.linear).toEqual({
        type: "remote",
        url: "https://mcp.linear.app/mcp",
        codemode: false,
      })
      expect(git(world.workbench, ["status", "--porcelain"]).trim()).toBe("")
    })
  })

  test("reports up to date in a CRLF checkout for linear with --force", async () => {
    await withSyncWorld({ pm: "linear" }, async (world) => {
      setupLinearWorkbench(world)
      convertWorktreeToCrlf(world.workbench)

      const outcome = await runSync(world, { force: true })
      expect(outcome.result.success).toBe(true)
      expect(outcome.result.upToDate).toBe(true)
      expect(outcome.result.skipped).toEqual([])
      expect(outcome.commitCount).toBe(0)
      const opencode = JSON.parse(
        readFileSync(join(world.workbench, ".opencode/opencode.json"), "utf-8")
      )
      expect(opencode.mcp.servers.linear.url).toBe("https://mcp.linear.app/mcp")
      expect(git(world.workbench, ["status", "--porcelain"]).trim()).toBe("")
    })
  })

  test("reports up to date in a CRLF checkout with --force", async () => {
    await withSyncWorld({}, async (world) => {
      convertWorktreeToCrlf(world.workbench)
      expect(readFileSync(join(world.workbench, "README.md"), "utf-8")).toContain("\r\n")

      const outcome = await runSync(world, { force: true })
      expect(outcome.result.success).toBe(true)
      expect(outcome.result.upToDate).toBe(true)
      expect(outcome.result.skipped).toEqual([])
      expect(outcome.commitCount).toBe(0)
      expect(outcome.output).toContain("✅ Your workbench is already up to date.")
      expect(git(world.workbench, ["status", "--porcelain"]).trim()).toBe("")
    })
  })

  test("declining confirmation aborts without local changes", async () => {
    await withSyncWorld(
      { sourceOverrides: { "README.md": "readme v2\n" } },
      async (world) => {
        const outcome = await runSync(world, { accept: false })
        expect(outcome.result.success).toBe(false)
        expect(outcome.result.error).toBeUndefined()
        expect(outcome.output).toContain("Sync aborted.")
        expect(readFileSync(join(world.workbench, "README.md"), "utf-8")).toBe("readme\n")
        expect(outcome.commitCount).toBe(0)
      }
    )
  })

  test("cleans the temporary clone directory on success, decline and error", async () => {
    await withSyncWorld({}, async (world) => {
      const sentinel = join(world.root, "tmp")
      mkdirSync(sentinel)
      const previous = process.env.TMPDIR
      process.env.TMPDIR = sentinel
      try {
        await runSync(world, { force: true })
        expect(readdirSync(sentinel)).toEqual([])

        await runSync(world, { accept: false })
        expect(readdirSync(sentinel)).toEqual([])

        writeFileSync(join(world.workbench, ".workbench/config.yaml"), "source: {}\n")
        commitAll(world.workbench, "break config")
        const outcome = await runSync(world)
        expect(outcome.result.success).toBe(true)
        expect(readdirSync(sentinel)).toEqual([])
      } finally {
        if (previous === undefined) delete process.env.TMPDIR
        else process.env.TMPDIR = previous
      }
    })
  })

  test("syncs a workbench created from a custom source from buildhaus/workbench and leaves its config untouched", async () => {
    await withSyncWorld({ sourceOverrides: { "README.md": "readme v2\n" } }, async (world) => {
      const customConfig =
        "source:\n  repository: myorg/custom-wb\n  branch: trunk\ngithub:\n  org: probe\ncodes: []\nresources: []\n"
      writeFileSync(join(world.workbench, ".workbench/config.yaml"), customConfig)
      commitAll(world.workbench, "custom source config")

      const outcome = await runSync(world)

      expect(outcome.result.success).toBe(true)
      expect(outcome.result.commitMessage).toBe(`chore: sync workbench from buildhaus/workbench@${TAG}`)
      expect(readFileSync(join(world.workbench, "README.md"), "utf-8")).toBe("readme v2\n")
      expect(readFileSync(join(world.workbench, ".workbench/config.yaml"), "utf-8")).toBe(customConfig)
    })
  })

  test("syncs a workbench without a source block and leaves its config untouched", async () => {
    await withSyncWorld({ sourceOverrides: { "README.md": "readme v2\n" } }, async (world) => {
      const configWithoutSource = "github:\n  org: probe\ncodes: []\nresources: []\n"
      writeFileSync(join(world.workbench, ".workbench/config.yaml"), configWithoutSource)
      commitAll(world.workbench, "config without source")

      const outcome = await runSync(world)

      expect(outcome.result.success).toBe(true)
      expect(readFileSync(join(world.workbench, "README.md"), "utf-8")).toBe("readme v2\n")
      expect(readFileSync(join(world.workbench, ".workbench/config.yaml"), "utf-8")).toBe(
        configWithoutSource
      )
    })
  })

  test("fails cleanly when the matching release tag is missing and does not fall back to main", async () => {
    await withSyncWorld({ sourceOverrides: { "README.md": "readme v2\n" } }, async (world) => {
      git(world.source, ["tag", "-d", TAG])
      const configBefore = readFileSync(join(world.workbench, ".workbench/config.yaml"), "utf-8")

      const outcome = await runSync(world)

      expect(outcome.result.success).toBe(false)
      expect(outcome.result.error).toBe(
        `Error: Release tag ${TAG} not found in buildhaus/workbench. This CLI version has no matching release.`
      )
      expect(outcome.prompts).toEqual([])
      expect(outcome.commitCount).toBe(0)
      expect(readFileSync(join(world.workbench, "README.md"), "utf-8")).toBe("readme\n")
      expect(readFileSync(join(world.workbench, ".workbench/config.yaml"), "utf-8")).toBe(configBefore)
    })
  })

  test("reports an unreachable source as a sync failure, not a missing tag", async () => {
    await withSyncWorld({}, async (world) => {
      const outcome = await runSync(world, {
        sourceUrl: "file:///nonexistent-workbench-source",
      })

      expect(outcome.result.success).toBe(false)
      expect(outcome.result.error).toMatch(/^Error: Sync failed:/)
      expect(outcome.result.error).not.toContain("Release tag")
      expect(outcome.commitCount).toBe(0)
    })
  })

  test("prompts show the official source and release tag, including the --force warning", async () => {
    await withSyncWorld({ sourceOverrides: { "README.md": "readme v2\n" } }, async (world) => {
      const normal = await runSync(world, { accept: false })
      expect(normal.output).toContain(`Source: buildhaus/workbench (${TAG})`)
    })

    await withSyncWorld(
      { overrides: { "README.md": "locally edited\n" } },
      async (world) => {
        const forced = await runSync(world, { force: true, accept: false })
        expect(forced.output).toContain(`Source: buildhaus/workbench (${TAG})`)
        expect(forced.output).toContain(`buildhaus/workbench ${TAG}`)
        expect(forced.output).not.toContain("latest version from the source workbench")
      }
    )
  })
})
