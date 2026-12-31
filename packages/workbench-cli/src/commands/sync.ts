import { createInterface } from "readline"
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync } from "fs"
import { join, dirname } from "path"
import { tmpdir } from "os"
import { defineCommand } from "crustjs"
import { runCommand } from "../utils/spawn.ts"
import { requireTool } from "../utils/tools.ts"
import {
  readConfig,
  readLocalProjectManagement,
  readSyncPaths,
} from "../utils/config.ts"
import { checkRemoteTag, commitPaths } from "../utils/git.ts"
import {
  missingReleaseTagMessage,
  OFFICIAL_CLONE_URL,
  OFFICIAL_REPOSITORY,
  releaseTag,
} from "../utils/source.ts"
import {
  collectManagedFiles,
  hashFile,
  manifestEntriesEqual,
  readSyncManifest,
  SYNC_MANIFEST_PATH,
  writeSyncManifest,
  type SyncManifest,
} from "../utils/syncManifest.ts"
import { OPENCODE_CONFIG_PATH, reapplyTrackerServerToOpencode } from "../utils/mcp.ts"
import {
  bootstrapHash,
  planSync,
  type SkippedFile,
  type SourceFile,
} from "../utils/syncPlan.ts"

export function createSyncCommand() {
  return defineCommand(
    "sync",
    {
      description: "Sync workbench files from the official Workbench release",
    },
    (command) =>
      command
        .flags({
          force: {
            type: "boolean",
            default: false,
            description: "Overwrite locally changed managed files with the source version",
          },
        })
        .action(async (ctx) => {
          requireTool("git")
          const result = await executeSync({ force: ctx.flags.force })
          if (!result.success) {
            if (result.error) {
              ctx.stderr(result.error)
            }
            ctx.exitCode(1)
          }
        })
  )
}

// --- Types ---
export interface SyncResult {
  success: boolean
  error?: string
  upToDate?: boolean
  commitMessage?: string
  skipped?: SkippedFile[]
}

export interface SyncOptions {
  force?: boolean
  /** Internal test seam for the official source clone URL. */
  sourceUrl?: string
  confirm?: (prompt: string) => Promise<boolean>
}

// --- Confirmation Prompt ---
function confirm(prompt: string): Promise<boolean> {
  const rl = createInterface({ input: process.stdin, output: process.stdout })
  return new Promise((resolve) => {
    rl.question(prompt, (answer) => {
      rl.close()
      resolve(answer.toLowerCase() === "y" || answer.toLowerCase() === "yes")
    })
  })
}

function printSkippedReport(skipped: SkippedFile[]): void {
  if (skipped.length === 0) return
  console.log("")
  for (const file of skipped) {
    console.log(`  ⚠  Skipped ${file.path} (${file.reason})`)
  }
  console.log("")
  console.log(
    `${skipped.length} file(s) skipped because of local changes. Your workbench may now mix source versions.`
  )
  console.log(
    "Run `workbench sync --force` to overwrite local changes with the source version."
  )
}

function printForcePrompt(overwriteList: string[], repository: string, tag: string): void {
  console.log("WARNING: --force overwrites locally changed managed files with")
  console.log(`${repository} ${tag}. Any local customisations to these files will`)
  console.log("be lost.")
  console.log("")
  console.log("Files to overwrite:")
  if (overwriteList.length === 0) {
    console.log("  (none)")
  } else {
    for (const path of overwriteList) console.log(`  ${path}`)
  }
  console.log("")
  console.log(`Source: ${repository} (${tag})`)
  console.log("")
}

