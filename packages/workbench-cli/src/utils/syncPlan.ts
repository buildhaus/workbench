import { existsSync } from "node:fs"
import { join } from "node:path"
import { runCommand, runCommandBuffer } from "./spawn.ts"
import { hashBytes, hashFile } from "./syncManifest.ts"

export type SkipReason =
  | "locally changed"
  | "deleted locally"
  | "local file differs from source; no recorded hash"

export interface SkippedFile {
  path: string
  reason: SkipReason
}

export interface SyncPlanItem {
  path: string
  copy: boolean
}

export interface SyncPlan {
  items: SyncPlanItem[]
  skipped: SkippedFile[]
  manifest: Record<string, string>
  overwriteList: string[]
}

export interface SourceFile {
  path: string
  hash: string
}

export interface BaselineCommits {
  syncCommit?: string
  sourceImportCommit?: string
}

export interface PlanSyncInput {
  sourceFiles: SourceFile[]
  localRoot: string
  manifest: Record<string, string>
  getBaseline: (path: string) => Promise<string | null>
  force: boolean
}

export function localFileHash(localRoot: string, relPath: string): string | null {
  const fullPath = join(localRoot, relPath)
  if (!existsSync(fullPath)) return null
  return hashFile(fullPath)
}

export async function findBaselineCommits(dir: string): Promise<BaselineCommits> {
  const syncCommit = await findCommit(dir, "^chore: sync workbench from ")
  const sourceImportCommit = await findCommit(dir, "^Source Import$")
  return { syncCommit, sourceImportCommit }
}

async function findCommit(dir: string, pattern: string): Promise<string | undefined> {
  const lines: string[] = []
  try {
    await runCommand("git", ["-C", dir, "log", "--format=%H", "-n", "1", `--grep=${pattern}`], (line) => {
      if (line.trim().length > 0) lines.push(line.trim())
    })
  } catch {
    return undefined
  }
  return lines[0]
}

export async function bootstrapHash(
  dir: string,
  relPath: string,
  commits: BaselineCommits
): Promise<string | null> {
  for (const commit of [commits.syncCommit, commits.sourceImportCommit]) {
    if (!commit) continue
    try {
      const bytes = await runCommandBuffer("git", [
        "-C",
        dir,
        "cat-file",
        "--filters",
        `--path=${relPath}`,
        `${commit}:${relPath}`,
      ])
      return hashBytes(bytes)
    } catch {
      // Path absent in this commit; try the next baseline.
    }
  }
  return null
}

function sortedSourceFiles(sourceFiles: SourceFile[]): SourceFile[] {
  return [...sourceFiles].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
}

interface Decision {
  copy: boolean
  skip?: SkipReason
  manifestHash?: string
}

export async function planSync(input: PlanSyncInput): Promise<SyncPlan> {
  const sourceFiles = sortedSourceFiles(input.sourceFiles)
  const normal = await computeNormalPlan(sourceFiles, input)

  if (!input.force) {
    return normal
  }

  const manifest: Record<string, string> = {}
  for (const file of sourceFiles) {
    manifest[file.path] = file.hash
  }
  return {
    items: sourceFiles.map((file) => ({ path: file.path, copy: true })),
    skipped: [],
    manifest,
    overwriteList: normal.skipped.map((file) => file.path),
  }
}

async function computeNormalPlan(
  sourceFiles: SourceFile[],
  input: PlanSyncInput
): Promise<SyncPlan> {
  const items: SyncPlanItem[] = []
  const skipped: SkippedFile[] = []
  const manifest: Record<string, string> = {}

  for (const file of sourceFiles) {
    const entryHash = await effectiveEntryHash(file.path, input)
    const localHash = localFileHash(input.localRoot, file.path)
    const decision = decide(file.hash, entryHash, localHash)

    items.push({ path: file.path, copy: decision.copy })
    if (decision.skip) {
      skipped.push({ path: file.path, reason: decision.skip })
    }
    if (decision.manifestHash !== undefined) {
      manifest[file.path] = decision.manifestHash
    }
  }

  return { items, skipped, manifest, overwriteList: [] }
}

async function effectiveEntryHash(
  path: string,
  input: PlanSyncInput
): Promise<string | null> {
  if (Object.prototype.hasOwnProperty.call(input.manifest, path)) {
    return input.manifest[path]
  }
  return input.getBaseline(path)
}

function decide(sourceHash: string, entryHash: string | null, localHash: string | null): Decision {
  if (entryHash === null) {
    if (localHash === null) {
      return { copy: true, manifestHash: sourceHash }
    }
    if (localHash === sourceHash) {
      return { copy: false, manifestHash: sourceHash }
    }
    return { copy: false, skip: "local file differs from source; no recorded hash" }
  }

  if (localHash === null) {
    return { copy: false, skip: "deleted locally", manifestHash: entryHash }
  }
  if (localHash !== entryHash) {
    return { copy: false, skip: "locally changed", manifestHash: entryHash }
  }
  return { copy: localHash !== sourceHash, manifestHash: sourceHash }
}
