import { existsSync } from "node:fs"
import { join } from "node:path"
import { runCommand } from "./spawn.ts"

export type CommitOutcome = "committed" | "nothing-to-commit" | "warning"

export type RemoteTagStatus = "found" | "missing" | "unreachable"

/**
 * Check whether `tag` exists in the remote at `url`.
 * A non-zero exit or spawn error is treated as unreachable, not missing.
 */
export async function checkRemoteTag(url: string, tag: string): Promise<RemoteTagStatus> {
  const lines: string[] = []
  try {
    await runCommand("git", ["ls-remote", "--tags", url, `refs/tags/${tag}`], (line, isStderr) => {
      if (!isStderr) lines.push(line)
    })
  } catch {
    return "unreachable"
  }
  return lines.some((line) => line.trim().length > 0) ? "found" : "missing"
}

export async function currentBranch(dir: string = process.cwd()): Promise<string> {
  const lines: string[] = []
  await runCommand("git", ["-C", dir, "rev-parse", "--abbrev-ref", "HEAD"], (line, isStderr) => {
    if (!isStderr) lines.push(line)
  })
  return lines.join("\n").trim()
}

export interface CommitResult {
  outcome: CommitOutcome
  /** git's error text; set only when outcome is "warning" */
  warning?: string
}

/**
 * Stage and commit only `paths` (relative to `dir`), leaving every other change
 * in the repository untouched. Best effort: never throws.
 * - "nothing-to-commit": git has no changes for `paths` (or none of them exist)
 * - "warning": git refused; `warning` carries git's stderr
 */
export async function commitPaths(
  paths: string[],
  message: string,
  dir: string = process.cwd()
): Promise<CommitResult> {
  // `git add -A --` with no pathspec would stage the whole tree.
  const existingPaths = paths.filter((path) => existsSync(join(dir, path)))
  if (existingPaths.length === 0) return { outcome: "nothing-to-commit" }

  const stderr: string[] = []
  const run = async (args: string[], onStdout?: (line: string) => void): Promise<void> => {
    stderr.length = 0
    await runCommand("git", ["-C", dir, ...args], (line, isStderr) => {
      if (isStderr) stderr.push(line)
      else onStdout?.(line)
    })
  }

  try {
    // Exit status cannot separate "nothing to commit" from "commit failed", so
    // check the scoped state of `paths` before staging anything.
    const statusLines: string[] = []
    await run(["status", "--porcelain", "--", ...existingPaths], (line) => statusLines.push(line))
    if (!statusLines.some((line) => line.trim().length > 0)) {
      return { outcome: "nothing-to-commit" }
    }

    await run(["add", "-A", "--", ...existingPaths])
    // Staging can normalise line endings and leave nothing in the index, so
    // check the staged diff for `paths` before attempting the commit.
    const stagedLines: string[] = []
    await run(["diff", "--cached", "--name-only", "--", ...existingPaths], (line) =>
      stagedLines.push(line)
    )
    if (!stagedLines.some((line) => line.trim().length > 0)) {
      return { outcome: "nothing-to-commit" }
    }
    await run(["commit", "-m", message, "--", ...existingPaths])
    return { outcome: "committed" }
  } catch (error) {
    return { outcome: "warning", warning: gitErrorDetail(stderr, error) }
  }
}

function gitErrorDetail(stderr: string[], error: unknown): string {
  const detail = stderr.join("\n").trim()
  if (detail.length > 0) return detail
  return error instanceof Error ? error.message : String(error)
}
