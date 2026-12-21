import { createCliRenderer, TextRenderable, type CliRenderer } from "@opentui/core"
import { existsSync } from "node:fs"
import { checkAuth, checkRepoRoot, getCurrentUserLogin } from "./utils/gh.ts"
import { showMainMenu } from "./screens/mainMenu.ts"
import { runInitFlow, executeInit, type InitState, type InitProgress } from "./commands/init.ts"
import { executeInitialise, executeCreateRemote, validateInitialiseState, runInitialiseFlow, type InitialiseState } from "./commands/initialise.ts"
import { executeSync } from "./commands/sync.ts"
import { CliArgsError, formatArgumentError, parseCliArgs, printHelp, type CliArgs } from "./args.ts"
import { readPackageVersion } from "./version.ts"
import { runJudgeCommand } from "./commands/judge.ts"
import { runAuthCommand } from "./commands/auth.ts"
import { buildRepoFromUrl } from "./utils/repo.ts"
import type { Repo } from "./screens/repoSelect.ts"
import { theme, detectMode } from "./theme"

const JUDGE_COMMAND = "judge"
const AUTH_COMMAND = "auth"

if (process.argv[2] === AUTH_COMMAND) {
  void runAuthCommand(process.argv.slice(3)).then((exitCode) => process.exit(exitCode))
} else if (process.argv[2] === JUDGE_COMMAND) {
  void runJudgeCommand(process.argv.slice(3)).then((exitCode) => process.exit(exitCode))
} else {
  runMainCli()
}

function runMainCli(): void {
  const args = loadCliArgs()

  if (args.help || process.argv.length === 2) {
    printHelp()
    process.exit(0)
  }

  if (args.version) {
    console.log(readPackageVersion())
    process.exit(0)
  }

  if (args.sync) {
    void runSync(args)
  } else if (args.init) {
    if (args.noTui) {
      void runNonInteractiveInitCmd(args)
    } else {
      void runTuiInitMode(args)
    }
  } else if (args.tui) {
    void runTuiMode(args)
  } else {
    void runNonInteractiveInit(args)
  }
}

function loadCliArgs(): CliArgs {
  try {
    return parseCliArgs()
  } catch (error) {
    if (!(error instanceof CliArgsError)) {
      throw error
    }
    console.error(formatArgumentError(error.message))
    process.exit(1)
  }
}

async function runSync(args: CliArgs): Promise<void> {
  const result = await executeSync()

  if (!result.success) {
    if (result.error) {
      console.error(result.error)
    }
    process.exit(1)
  }

  process.exit(0)
}

async function runTuiMode(args: CliArgs): Promise<void> {
  checkAuth()
  checkRepoRoot()

  await detectMode()
  const renderer: CliRenderer = await createCliRenderer({
    exitOnCtrlC: false,
    exitSignals: ["SIGTERM", "SIGQUIT", "SIGABRT", "SIGHUP"],
    targetFps: 30,
  })

  const version = readPackageVersion()

  const versionBadge = new TextRenderable(renderer, {
    id: "version-badge",
    content: `v${version}`,
    fg: theme.tokens.subtitle.fg,
    position: "absolute",
    right: 1,
    bottom: 0,
    zIndex: 1000,
  })
  renderer.root.add(versionBadge)

  let ctrlCTimer: ReturnType<typeof setTimeout> | null = null
  let ctrlCNode: TextRenderable | null = null

  renderer.keyInput.on("keypress", (key) => {
    if (key.ctrl && key.name === "c") {
      if (ctrlCTimer !== null) {
        clearTimeout(ctrlCTimer)
        renderer.destroy()
        process.exit(0)
      } else {
        ctrlCNode = new TextRenderable(renderer, {
          id: "ctrl-c-prompt",
          content: "Press Ctrl+C again to exit",
          fg: theme.tokens.ctrlCPrompt.fg,
        })
        renderer.root.add(ctrlCNode)
        ctrlCTimer = setTimeout(() => {
          if (ctrlCNode) {
            renderer.root.remove(ctrlCNode.id)
            ctrlCNode = null
          }
          ctrlCTimer = null
        }, 3000)
      }
    }
  })

  process.on("uncaughtException", () => {
    renderer.destroy()
    process.exit(1)
  })
  process.on("unhandledRejection", () => {
    renderer.destroy()
    process.exit(1)
  })

  const isInitialized = existsSync(".workbench/config.yaml")

  function launchMainMenu(initialized: boolean): void {
    showMainMenu(renderer, initialized, {
      onInit: () => runInitFlow(renderer, launchMainMenu, args.pm),
      onExit: () => {
        renderer.destroy()
        process.exit(0)
      },
    })
  }

  launchMainMenu(isInitialized)
}

