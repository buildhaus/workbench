import { createInterface } from "readline"
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "fs"
import { join, dirname } from "path"
import { tmpdir } from "os"
import { defineCommand } from "crustjs"
import { runCommand } from "../utils/spawn.ts"
import { requireTool } from "../utils/tools.ts"
import {
  readConfig,
  readLocalProjectManagement,
  readSyncPaths,
  type WorkbenchConfig,
} from "../utils/config.ts"
import { commitPaths } from "../utils/git.ts"
import {
  collectManagedFiles,
  hashFile,
  readSyncManifest,
  serializeSyncManifest,
  SYNC_MANIFEST_PATH,
  writeSyncManifest,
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
      description: "Sync workbench files from the source repository",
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

function printForcePrompt(overwriteList: string[], repository: string, branch: string): void {
  console.log("WARNING: --force overwrites locally changed managed files with the latest")
  console.log("version from the source workbench. Any local customisations to these files")
  console.log("will be lost.")
  console.log("")
  console.log("Files to overwrite:")
  if (overwriteList.length === 0) {
    console.log("  (none)")
  } else {
    for (const path of overwriteList) console.log(`  ${path}`)
  }
  console.log("")
  console.log(`Source: ${repository} (${branch})`)
  console.log("")
}

function printNormalPrompt(repository: string, branch: string): void {
  console.log("Updating managed files from the source workbench.")
  console.log("Locally changed files are skipped and reported; use --force to overwrite them.")
  console.log("")
  console.log(`Source: ${repository} (${branch})`)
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

  let config: WorkbenchConfig
  try {
    config = readConfig()
  } catch (err) {
    return {
      success: false,
      error: `Error: Failed to read .workbench/config.yaml: ${err}`
    }
  }

  if (!config.source?.repository) {
    return {
      success: false,
      error: "Error: No source.repository found in .workbench/config.yaml. The workbench may have been initialised before this feature was available. Re-initialise to enable syncing."
    }
  }

  const { repository, branch } = config.source
  const sourceUrl = `https://github.com/${repository}.git`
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
  let manifest: Record<string, string>
  if (force) {
    try {
      manifest = readSyncManifest(cwd).entries
    } catch {
      manifest = {}
    }
  } else {
    try {
      manifest = readSyncManifest(cwd).entries
    } catch (err) {
      return { success: false, error: `Error: ${errorMessage(err)}` }
    }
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
    console.log(`Fetching source from ${repository} (branch: ${branch})...`)
    await runCommand("git", [
      "clone", "--depth", "1", "--single-branch",
      "--branch", branch, options.sourceUrl ?? sourceUrl, tempDir
    ], () => {})

    // Step 5: Read remote sync paths
    const syncPaths = readSyncPaths(join(tempDir, ".workbench", "settings.yml"))
    if (!syncPaths || syncPaths.length === 0) {
      return {
        success: false,
        error: "Error: No sync.paths found in the source workbench's .workbench/settings.yml. The source workbench may not support syncing yet."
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
      printForcePrompt(plan.overwriteList, repository, branch)
    } else {
      printNormalPrompt(repository, branch)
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

    const manifestPath = join(cwd, SYNC_MANIFEST_PATH)
    const nextManifestText = serializeSyncManifest(nextManifest)
    const existingManifestText = existsSync(manifestPath)
      ? readFileSync(manifestPath, "utf-8")
      : null
    if (nextManifestText !== existingManifestText) {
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

    // Step 11: Get source commit SHA and auto-commit
    const shaOutput: string[] = []
    await runCommand("git", ["-C", tempDir, "rev-parse", "--short", "HEAD"], (line) => {
      shaOutput.push(line)
    })
    const shortSha = shaOutput.join("").trim()

    const commitMessage = `chore: sync workbench from ${repository}@${shortSha}`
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
