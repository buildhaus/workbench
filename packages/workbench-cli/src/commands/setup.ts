import { existsSync } from "node:fs"
import { CrustError, defineCommand } from "crustjs"
import { checkAuth, checkRepoRoot } from "../utils/gh.ts"
import { showMainMenu } from "../screens/mainMenu.ts"
import { createInitProgress, executeInit, runInitFlow, type InitState } from "./init.ts"
import { buildSetupRepos } from "./initialise.ts"
import { setupFlags, toSetupOptions, type SetupOptions } from "./flags.ts"
import type { CommandIO } from "./io.ts"
import { detectMode } from "../theme"
import { runWorkbenchTui } from "../tui/session.ts"
import { requireTool } from "../utils/tools.ts"

function hasRepositories(options: SetupOptions): boolean {
  return options.codeRepositories.length > 0 || options.resourceRepositories.length > 0
}

export async function runNonInteractiveSetup(
  options: SetupOptions,
  io: CommandIO
): Promise<number> {
  if (!options.org) {
    throw new CrustError("VALIDATION", "organization is required (--org)")
  }

  if (!hasRepositories(options)) {
    throw new CrustError(
      "VALIDATION",
      "at least one repository required (--code-repository or --resource-repository)"
    )
  }

  if (existsSync(".workbench/config.yaml")) {
    io.stderr(".workbench/ already exists")
    return 1
  }

  checkAuth()

  const { codeRepos, resourceRepos, branches } = buildSetupRepos(options)
  const state: InitState = {
    selectedOrg: options.org,
    codeRepos,
    resourceRepos,
    branches,
    pm: options.pm,
  }

  const result = await executeInit(state, createInitProgress(io))
  if (!result.success) {
    io.stderr(result.error?.message || "Initialization failed")
    return 1
  }

  return 0
}

export function createSetupCommand() {
  return defineCommand(
    "setup",
    {
      description: "Set up an existing workbench repository",
      examples: [
        "workbench setup",
        "workbench setup --no-tui --org myorg --code-repository https://github.com/myorg/backend",
        "workbench setup --no-tui --org myorg --code-repository https://github.com/myorg/backend --pm linear",
      ],
    },
    (command) =>
      command
        .flags({ ...setupFlags })
        .action(async (ctx) => {
          requireTool("git")
          requireTool("gh")
          const options = toSetupOptions(ctx.flags)
          if (!options.tui) {
            const exitCode = await runNonInteractiveSetup(options, ctx)
            if (exitCode !== 0) {
              ctx.exitCode(exitCode)
            }
            return
          }
          if (options.org || hasRepositories(options)) {
            throw new CrustError(
              "VALIDATION",
              "--org, --code-repository and --resource-repository only work with --no-tui. Add --no-tui, or remove them to use the menu."
            )
          }
          await detectMode()
          await runWorkbenchTui(
            (renderer) => {
              checkAuth()
              checkRepoRoot()
              const isInitialized = existsSync(".workbench/config.yaml")
              const launchMainMenu = (initialized: boolean): void => {
                showMainMenu(renderer, initialized, {
                  onInit: () => runInitFlow(renderer, launchMainMenu, options.pm),
                  onExit: () => renderer.destroy(),
                })
              }
              launchMainMenu(isInitialized)
            },
            { command: "setup", signal: ctx.signal }
          )
        })
  )
}
