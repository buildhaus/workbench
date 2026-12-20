import type { ServiceDefinition } from "./registry.ts"

export const INTERACTIVE_TTY_ERROR = "Authentication requires an interactive terminal (stdin is not a TTY)."

export interface PromptInput {
  isTTY?: boolean
  setRawMode?: (mode: boolean) => void
  setEncoding?: (encoding: BufferEncoding) => void
  resume?: () => void
  pause?: () => void
  on(event: string, listener: (...args: any[]) => void): unknown
  removeListener(event: string, listener: (...args: any[]) => void): unknown
}

export interface PromptOutput {
  write(chunk: string): unknown
}

export type ServiceChoice = Pick<ServiceDefinition, "name" | "displayName">

const CTRL_C = "\u0003"
const ESCAPE = "\u001b"
const BACKSPACE = "\u007f"
const BACKSPACE_ALT = "\b"
const CR = "\r"
const LF = "\n"
const PRINTABLE_MIN = 0x20
const ESCAPE_FINAL_MIN = 0x40
const ESCAPE_FINAL_MAX = 0x7e
const SELECTION_PROMPT = "Selection: "

interface ReadLineOptions {
  echo: boolean
  prompt?: string
  validate?: (value: string) => string | null
}

export async function promptSecret(
  message: string,
  input: PromptInput,
  output: PromptOutput
): Promise<string | null> {
  requireInteractiveTerminal(input)
  output.write(message)
  return readLine(input, output, { echo: false })
}

export async function promptSelection<T extends ServiceChoice>(
  message: string,
  services: readonly T[],
  input: PromptInput,
  output: PromptOutput
): Promise<T | null> {
  requireInteractiveTerminal(input)
  if (services.length === 0) {
    throw new Error("No services available to select.")
  }
  output.write(`${message}\n`)
  services.forEach((service, index) => output.write(`${index + 1}) ${service.displayName}\n`))

  const value = await readLine(input, output, {
    echo: true,
    prompt: SELECTION_PROMPT,
    validate: (line) => {
      const trimmed = line.trim()
      const index = Number.parseInt(trimmed, 10)
      const isValid = /^\d+$/.test(trimmed) && index >= 1 && index <= services.length
      return isValid ? null : `Invalid selection. Enter a number between 1 and ${services.length}.`
    },
  })
  if (value === null) {
    return null
  }
  return services[Number.parseInt(value.trim(), 10) - 1]
}

function requireInteractiveTerminal(input: PromptInput): void {
  if (!input.isTTY) {
    throw new Error(INTERACTIVE_TTY_ERROR)
  }
}

function readLine(input: PromptInput, output: PromptOutput, options: ReadLineOptions): Promise<string | null> {
  return new Promise((resolve) => {
    let value = ""
    let escapeState = 0
    let settled = false

    function finish(result: string | null): void {
      if (settled) {
        return
      }
      settled = true
      input.removeListener("data", onData)
      input.removeListener("end", onCancel)
      input.removeListener("close", onCancel)
      input.removeListener("error", onCancel)
      if (input.setRawMode) {
        try {
          input.setRawMode(false)
        } catch {
          // Ignore failures while restoring the terminal.
        }
      }
      if (input.pause) {
        try {
          input.pause()
        } catch {
          // Ignore failures while pausing the stream.
        }
      }
      resolve(result)
    }

    function onCancel(): void {
      finish(null)
    }

    function onData(chunk: unknown): void {
      const text =
        typeof chunk === "string" ? chunk : Buffer.isBuffer(chunk) ? chunk.toString("utf8") : String(chunk)
      for (const char of text) {
        if (settled) {
          return
        }
        if (escapeState === 1) {
          escapeState = char === "[" || char === "O" ? 2 : 0
          continue
        }
        if (escapeState === 2) {
          const code = char.charCodeAt(0)
          if (code >= ESCAPE_FINAL_MIN && code <= ESCAPE_FINAL_MAX) {
            escapeState = 0
          }
          continue
        }
        if (char === ESCAPE) {
          escapeState = 1
          continue
        }
        if (char === CTRL_C) {
          output.write("\n")
          finish(null)
          return
        }
        if (char === CR || char === LF) {
          output.write("\n")
          if (options.validate) {
            const error = options.validate(value)
            if (error) {
              output.write(`${error}\n`)
              value = ""
              if (options.prompt) {
                output.write(options.prompt)
              }
              continue
            }
          }
          finish(value)
          return
        }
        if (char === BACKSPACE || char === BACKSPACE_ALT) {
          if (value.length === 0) {
            continue
          }
          value = value.slice(0, -1)
          if (options.echo) {
            output.write("\b \b")
          }
          continue
        }
        if (char.charCodeAt(0) < PRINTABLE_MIN) {
          continue
        }
        value += char
        if (options.echo) {
          output.write(char)
        }
      }
    }

    input.setEncoding?.("utf8")
    input.setRawMode?.(true)
    input.resume?.()
    input.on("data", onData)
    input.on("end", onCancel)
    input.on("close", onCancel)
    input.on("error", onCancel)
    if (options.prompt) {
      output.write(options.prompt)
    }
  })
}
