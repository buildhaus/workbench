import { accessSync, constants, statSync } from "node:fs"
import { delimiter, join } from "node:path"

export type ToolName = "git" | "gh"

const INSTALL_HINTS: Record<ToolName, string> = {
  git: [
    "git is not installed or not on PATH.",
    "  Install Git from https://git-scm.com/downloads",
    "  Windows: https://git-scm.com/download/win",
    "  macOS: run `xcode-select --install` or `brew install git`",
  ].join("\n"),
  gh: [
    "GitHub CLI (gh) is not installed or not on PATH.",
    "  Install it from https://cli.github.com/",
    "  Windows: run `winget install --id GitHub.cli`",
    "  macOS: run `brew install gh`",
  ].join("\n"),
}

/**
 * Locate an executable on PATH without spawning a shell.
 * On Windows, checks PATHEXT extensions (.EXE, .CMD, .BAT, ...).
 */
export function findOnPath(
  tool: string,
  env: NodeJS.ProcessEnv = process.env
): string | null {
  const pathValue = env.PATH ?? env.Path ?? ""
  if (!pathValue) return null

  const isWindows = process.platform === "win32"
  const extensions = isWindows
    ? (env.PATHEXT ?? ".EXE;.CMD;.BAT;.COM").split(";").filter(Boolean)
    : [""]

  for (const dir of pathValue.split(delimiter)) {
    if (!dir) continue
    for (const ext of extensions) {
      const name =
        isWindows && ext && !tool.toLowerCase().endsWith(ext.toLowerCase())
          ? `${tool}${ext}`
          : tool
      const candidate = join(dir, name)
      try {
        if (!statSync(candidate).isFile()) continue
        accessSync(candidate, isWindows ? constants.F_OK : constants.X_OK)
        return candidate
      } catch {
        // not in this directory — keep searching
      }
    }
  }
  return null
}

/**
 * Throws an actionable error if `tool` is not available on PATH.
 */
export function requireTool(tool: ToolName): string {
  const resolved = findOnPath(tool)
  if (!resolved) {
    throw new Error(INSTALL_HINTS[tool])
  }
  return resolved
}
