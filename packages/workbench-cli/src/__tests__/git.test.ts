import { describe, expect, test } from "bun:test"
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { commitPaths } from "../utils/git.ts"

const COMMIT_MESSAGE = "(chore) configure workbench"

function git(cwd: string, args: string[]): string {
  const proc = Bun.spawnSync(["git", ...args], {
    cwd,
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

function makeRepo(): string {
  const dir = mkdtempSync(join(tmpdir(), "workbench-git-"))
  git(dir, ["init", "-b", "main"])
  git(dir, ["config", "user.name", "Workbench Test"])
  git(dir, ["config", "user.email", "workbench@example.test"])
  git(dir, ["config", "commit.gpgsign", "false"])
  write(dir, "README.md", "baseline\n")
  git(dir, ["add", "."])
  git(dir, ["commit", "-m", "baseline"])
  return dir
}

async function inRepo(run: (dir: string) => Promise<void>): Promise<void> {
  const dir = makeRepo()
  try {
    await run(dir)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

function commitCount(dir: string): number {
  return Number(git(dir, ["rev-list", "--count", "HEAD"]).trim())
}

function committedPaths(dir: string): string[] {
  return git(dir, ["show", "--name-only", "--pretty=format:", "HEAD"])
    .split("\n")
    .filter((line) => line.trim().length > 0)
}

describe("commitPaths", () => {
  test("commits only the given paths", async () => {
    await inRepo(async (dir) => {
      write(dir, ".workbench/settings.yml", "project_management: linear\n")
      write(dir, "projects/alpha/f.txt", "alpha\n")
      write(dir, "unrelated.txt", "keep out\n")

      const result = await commitPaths([".workbench", ".gitmodules", "projects/alpha"], COMMIT_MESSAGE, dir)

      expect(result.outcome).toBe("committed")
      expect(committedPaths(dir).sort()).toEqual([".workbench/settings.yml", "projects/alpha/f.txt"])
    })
  })

  test("records the exact commit message", async () => {
    await inRepo(async (dir) => {
      write(dir, ".workbench/config.yaml", "github: { org: probe }\n")

      await commitPaths([".workbench"], COMMIT_MESSAGE, dir)

      expect(git(dir, ["log", "-1", "--pretty=%s"]).trim()).toBe(COMMIT_MESSAGE)
    })
  })

  test("leaves the worktree clean when only the given paths changed", async () => {
    await inRepo(async (dir) => {
      write(dir, ".workbench/config.yaml", "github: { org: probe }\n")

      const result = await commitPaths([".workbench"], COMMIT_MESSAGE, dir)

      expect(result.outcome).toBe("committed")
      expect(git(dir, ["status", "--porcelain"]).trim()).toBe("")
    })
  })

  test("leaves an unrelated pre-staged file staged and out of the commit", async () => {
    await inRepo(async (dir) => {
      write(dir, "unrelated.txt", "staged by the user\n")
      git(dir, ["add", "unrelated.txt"])
      write(dir, ".workbench/config.yaml", "github: { org: probe }\n")

      const result = await commitPaths([".workbench"], COMMIT_MESSAGE, dir)

      expect(result.outcome).toBe("committed")
      expect(committedPaths(dir)).not.toContain("unrelated.txt")
      expect(git(dir, ["status", "--porcelain"]).trim()).toBe("A  unrelated.txt")
    })
  })

  test("reports nothing-to-commit without creating a commit when paths are unchanged", async () => {
    await inRepo(async (dir) => {
      const before = commitCount(dir)

      const result = await commitPaths([".workbench", ".gitmodules"], COMMIT_MESSAGE, dir)

      expect(result.outcome).toBe("nothing-to-commit")
      expect(commitCount(dir)).toBe(before)
    })
  })

  test("returns a warning without throwing when the commit fails", async () => {
    await inRepo(async (dir) => {
      const hookPath = join(dir, ".git", "hooks", "pre-commit")
      writeFileSync(hookPath, "#!/bin/sh\necho 'hook rejected the commit' >&2\nexit 1\n")
      chmodSync(hookPath, 0o755)
      write(dir, ".workbench/config.yaml", "github: { org: probe }\n")
      const before = commitCount(dir)

      const result = await commitPaths([".workbench"], COMMIT_MESSAGE, dir)

      expect(result.outcome).toBe("warning")
      expect(result.warning).toContain("hook rejected the commit")
      expect(commitCount(dir)).toBe(before)
    })
  })

  test("skips non-existent paths without failing", async () => {
    await inRepo(async (dir) => {
      write(dir, ".workbench/config.yaml", "github: { org: probe }\n")

      const result = await commitPaths(["resources/missing", ".workbench"], COMMIT_MESSAGE, dir)

      expect(result.outcome).toBe("committed")
      expect(committedPaths(dir)).toEqual([".workbench/config.yaml"])
    })
  })

  test("is idempotent across repeated calls", async () => {
    await inRepo(async (dir) => {
      write(dir, ".workbench/config.yaml", "github: { org: probe }\n")

      const first = await commitPaths([".workbench"], COMMIT_MESSAGE, dir)
      const afterFirst = commitCount(dir)
      const second = await commitPaths([".workbench"], COMMIT_MESSAGE, dir)

      expect(first.outcome).toBe("committed")
      expect(second.outcome).toBe("nothing-to-commit")
      expect(commitCount(dir)).toBe(afterFirst)
    })
  })
})
