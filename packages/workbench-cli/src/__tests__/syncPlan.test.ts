import { describe, expect, test } from "bun:test"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import {
  bootstrapHash,
  findBaselineCommits,
  planSync,
} from "../utils/syncPlan.ts"
import { hashBytes, hashFile } from "../utils/syncManifest.ts"

function withTempDir(run: (dir: string) => void | Promise<void>): Promise<void> | void {
  const dir = mkdtempSync(join(tmpdir(), "workbench-syncplan-"))
  const cleanup = () => rmSync(dir, { recursive: true, force: true })
  try {
    const result = run(dir)
    if (result instanceof Promise) {
      return result.finally(cleanup)
    }
    cleanup()
  } catch (error) {
    cleanup()
    throw error
  }
}

function write(dir: string, relativePath: string, content: string): void {
  const fullPath = join(dir, relativePath)
  mkdirSync(dirname(fullPath), { recursive: true })
  writeFileSync(fullPath, content)
}

const NO_BASELINE = async () => null

describe("planSync decision table", () => {
  test("copies a new file with no entry and records the source hash", async () => {
    await withTempDir(async (dir) => {
      const sourceHash = hashBytes(Buffer.from("new\n"))
      const plan = await planSync({
        sourceFiles: [{ path: "README.md", hash: sourceHash }],
        localRoot: dir,
        manifest: {},
        getBaseline: NO_BASELINE,
        force: false,
      })
      expect(plan.items).toEqual([{ path: "README.md", copy: true }])
      expect(plan.skipped).toEqual([])
      expect(plan.manifest).toEqual({ "README.md": sourceHash })
    })
  })

  test("adopts an identical local file silently when no entry exists", async () => {
    await withTempDir(async (dir) => {
      write(dir, "README.md", "same\n")
      const sourceHash = hashBytes(Buffer.from("same\n"))
      const plan = await planSync({
        sourceFiles: [{ path: "README.md", hash: sourceHash }],
        localRoot: dir,
        manifest: {},
        getBaseline: NO_BASELINE,
        force: false,
      })
      expect(plan.items).toEqual([{ path: "README.md", copy: false }])
      expect(plan.skipped).toEqual([])
      expect(plan.manifest).toEqual({ "README.md": sourceHash })
    })
  })

  test("skips a differing local file when no entry exists", async () => {
    await withTempDir(async (dir) => {
      write(dir, "README.md", "local\n")
      const sourceHash = hashBytes(Buffer.from("source\n"))
      const plan = await planSync({
        sourceFiles: [{ path: "README.md", hash: sourceHash }],
        localRoot: dir,
        manifest: {},
        getBaseline: NO_BASELINE,
        force: false,
      })
      expect(plan.items).toEqual([{ path: "README.md", copy: false }])
      expect(plan.skipped).toEqual([
        { path: "README.md", reason: "local file differs from source; no recorded hash" },
      ])
      expect(plan.manifest).toEqual({})
    })
  })

  test("copies an unchanged local file when source upgraded and records the new hash", async () => {
    await withTempDir(async (dir) => {
      write(dir, "README.md", "old\n")
      const entryHash = hashFile(join(dir, "README.md"))
      const sourceHash = hashBytes(Buffer.from("new\n"))
      const plan = await planSync({
        sourceFiles: [{ path: "README.md", hash: sourceHash }],
        localRoot: dir,
        manifest: { "README.md": entryHash },
        getBaseline: NO_BASELINE,
        force: false,
      })
      expect(plan.items).toEqual([{ path: "README.md", copy: true }])
      expect(plan.skipped).toEqual([])
      expect(plan.manifest).toEqual({ "README.md": sourceHash })
    })
  })

  test("leaves a matching file uncopied when source and entry are identical", async () => {
    await withTempDir(async (dir) => {
      write(dir, "README.md", "same\n")
      const hash = hashFile(join(dir, "README.md"))
      const plan = await planSync({
        sourceFiles: [{ path: "README.md", hash }],
        localRoot: dir,
        manifest: { "README.md": hash },
        getBaseline: NO_BASELINE,
        force: false,
      })
      expect(plan.items).toEqual([{ path: "README.md", copy: false }])
      expect(plan.manifest).toEqual({ "README.md": hash })
    })
  })

  test("skips a locally changed file and retains its recorded hash", async () => {
    await withTempDir(async (dir) => {
      write(dir, "README.md", "edited\n")
      const entryHash = hashBytes(Buffer.from("old\n"))
      const sourceHash = hashBytes(Buffer.from("new\n"))
      const plan = await planSync({
        sourceFiles: [{ path: "README.md", hash: sourceHash }],
        localRoot: dir,
        manifest: { "README.md": entryHash },
        getBaseline: NO_BASELINE,
        force: false,
      })
      expect(plan.skipped).toEqual([{ path: "README.md", reason: "locally changed" }])
      expect(plan.manifest).toEqual({ "README.md": entryHash })
    })
  })

  test("skips a locally deleted file and retains its recorded hash", async () => {
    await withTempDir(async (dir) => {
      const entryHash = hashBytes(Buffer.from("old\n"))
      const sourceHash = hashBytes(Buffer.from("new\n"))
      const plan = await planSync({
        sourceFiles: [{ path: "README.md", hash: sourceHash }],
        localRoot: dir,
        manifest: { "README.md": entryHash },
        getBaseline: NO_BASELINE,
        force: false,
      })
      expect(plan.skipped).toEqual([{ path: "README.md", reason: "deleted locally" }])
      expect(plan.manifest).toEqual({ "README.md": entryHash })
    })
  })

  test("prunes entries outside the current source file list", async () => {
    await withTempDir(async (dir) => {
      const plan = await planSync({
        sourceFiles: [],
        localRoot: dir,
        manifest: { "old.txt": "hash" },
        getBaseline: NO_BASELINE,
        force: false,
      })
      expect(plan.manifest).toEqual({})
    })
  })

  test("force copies every source file and builds an overwrite list", async () => {
    await withTempDir(async (dir) => {
      write(dir, "a.md", "edited\n")
      write(dir, "c.md", "collides\n")
      const sourceFiles = [
        { path: "c.md", hash: hashBytes(Buffer.from("source-c\n")) },
        { path: "a.md", hash: hashBytes(Buffer.from("source-a\n")) },
        { path: "b.md", hash: hashBytes(Buffer.from("source-b\n")) },
      ]
      const entryA = hashBytes(Buffer.from("old-a\n"))
      const entryB = hashBytes(Buffer.from("old-b\n"))
      const plan = await planSync({
        sourceFiles,
        localRoot: dir,
        manifest: { "a.md": entryA, "b.md": entryB, "stale.txt": "old" },
        getBaseline: NO_BASELINE,
        force: true,
      })
      expect(plan.items).toEqual([
        { path: "a.md", copy: true },
        { path: "b.md", copy: true },
        { path: "c.md", copy: true },
      ])
      expect(plan.skipped).toEqual([])
      expect(plan.overwriteList).toEqual(["a.md", "b.md", "c.md"])
      expect(plan.manifest).toEqual({
        "a.md": hashBytes(Buffer.from("source-a\n")),
        "b.md": hashBytes(Buffer.from("source-b\n")),
        "c.md": hashBytes(Buffer.from("source-c\n")),
      })
    })
  })
})

