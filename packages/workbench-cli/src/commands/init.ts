import { type CliRenderer, type KeyEvent } from "@opentui/core"
import type { OutputStream } from "crustjs"
import { showOrgSelect } from "../screens/orgSelect.ts"
import { showRepoSelect, type Repo } from "../screens/repoSelect.ts"
import { showBranchConfig } from "../screens/branchConfig.ts"
import { showPmSelect } from "../screens/pmSelect.ts"
import { showExecutingScreen } from "../screens/executing.ts"
import { runCommand } from "../utils/spawn.ts"
import { commitPaths } from "../utils/git.ts"
import {
  DEFAULT_PM,
  writeConfig,
  writeSettings,
  type ProjectManagement,
} from "../utils/config.ts"
import { mkdirSync, rmSync } from "fs"
import { join } from "path"
import {
  CLAUDE_MCP_CONFIG_PATH,
  OPENCODE_CONFIG_PATH,
  provisionTrackerMcpServers,
} from "../utils/mcp.ts"

export interface InitState {
  selectedOrg: string
  codeRepos: Repo[]
  resourceRepos: Repo[]
  branches: Map<string, string>
  pm: ProjectManagement
}

export interface InitProgress {
  onLine: (line: string, isHeader: boolean, isCarriageReturn: boolean) => void
  startThrottle: () => void
  stopThrottle: () => void
}

export interface InitResult {
  success: boolean
  error?: Error
}

const CONFIG_COMMIT_MESSAGE = "(chore) configure workbench"

export function createInitProgress(io: { stdout: OutputStream }): InitProgress {
  return {
    onLine: (line, _isHeader, isCR) => {
      if (isCR) {
        io.stdout.write(`\r${line}`)
      } else {
        io.stdout(line)
      }
    },
    startThrottle: () => {},
    stopThrottle: () => {},
  }
}

export async function executeInit(
  state: InitState,
  progress: InitProgress
): Promise<InitResult> {
  const { onLine, startThrottle, stopThrottle } = progress

  try {
    onLine("--- Creating .workbench/ directory ---", true, false)
    mkdirSync(".workbench", { recursive: true })
    onLine("Created .workbench/", false, false)

    for (const repo of state.codeRepos) {
      const branch = state.branches.get(repo.name) ?? repo.defaultBranch
      const destPath = `projects/${repo.name}`

      onLine(`--- Adding ${destPath} ---`, true, false)
      startThrottle()
      try {
        await runCommand("git", ["submodule", "add", repo.url, destPath], (line, _, isCR) =>
          onLine(line, false, isCR)
        )
      } catch {
        stopThrottle()
        onLine(`--- Cleaning up stale submodule metadata for ${destPath} ---`, true, false)
        try { await runCommand("git", ["submodule", "deinit", "-f", destPath], () => {}) } catch {}
        try { await runCommand("git", ["rm", "-f", destPath], () => {}) } catch {}
        try { rmSync(join(".git", "modules", destPath), { recursive: true, force: true }) } catch {}
        startThrottle()
        await runCommand("git", ["submodule", "add", repo.url, destPath], (line, _, isCR) =>
          onLine(line, false, isCR)
        )
      } finally {
        stopThrottle()
      }

      onLine(`--- Checking out branch ${branch} for ${repo.name} ---`, true, false)
      startThrottle()
      try {
        await runCommand("git", ["-C", destPath, "checkout", branch], (line, _, isCR) =>
          onLine(line, false, isCR)
        )
      } catch {
        await runCommand("git", ["-C", destPath, "checkout", "-b", branch], (line, _, isCR) =>
          onLine(line, false, isCR)
        )
      } finally {
        stopThrottle()
      }
    }

    for (const repo of state.resourceRepos) {
      const branch = state.branches.get(repo.name) ?? repo.defaultBranch
      const destPath = `resources/${repo.name}`

      onLine(`--- Adding ${destPath} ---`, true, false)
      startThrottle()
      try {
        await runCommand("git", ["submodule", "add", repo.url, destPath], (line, _, isCR) =>
          onLine(line, false, isCR)
        )
      } catch {
        stopThrottle()
        onLine(`--- Cleaning up stale submodule metadata for ${destPath} ---`, true, false)
        try { await runCommand("git", ["submodule", "deinit", "-f", destPath], () => {}) } catch {}
        try { await runCommand("git", ["rm", "-f", destPath], () => {}) } catch {}
        try { rmSync(join(".git", "modules", destPath), { recursive: true, force: true }) } catch {}
        startThrottle()
        await runCommand("git", ["submodule", "add", repo.url, destPath], (line, _, isCR) =>
          onLine(line, false, isCR)
        )
      } finally {
        stopThrottle()
      }

      onLine(`--- Checking out branch ${branch} for ${repo.name} ---`, true, false)
      startThrottle()
      try {
        await runCommand("git", ["-C", destPath, "checkout", branch], (line, _, isCR) =>
          onLine(line, false, isCR)
        )
      } catch {
        await runCommand("git", ["-C", destPath, "checkout", "-b", branch], (line, _, isCR) =>
          onLine(line, false, isCR)
        )
      } finally {
        stopThrottle()
      }
    }

    onLine("--- Writing .workbench/config.yaml ---", true, false)
    writeConfig(state.selectedOrg, state.codeRepos, state.resourceRepos, state.branches)
    onLine("Config written successfully.", false, false)

    onLine("--- Writing .workbench/settings.yml ---", true, false)
    writeSettings(state.pm)
    onLine("Settings written successfully.", false, false)

    onLine("--- Provisioning MCP servers for the selected tracker ---", true, false)
    provisionTrackerMcpServers(state.pm)
    onLine("MCP configuration written successfully.", false, false)

    onLine("--- Committing workbench configuration ---", true, false)
    const ownedPaths = [
      ".workbench",
      ".gitmodules",
      OPENCODE_CONFIG_PATH,
      CLAUDE_MCP_CONFIG_PATH,
      ...state.codeRepos.map((repo) => `projects/${repo.name}`),
      ...state.resourceRepos.map((repo) => `resources/${repo.name}`),
    ]
    const commitResult = await commitPaths(ownedPaths, CONFIG_COMMIT_MESSAGE)

    if (commitResult.outcome === "committed") {
      onLine("Configuration committed.", false, false)
    } else if (commitResult.outcome === "nothing-to-commit") {
      onLine("No configuration changes to commit.", false, false)
    } else {
      onLine(`Warning: could not commit workbench configuration: ${commitResult.warning}`, false, false)
    }

    return { success: true }
  } catch (error) {
    return { success: false, error: error as Error }
  }
}