async function runNonInteractiveInit(args: CliArgs): Promise<void> {
  if (!args.org) {
    console.error("organization is required (--org)")
    process.exit(1)
  }

  const hasRepos = args.codeRepositories.length > 0 || args.resourceRepositories.length > 0
  if (!hasRepos) {
    console.error("at least one repository required")
    process.exit(1)
  }

  if (existsSync(".workbench/config.yaml")) {
    console.error(".workbench/ already exists")
    process.exit(1)
  }

  checkAuth()

  const codeRepos: Repo[] = args.codeRepositories.map((url) =>
    buildRepoFromUrl(url, args.codeBranch)
  )
  const resourceRepos: Repo[] = args.resourceRepositories.map((url) =>
    buildRepoFromUrl(url, args.resourceBranch)
  )

  const branches = new Map<string, string>()
  for (const repo of codeRepos) {
    branches.set(repo.name, args.codeBranch)
  }
  for (const repo of resourceRepos) {
    branches.set(repo.name, args.resourceBranch)
  }

  const state: InitState = {
    selectedOrg: args.org,
    codeRepos,
    resourceRepos,
    branches,
    pm: args.pm,
  }

  const stdoutProgress: InitProgress = {
    onLine: (line, isHeader, isCR) => {
      if (isCR) {
        process.stdout.write(`\r${line}`)
      } else {
        console.log(line)
      }
    },
    startThrottle: () => {},
    stopThrottle: () => {},
  }

  const result = await executeInit(state, stdoutProgress)

  if (!result.success) {
    console.error(result.error?.message || "Initialization failed")
    process.exit(1)
  }

  process.exit(0)
}

async function runNonInteractiveInitCmd(args: CliArgs): Promise<void> {
  const state: InitialiseState = {
    name: args.name,
    source: args.source,
  }

  const validationError = validateInitialiseState(state)
  if (validationError) {
    console.error(validationError)
    process.exit(1)
  }

  const stdoutProgress: InitProgress = {
    onLine: (line, isHeader, isCR) => {
      if (isCR) {
        process.stdout.write(`\r${line}`)
      } else {
        console.log(line)
      }
    },
    startThrottle: () => {},
    stopThrottle: () => {},
  }

  const result = await executeInitialise(state, stdoutProgress)

  if (!result.success) {
    console.error(result.error || "Initialisation failed")
    process.exit(1)
  }

  if (args.remote) {
    const targetOrg = args.org ?? (await getCurrentUserLogin())
    const remoteResult = await executeCreateRemote(targetOrg, args.name, stdoutProgress)
    if (!remoteResult.success) {
      console.error(remoteResult.error || "Remote creation failed")
      process.exit(1)
    }
  }

  const hasRepos = args.codeRepositories.length > 0 || args.resourceRepositories.length > 0
  if (!hasRepos) {
    if (args.remote) {
      console.log(`\nWorkbench initialised and remote configured in ./${state.name}/`)
    } else {
      console.log(`\nWorkbench initialised in ./${state.name}/`)
      console.log("To add a remote: git remote add origin <url>")
    }
    console.log("To set up your workbench, run: workbench --tui")
    process.exit(0)
  }

  const targetOrg = args.org ?? (await getCurrentUserLogin())
  const codeRepos: Repo[] = args.codeRepositories.map((url) =>
    buildRepoFromUrl(url, args.codeBranch)
  )
  const resourceRepos: Repo[] = args.resourceRepositories.map((url) =>
    buildRepoFromUrl(url, args.resourceBranch)
  )
  const branches = new Map<string, string>()
  for (const repo of codeRepos) branches.set(repo.name, args.codeBranch)
  for (const repo of resourceRepos) branches.set(repo.name, args.resourceBranch)

  const setupState: InitState = {
    selectedOrg: targetOrg,
    codeRepos,
    resourceRepos,
    branches,
    pm: args.pm,
  }

  const setupResult = await executeInit(setupState, stdoutProgress)

  if (!setupResult.success) {
    console.error(setupResult.error?.message || "Setup failed")
    process.exit(1)
  }

  process.exit(0)
}

async function runTuiInitMode(args: CliArgs): Promise<void> {
  await detectMode()
  const renderer: CliRenderer = await createCliRenderer({
    exitOnCtrlC: false,
    exitSignals: ["SIGTERM", "SIGQUIT", "SIGABRT", "SIGHUP"],
    targetFps: 30,
  })

  const version = readPackageVersion()

  const versionBadge = new TextRenderable(renderer, {
    id: "version-badge",
    content: `v${version}`,
    fg: theme.tokens.subtitle.fg,
    position: "absolute",
    right: 1,
    bottom: 0,
    zIndex: 1000,
  })
  renderer.root.add(versionBadge)

  let ctrlCTimer: ReturnType<typeof setTimeout> | null = null
  let ctrlCNode: TextRenderable | null = null

  renderer.keyInput.on("keypress", (key) => {
    if (key.ctrl && key.name === "c") {
      if (ctrlCTimer !== null) {
        clearTimeout(ctrlCTimer)
        renderer.destroy()
        process.exit(0)
      } else {
        ctrlCNode = new TextRenderable(renderer, {
          id: "ctrl-c-prompt",
          content: "Press Ctrl+C again to exit",
          fg: theme.tokens.ctrlCPrompt.fg,
        })
        renderer.root.add(ctrlCNode)
        ctrlCTimer = setTimeout(() => {
          if (ctrlCNode) {
            renderer.root.remove(ctrlCNode.id)
            ctrlCNode = null
          }
          ctrlCTimer = null
        }, 3000)
      }
    }
  })

  process.on("uncaughtException", () => {
    renderer.destroy()
    process.exit(1)
  })
  process.on("unhandledRejection", () => {
    renderer.destroy()
    process.exit(1)
  })

  runInitialiseFlow(renderer, args, () => {
    renderer.destroy()
    process.exit(0)
  })
}
