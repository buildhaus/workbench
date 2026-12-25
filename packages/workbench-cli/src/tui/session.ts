import { TextRenderable, type CliRenderer } from "@opentui/core"
import { NonInteractiveError, runTui } from "@crustjs/tui"
import { theme } from "../theme"
import { readPackageVersion } from "../version.ts"

const CTRL_C_WINDOW_MS = 3000

export interface WorkbenchTuiOptions {
  command: "init" | "setup"
  signal?: AbortSignal
}

export async function runWorkbenchTui(
  mount: (renderer: CliRenderer) => void | Promise<void>,
  options: WorkbenchTuiOptions
): Promise<void> {
  let cleanupChrome: (() => void) | undefined
  let removeFatalHandlers: (() => void) | undefined
  let cancelled = false

  try {
    await runTui(
      async (renderer) => {
        cleanupChrome = installChrome(renderer, () => {
          cancelled = true
          renderer.destroy()
        })

        const onFatal = () => {
          renderer.destroy()
          process.exit(1)
        }
        process.on("uncaughtException", onFatal)
        process.on("unhandledRejection", onFatal)
        removeFatalHandlers = () => {
          process.off("uncaughtException", onFatal)
          process.off("unhandledRejection", onFatal)
        }

        await mount(renderer)
      },
      {
        exitOnCtrlC: false,
        targetFps: 30,
        signal: options.signal,
      }
    )
    // The terminal is restored. Exit so that work still in progress stops too.
    if (cancelled) process.exit(0)
  } catch (error) {
    if (isNonInteractiveError(error)) {
      throw new Error(
        `workbench ${options.command} requires an interactive terminal. Pass --no-tui to run non-interactively.`
      )
    }
    throw error
  } finally {
    removeFatalHandlers?.()
    cleanupChrome?.()
  }
}

function isNonInteractiveError(error: unknown): boolean {
  return (
    error instanceof NonInteractiveError ||
    (error instanceof Error && error.name === "NonInteractiveError")
  )
}

function installChrome(renderer: CliRenderer, onCancel: () => void): () => void {
  const versionBadge = new TextRenderable(renderer, {
    id: "version-badge",
    content: `v${readPackageVersion()}`,
    fg: theme.tokens.subtitle.fg,
    position: "absolute",
    right: 1,
    bottom: 0,
    zIndex: 1000,
  })
  renderer.root.add(versionBadge)

  let ctrlCTimer: ReturnType<typeof setTimeout> | null = null
  let ctrlCNode: TextRenderable | null = null

  const keypressHandler = (key: { ctrl?: boolean; name?: string }) => {
    if (key.ctrl && key.name === "c") {
      if (ctrlCTimer !== null) {
        clearTimeout(ctrlCTimer)
        ctrlCTimer = null
        onCancel()
      } else {
        ctrlCNode = new TextRenderable(renderer, {
          id: "ctrl-c-prompt",
          content: "Press Ctrl+C again to exit",
          fg: theme.tokens.ctrlCPrompt.fg,
        })
        renderer.root.add(ctrlCNode)
        ctrlCTimer = setTimeout(() => {
          ctrlCTimer = null
          if (!renderer.isDestroyed && ctrlCNode) {
            renderer.root.remove(ctrlCNode)
            ctrlCNode = null
          }
        }, CTRL_C_WINDOW_MS)
      }
    }
  }
  renderer.keyInput.on("keypress", keypressHandler)

  return () => {
    if (ctrlCTimer !== null) {
      clearTimeout(ctrlCTimer)
      ctrlCTimer = null
    }
  }
}