function printNormalPrompt(repository: string, tag: string): void {
  console.log("Updating managed files from the official Workbench release.")
  console.log("Locally changed files are skipped and reported; use --force to overwrite them.")
  console.log("")
  console.log(`Source: ${repository} (${tag})`)
  console.log("")
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

// --- Main Sync Function ---
export async function executeSync(options: SyncOptions = {}): Promise<SyncResult> {
  // Step 1: Validate location
  if (!existsSync(".workbench/config.yaml")) {
    return {
      success: false,
      error: "Error: No .workbench/config.yaml found. Run `workbench init` first to initialise a workbench."
    }
  }

  try {
    readConfig()
  } catch (err) {
    return {
      success: false,
      error: `Error: Failed to read .workbench/config.yaml: ${err}`
    }
  }

  const repository = OFFICIAL_REPOSITORY
  const tag = releaseTag()
  const sourceUrl = options.sourceUrl ?? OFFICIAL_CLONE_URL
  const cwd = process.cwd()
  const force = options.force === true

  // Step 2: Check working tree cleanliness
  console.log("Checking working tree status...")
  const statusLines: string[] = []
  try {
    await runCommand("git", ["status", "--porcelain"], (line) => {
      statusLines.push(line)
    })
  } catch (err) {
    return {
      success: false,
      error: "Error: Failed to check git status. Ensure you are in a git repository."
    }
  }

  const isDirty = statusLines.some((line) => line.trim().length > 0)
  if (isDirty) {
    return {
      success: false,
      error: "Error: Working tree is not clean. Please commit or stash your changes before syncing."
    }
  }

  // Step 3: Read the local sync manifest (force ignores a corrupt one)
  let existingManifest: SyncManifest
  if (force) {
    try {
      existingManifest = readSyncManifest(cwd)
    } catch {
      existingManifest = { exists: false, entries: {} }
    }
  } else {
    try {
      existingManifest = readSyncManifest(cwd)
    } catch (err) {
      return { success: false, error: `Error: ${errorMessage(err)}` }
    }
  }
  const manifest = existingManifest.entries

  // Missing release tag: stop before touching anything.
  if ((await checkRemoteTag(sourceUrl, tag)) === "missing") {
    return { success: false, error: `Error: ${missingReleaseTagMessage(tag)}` }
  }

  // Step 4: Fetch source into temp directory
  let tempDir: string
  try {
    tempDir = mkdtempSync(join(tmpdir(), "workbench-sync-"))
  } catch (err) {
    return {
      success: false,
      error: `Error: Failed to create temporary directory: ${err}`
    }
  }

  try {
    console.log(`Fetching source from ${repository} (${tag})...`)
    await runCommand("git", [
      "clone", "--depth", "1", "--single-branch",
      "--branch", tag, sourceUrl, tempDir
    ], () => {})

    // Step 5: Read remote sync paths
    const syncPaths = readSyncPaths(join(tempDir, ".workbench", "settings.yml"))
    if (!syncPaths || syncPaths.length === 0) {
      return {
        success: false,
        error: "Error: No sync.paths found in buildhaus/workbench's .workbench/settings.yml. The official Workbench release may not support syncing yet."
      }
    }

    console.log(`Syncing ${syncPaths.length} path(s): ${syncPaths.join(", ")}`)

    const { files, missingPaths } = collectManagedFiles(tempDir, syncPaths)
    for (const path of missingPaths) {
      console.log(`  ⚠  Source path "${path}" does not exist in the fetched source. Skipping.`)
    }
    const sourceFiles: SourceFile[] = files.map((path) => ({
      path,
      hash: hashFile(join(tempDir, path)),
    }))

    // Step 6: Read the local tracker choice
    let pm
    try {
      pm = readLocalProjectManagement()
    } catch (err) {
      return { success: false, error: `Error: ${errorMessage(err)}` }
    }

    // Step 7: Build the sync plan
    const getBaseline = (path: string) => bootstrapHash(cwd, path)
    const plan = await planSync({
      sourceFiles,
      localRoot: cwd,
      manifest,
      getBaseline,
      force,
    })

    // Step 8: Confirm
    if (force) {
      printForcePrompt(plan.overwriteList, repository, tag)
    } else {
      printNormalPrompt(repository, tag)
    }
    const confirmed = await (options.confirm ?? confirm)("Do you want to continue? [y/N] ")
    if (!confirmed) {
      console.log("Sync aborted.")
      return { success: false }
    }

    // Step 9: Apply copies and re-apply the tracker MCP server
    for (const item of plan.items) {
      if (!item.copy) continue
      const srcPath = join(tempDir, item.path)
      const destPath = join(cwd, item.path)
      mkdirSync(dirname(destPath), { recursive: true })
      copyFileSync(srcPath, destPath)
    }

    const nextManifest = { ...plan.manifest }
    const opencodeItem = plan.items.find((item) => item.path === OPENCODE_CONFIG_PATH)
    const opencodeSkipped = plan.skipped.some((file) => file.path === OPENCODE_CONFIG_PATH)
    if (opencodeItem && !opencodeSkipped && existsSync(join(cwd, OPENCODE_CONFIG_PATH))) {
      reapplyTrackerServerToOpencode(pm, cwd)
      nextManifest[OPENCODE_CONFIG_PATH] = hashFile(join(cwd, OPENCODE_CONFIG_PATH))
    }

    if (
      !existingManifest.exists ||
      !manifestEntriesEqual(existingManifest.entries, nextManifest)
    ) {
      writeSyncManifest(cwd, nextManifest)
    }

    // Step 10: Detect changes
    const diffLines: string[] = []
    await runCommand("git", ["status", "--porcelain"], (line) => {
      diffLines.push(line)
    })

    const hasChanges = diffLines.some((line) => line.trim().length > 0)
    if (!hasChanges) {
      console.log("\n✅ Your workbench is already up to date.")
      printSkippedReport(plan.skipped)
      return { success: true, upToDate: true, skipped: plan.skipped }
    }

    // Step 11: Auto-commit
    const commitMessage = `chore: sync workbench from ${repository}@${tag}`
    console.log(`\nChanges detected. Committing with message: "${commitMessage}"`)

    const commitResult = await commitPaths([...syncPaths, SYNC_MANIFEST_PATH], commitMessage)
    if (commitResult.outcome === "warning") {
      return { success: false, error: `Error: Sync failed: ${commitResult.warning}` }
    }
    if (commitResult.outcome === "nothing-to-commit") {
      console.log("\n✅ Your workbench is already up to date.")
      printSkippedReport(plan.skipped)
      return { success: true, upToDate: true, skipped: plan.skipped }
    }

    console.log(`\n✅ Sync complete. Commit created:`)
    console.log(`   ${commitMessage}`)
    printSkippedReport(plan.skipped)

    return { success: true, commitMessage, skipped: plan.skipped }

  } catch (err) {
    return {
      success: false,
      error: `Error: Sync failed: ${err}`
    }
  } finally {
    rmSync(tempDir, { recursive: true, force: true })
  }
}
