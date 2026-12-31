import { existsSync, readFileSync, rmSync, writeFileSync } from "fs"
import { join } from "path"
import type { CliRenderer } from "@opentui/core"
import { defineCommand } from "crustjs"
import { runCommand } from "../utils/spawn.ts"
import { checkRemoteTag, currentBranch } from "../utils/git.ts"
import {
  cloneUrlForSource,
  isOfficialSource,
  missingReleaseTagMessage,
  OFFICIAL_CLONE_URL,
  releaseTag,
} from "../utils/source.ts"
import { createRepo, getCurrentUserLogin, validateRepoName } from "../utils/gh.ts"
import { showInitOrgSelect } from "../screens/initOrgSelect.ts"
import { showInitNameInput } from "../screens/initNameInput.ts"
import { showInitSetupPrompt } from "../screens/initSetupPrompt.ts"
import { showExecutingScreen } from "../screens/executing.ts"
import { showSourceInput } from "../screens/initSourceInput.ts"
import { showRemotePrompt } from "../screens/initRemotePrompt.ts"
import { showRemoteNameInput } from "../screens/initRemoteNameInput.ts"
import {
  removeDocumentationStep,
  writeSourceConfig,
  type ProjectManagement,
} from "../utils/config.ts"
import { createInitProgress, executeInit, type InitProgress, type InitState } from "./init.ts"
import { buildRepoFromUrl } from "../utils/repo.ts"
import type { Repo } from "../screens/repoSelect.ts"
import { detectMode } from "../theme"
import { setupFlags, toSetupOptions, type SetupOptions } from "./flags.ts"
import type { CommandIO } from "./io.ts"
import { runWorkbenchTui } from "../tui/session.ts"
import { requireTool } from "../utils/tools.ts"
import { writeInitialSyncManifest } from "../utils/syncManifest.ts"

export interface InitialiseState {
  name: string
  source: string
  targetOrg?: string
}

export interface InitialiseResult {
  success: boolean
  error?: string
  targetDir?: string
}

export function validateInitialiseState(state: InitialiseState): string | null {
  if (!validateRepoName(state.name)) {
    return `Invalid name "${state.name}". Use only alphanumeric characters, hyphens, dots, and underscores.`
  }
  if (existsSync(state.name)) {
    return `A folder named "${state.name}" already exists in the current directory.`
  }
  return null
}

export async function executeClone(
  cloneUrl: string,
  name: string,
  progress: InitProgress,
  ref?: string
): Promise<InitialiseResult> {
  const { onLine, startThrottle, stopThrottle } = progress

  try {
    onLine(`--- Cloning into ./${name}/ ---`, true, false)
    startThrottle()
    const args = ["-c", "advice.detachedHead=false", "clone", "--depth", "1", "--single-branch"]
    if (ref) args.push("--branch", ref)
    args.push(cloneUrl, name)
    try {
      await runCommand("git", args, (line, _, isCR) =>
        onLine(line, false, isCR)
      )
    } finally {
      stopThrottle()
    }

    process.chdir(name)
    onLine(`Working directory changed to ./${name}/`, false, false)
    return { success: true, targetDir: name }
  } catch (error) {
    return { success: false, error: String(error) }
  }
}

export async function executeCleanup(
  progress: InitProgress
): Promise<void> {
  const { onLine } = progress
  const targets = [
    "packages",
    ".github",
    "LICENSE",
    "CONTRIBUTING.md",
    "CODE_OF_CONDUCT.md",
    "SECURITY.md",
    "docs",
  ]

  onLine("--- Cleaning up CLI-specific files ---", true, false)
  for (const target of targets) {
    try {
      rmSync(target, { recursive: true, force: true })
    } catch {}
  }

  const settingsPath = ".workbench/settings.yml"
  if (existsSync(settingsPath)) {
    const before = readFileSync(settingsPath, "utf-8")
    const after = removeDocumentationStep(before)
    if (after !== before) {
      writeFileSync(settingsPath, after)
      onLine("Removed the documentation step from .workbench/settings.yml", false, false)
    }
  }
}