describe("bootstrap fallback", () => {
  test("prefers the sync commit, falls back to Source Import, and tolerates no history", async () => {
    await withTempDir(async (dir) => {
      const git = (args: string[]) => {
        const proc = Bun.spawnSync(["git", ...args], { cwd: dir, stdout: "pipe", stderr: "pipe" })
        if (proc.exitCode !== 0) throw new Error(proc.stderr.toString())
      }
      git(["init", "-b", "main"])
      git(["config", "user.name", "Test"])
      git(["config", "user.email", "test@example.test"])
      git(["config", "commit.gpgsign", "false"])
      git(["config", "core.autocrlf", "false"])
      write(dir, "a.md", "import-a\n")
      write(dir, "b.md", "import-b\n")
      git(["add", "."])
      git(["commit", "-m", "Source Import"])
      write(dir, "a.md", "sync-a\n")
      write(dir, "b.md", "sync-b\n")
      git(["add", "."])
      git(["commit", "-m", "chore: sync workbench from owner/repo@abc1234"])

      const commits = await findBaselineCommits(dir)
      expect(commits.syncCommit).toBeDefined()
      expect(commits.sourceImportCommit).toBeDefined()

      const syncHash = await bootstrapHash(dir, "a.md", commits)
      expect(syncHash).toBe(hashBytes(Buffer.from("sync-a\n")))
      const importHash = await bootstrapHash(dir, "b.md", {
        sourceImportCommit: commits.sourceImportCommit,
      })
      expect(importHash).toBe(hashBytes(Buffer.from("import-b\n")))

      write(dir, "only-import.md", "x\n")
      git(["add", "."])
      git(["commit", "-m", "chore: sync workbench from owner/repo@def5678"])
      const withoutSyncPath = await findBaselineCommits(dir)
      expect(await bootstrapHash(dir, "only-import.md", withoutSyncPath)).toBe(
        hashBytes(Buffer.from("x\n"))
      )

      const missing = await bootstrapHash(dir, "missing.md", commits)
      expect(missing).toBeNull()
    })
  })

  test("falls back to Source Import when the path is absent from the sync commit", async () => {
    await withTempDir(async (dir) => {
      const git = (args: string[]) => {
        const proc = Bun.spawnSync(["git", ...args], { cwd: dir, stdout: "pipe", stderr: "pipe" })
        if (proc.exitCode !== 0) throw new Error(proc.stderr.toString())
      }
      git(["init", "-b", "main"])
      git(["config", "user.name", "Test"])
      git(["config", "user.email", "test@example.test"])
      git(["config", "commit.gpgsign", "false"])
      write(dir, "a.md", "import-a\n")
      git(["add", "."])
      git(["commit", "-m", "Source Import"])
      write(dir, "other.md", "other\n")
      git(["add", "."])
      git(["commit", "-m", "chore: sync workbench from owner/repo@abc1234"])

      const commits = await findBaselineCommits(dir)
      expect(await bootstrapHash(dir, "a.md", commits)).toBe(
        hashBytes(Buffer.from("import-a\n"))
      )
    })
  })

  test("returns no baseline commits outside a git repository", async () => {
    await withTempDir(async (dir) => {
      const commits = await findBaselineCommits(dir)
      expect(commits).toEqual({ syncCommit: undefined, sourceImportCommit: undefined })
    })
  })
})