export function runInitFlow(
  renderer: CliRenderer,
  onComplete: (initialized: boolean) => void,
  initialPm: ProjectManagement = DEFAULT_PM
): void {
  const state: Partial<InitState> = {}

  void showOrgSelect(renderer, (orgLogin) => {
    state.selectedOrg = orgLogin

    void showRepoSelect(
      renderer,
      orgLogin,
      "Select Code Repositories (projects/)",
      (codeRepos) => {
        state.codeRepos = codeRepos

        void showRepoSelect(
          renderer,
          orgLogin,
          "Select Resource Repositories (resources/)",
          (resourceRepos) => {
            state.resourceRepos = resourceRepos

            const allRepos = [...codeRepos, ...resourceRepos]
            setTimeout(() => {
              showBranchConfig(renderer, allRepos, (branches) => {
                state.branches = branches

                setTimeout(() => {
                  showPmSelect(renderer, initialPm, (pm) => {
                    state.pm = pm

                    setTimeout(() => {
                      void runInit(renderer, state as InitState, onComplete)
                    }, 0)
                  })
                }, 0)
              })
            }, 0)
          },
          { requireSelection: false }
        )
      },
      { requireSelection: true }
    )
  })
}

async function runInit(
  renderer: CliRenderer,
  state: InitState,
  onComplete: (initialized: boolean) => void
): Promise<void> {
  const { appendLine, startThrottle, stopThrottle, container: execContainer } =
    showExecutingScreen(renderer)

  const progress: InitProgress = {
    onLine: (line, isHeader, isCR) => appendLine(line, isHeader, isCR),
    startThrottle,
    stopThrottle,
  }

  const result = await executeInit(state, progress)

  if (result.success) {
    appendLine(" ", false)
    appendLine("--- Init complete! Press any key to return to menu ---", true)
  } else {
    appendLine(" ", false)
    appendLine(`--- Error: ${result.error} ---`, true)
    appendLine("Init aborted. Press any key to return to menu.", false)
  }

  const keypressHandler = (_key: KeyEvent) => {
    renderer.keyInput.off("keypress", keypressHandler)
    execContainer.visible = false
    onComplete(result.success)
  }
  renderer.keyInput.on("keypress", keypressHandler)
}