export async function executeReinit(
  progress: InitProgress
): Promise<InitialiseResult> {
  const { onLine } = progress

  try {
    onLine("--- Reinitialising git repository ---", true, false)
    rmSync(".git", { recursive: true, force: true })
    await runCommand("git", ["init", "-b", "main"], (line, _, isCR) => onLine(line, false, isCR))
    await runCommand("git", ["add", "."], (line, _, isCR) => onLine(line, false, isCR))
    await runCommand("git", ["commit", "-m", "Source Import"], (line, _, isCR) => onLine(line, false, isCR))

    const statusOutput: string[] = []
    await runCommand("git", ["status", "--porcelain"], (line) => {
      statusOutput.push(line)
    })
    if (statusOutput.some((line) => line.trim().length > 0)) {
      return { success: false, error: "Git working tree is not clean after reinitialisation" }
    }

    return { success: true }
  } catch (error) {
    return { success: false, error: String(error) }
  }
}

export async function executeCreateRemote(
  org: string,
  repoName: string,
  progress: InitProgress
): Promise<InitialiseResult> {
  const { onLine } = progress
  try {
    onLine(`--- Creating private repository ${org}/${repoName} ---`, true, false)
    const output = await createRepo(org, repoName)
    const urlMatch = output.match(/https:\/\/github\.com\/[^\s]+/)
    const repoUrl = urlMatch ? urlMatch[0] : output

    await runCommand("git", ["remote", "add", "origin", repoUrl.endsWith(".git") ? repoUrl : `${repoUrl}.git`], (line, _, isCR) =>
      onLine(line, false, isCR)
    )
    onLine(`Remote origin set to ${repoUrl}`, false, false)
    return { success: true }
  } catch (error) {
    return { success: false, error: String(error) }
  }
}

export interface InitialiseOptions {
  /** Internal test seam for the official source clone URL. */
  officialCloneUrl?: string
}

export async function executeInitialise(
  state: InitialiseState,
  progress: InitProgress,
  options: InitialiseOptions = {}
): Promise<InitialiseResult> {
  const validationError = validateInitialiseState(state)
  if (validationError) {
    return { success: false, error: validationError }
  }

  const official = isOfficialSource(state.source)
  const tag = releaseTag()
  const cloneUrl = official
    ? (options.officialCloneUrl ?? OFFICIAL_CLONE_URL)
    : cloneUrlForSource(state.source)

  if (official && (await checkRemoteTag(cloneUrl, tag)) === "missing") {
    return { success: false, error: missingReleaseTagMessage(tag) }
  }

  const startDir = process.cwd()
  const targetDir = join(startDir, state.name)
  const cleanupTarget = (): void => {
    process.chdir(startDir)
    rmSync(targetDir, { recursive: true, force: true })
  }

  const result = await executeClone(cloneUrl, state.name, progress, official ? tag : undefined)
  if (!result.success) {
    cleanupTarget()
    return result
  }

  try {
    await executeCleanup(progress)

    // Record the cloned ref for backward compatibility; `sync` no longer reads it.
    const ref = official ? tag : await currentBranch()
    writeSourceConfig(state.source, ref)

    writeInitialSyncManifest(process.cwd())

    const reinitResult = await executeReinit(progress)
    if (!reinitResult.success) {
      cleanupTarget()
      return reinitResult
    }

    return result
  } catch (error) {
    cleanupTarget()
    return { success: false, error: String(error) }
  }
}

export interface InitFlowOptions {
  name: string
  source: string
  org?: string
  pm: ProjectManagement
}

export interface InitOutcome {
  success: boolean
  error?: string
  deferred: boolean
}

export function buildSetupRepos(
  options: Pick<SetupOptions, "codeRepositories" | "resourceRepositories" | "codeBranch" | "resourceBranch">
): { codeRepos: Repo[]; resourceRepos: Repo[]; branches: Map<string, string> } {
  const codeRepos: Repo[] = options.codeRepositories.map((url) =>
    buildRepoFromUrl(url, options.codeBranch)
  )
  const resourceRepos: Repo[] = options.resourceRepositories.map((url) =>
    buildRepoFromUrl(url, options.resourceBranch)
  )
  const branches = new Map<string, string>()
  for (const repo of codeRepos) branches.set(repo.name, options.codeBranch)
  for (const repo of resourceRepos) branches.set(repo.name, options.resourceBranch)
  return { codeRepos, resourceRepos, branches }
}

export interface InitOptions extends SetupOptions {
  name: string
  source: string
  remote: boolean
}

export async function runNonInteractiveInit(options: InitOptions, io: CommandIO): Promise<number> {
  const state: InitialiseState = {
    name: options.name,
    source: options.source,
  }

  const validationError = validateInitialiseState(state)
  if (validationError) {
    io.stderr(validationError)
    return 1
  }

  const hasRepos =
    options.codeRepositories.length > 0 || options.resourceRepositories.length > 0
  // gh creates the remote, and looks up the account when repositories are given without --org.
  if (options.remote || (hasRepos && !options.org)) {
    requireTool("gh")
  }

  const progress = createInitProgress(io)
  const result = await executeInitialise(state, progress)
  if (!result.success) {
    io.stderr(result.error || "Initialisation failed")
    return 1
  }

  if (options.remote) {
    const targetOrg = options.org ?? (await getCurrentUserLogin())
    const remoteResult = await executeCreateRemote(targetOrg, options.name, progress)
    if (!remoteResult.success) {
      io.stderr(remoteResult.error || "Remote creation failed")
      return 1
    }
  }

  if (!hasRepos) {
    if (options.remote) {
      io.stdout(`\nWorkbench initialised and remote configured in ./${state.name}/`)
    } else {
      io.stdout(`\nWorkbench initialised in ./${state.name}/`)
      io.stdout("To add a remote: git remote add origin <url>")
    }
    io.stdout("To set up your workbench, run: workbench setup")
    return 0
  }

  const targetOrg = options.org ?? (await getCurrentUserLogin())
  const { codeRepos, resourceRepos, branches } = buildSetupRepos(options)
  const setupState: InitState = {
    selectedOrg: targetOrg,
    codeRepos,
    resourceRepos,
    branches,
    pm: options.pm,
  }

  const setupResult = await executeInit(setupState, progress)
  if (!setupResult.success) {
    io.stderr(setupResult.error?.message || "Setup failed")
    return 1
  }

  return 0
}

export function createInitCommand() {
  return defineCommand(
    "init",
    {
      description: "Initialize a new workbench (clone)",
      examples: [
        "workbench init",
        "workbench init --no-tui --name my-project",
        "workbench init --no-tui --name my-project --source myorg/custom-wb",
        "workbench init --no-tui --name my-project --pm linear",
        "workbench init --no-tui --name my-project --remote --org myorg",
        "workbench init --no-tui --name my-project --remote --org myorg --code-repository https://github.com/myorg/api",
      ],
    },
    (command) =>
      command
        .flags({
          name: {
            type: "string",
            default: "workbench",
            description: "Name for the local folder",
          },
          source: {
            type: "string",
            default: "buildhaus/workbench",
            description: "Source repository to clone from",
          },
          remote: {
            type: "boolean",
            default: false,
            description: "Create a private GitHub repo and set as origin",
          },
          ...setupFlags,
        })
        .action(async (ctx) => {
          requireTool("git")
          const setup = toSetupOptions(ctx.flags)
          const options: InitOptions = {
            ...setup,
            name: ctx.flags.name,
            source: ctx.flags.source,
            remote: ctx.flags.remote,
          }
          if (!setup.tui) {
            const exitCode = await runNonInteractiveInit(options, ctx)
            if (exitCode !== 0) {
              ctx.exitCode(exitCode)
            }
            return
          }
          await detectMode()
          let outcome: InitOutcome | undefined
          await runWorkbenchTui(
            (renderer) => {
              runInitialiseFlow(renderer, options, (result) => {
                outcome = result
                renderer.destroy()
              })
            },
            { command: "init", signal: ctx.signal }
          )
          if (outcome?.deferred) {
            ctx.stdout("\nTo set up your workbench later, run: workbench setup")
          }
          if (outcome && !outcome.success) {
            throw new Error(outcome.error ?? "Initialisation failed")
          }
        })
  )
}

export function runInitialiseFlow(
  renderer: CliRenderer,
  options: InitFlowOptions,
  onDone: (outcome: InitOutcome) => void
): void {
  setTimeout(() => {
    showSourceInput(renderer, options.source, (source) => {
      setTimeout(() => {
        showInitNameInput(renderer, options.name, (name) => {
          const state: InitialiseState = { name, source }
          void runTuiInitialise(renderer, state, (result) => {
            if (!result.success) {
              onDone({ success: false, error: result.error, deferred: false })
              return
            }
            setTimeout(() => {
              const ghMissing = (): boolean => {
                try {
                  requireTool("gh")
                  return false
                } catch (error) {
                  onDone({
                    success: false,
                    error: `Workbench initialised in ./${name}/, but this step needs gh.\n${(error as Error).message}\nThen run \`workbench setup\` in ./${name}/.`,
                    deferred: false,
                  })
                  return true
                }
              }
              showRemotePrompt(renderer, (shouldCreateRemote) => {
                if (shouldCreateRemote && ghMissing()) return
                const showSetupPrompt = () => {
                  showInitSetupPrompt(renderer, (shouldSetup) => {
                    if (shouldSetup) {
                      if (ghMissing()) return
                      void runTuiSetupAfterInit(
                        renderer,
                        (initialized) => {
                          onDone({
                            success: initialized,
                            error: initialized ? undefined : "Setup failed",
                            deferred: false,
                          })
                        },
                        options.pm
                      )
                    } else {
                      onDone({ success: true, deferred: true })
                    }
                  })
                }

                if (shouldCreateRemote) {
                  void runTuiRemoteCreation(renderer, options.org, name, () => {
                    setTimeout(showSetupPrompt, 0)
                  })
                } else {
                  setTimeout(showSetupPrompt, 0)
                }
              })
            }, 0)
          })
        })
      }, 0)
    })
  }, 0)
}

async function runTuiInitialise(
  renderer: CliRenderer,
  state: InitialiseState,
  onDone: (result: InitialiseResult) => void
): Promise<void> {
  const { appendLine, startThrottle, stopThrottle, container } = showExecutingScreen(renderer)
  const progress: InitProgress = {
    onLine: (line, isHeader, isCR) => appendLine(line, isHeader, isCR),
    startThrottle,
    stopThrottle,
  }

  const result = await executeInitialise(state, progress)
  if (!result.success) {
    appendLine(`Error: ${result.error}`, true)
  }

  if (result.success) {
    appendLine("--- Initialisation complete ---", true)
  }

  const handler = () => {
    renderer.keyInput.off("keypress", handler)
    container.visible = false
    onDone(result)
  }
  renderer.keyInput.on("keypress", handler)
}

async function runTuiRemoteCreation(
  renderer: CliRenderer,
  preselectedOrg: string | undefined,
  defaultRepoName: string,
  onDone: () => void
): Promise<void> {
  void showInitOrgSelect(renderer, preselectedOrg, "Create Remote Under", (orgLogin) => {
    setTimeout(() => {
      showRemoteNameInput(renderer, defaultRepoName, (repoName) => {
        void runTuiCreateRemote(renderer, orgLogin, repoName, onDone)
      })
    }, 0)
  })
}

async function runTuiCreateRemote(
  renderer: CliRenderer,
  org: string,
  repoName: string,
  onDone: () => void
): Promise<void> {
  const { appendLine, startThrottle, stopThrottle, container } = showExecutingScreen(renderer)
  const progress: InitProgress = {
    onLine: (line, isHeader, isCR) => appendLine(line, isHeader, isCR),
    startThrottle,
    stopThrottle,
  }

  const result = await executeCreateRemote(org, repoName, progress)
  if (!result.success) {
    appendLine(`Error: ${result.error}`, true)
  }

  const handler = () => {
    renderer.keyInput.off("keypress", handler)
    container.visible = false
    onDone()
  }
  renderer.keyInput.on("keypress", handler)
}

async function runTuiSetupAfterInit(
  renderer: CliRenderer,
  onComplete: (initialized: boolean) => void,
  pm: ProjectManagement
): Promise<void> {
  const { runInitFlow } = await import("./init.ts")
  runInitFlow(renderer, onComplete, pm)
}
