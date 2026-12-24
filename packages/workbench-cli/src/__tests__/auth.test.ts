import { describe, expect, test } from "bun:test"
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { captureExecute } from "crustjs/testing"
import { buildApp } from "../app.ts"
import { EXIT_CODES, type AuthDeps } from "../commands/auth.ts"
import { INTERACTIVE_TTY_ERROR, type ServiceChoice } from "../auth/prompt.ts"
import { TYPESAFE_SERVICE } from "../auth/registry.ts"
import { saveCredential } from "../auth/store.ts"

const PLATFORM = process.platform
const UNIX = PLATFORM !== "win32"
const API_KEY = "test-key"

interface Harness {
  home: string
  credentialsPath: string
  stdout: string[]
  stderr: string[]
  deps: Partial<AuthDeps>
  control: {
    secret: string | null
    selection: ServiceChoice | null | undefined
    tty: boolean
    promptCalls: number
    selectCalls: number
    lastSelectionServices: readonly ServiceChoice[]
  }
  cleanup: () => void
}

function makeHarness(): Harness {
  const home = mkdtempSync(join(tmpdir(), "workbench-auth-cmd-"))
  const path = join(home, ".config", "workbench", "credentials.json")
  const stdout: string[] = []
  const stderr: string[] = []
  const control: Harness["control"] = {
    secret: API_KEY,
    selection: undefined,
    tty: true,
    promptCalls: 0,
    selectCalls: 0,
    lastSelectionServices: [],
  }
  const deps: Partial<AuthDeps> = {
    credentialsPath: path,
    platform: PLATFORM,
    isStdinTTY: () => control.tty,
    promptSecret: async () => {
      control.promptCalls += 1
      return control.secret
    },
    selectService: async (_message, services) => {
      control.selectCalls += 1
      control.lastSelectionServices = services
      if (control.selection !== undefined) {
        return control.selection
      }
      return services[0] ?? null
    },
  }
  return { home, credentialsPath: path, stdout, stderr, deps, control, cleanup: () => rmSync(home, { recursive: true, force: true }) }
}

async function withHarness(run: (harness: Harness) => Promise<void>): Promise<void> {
  const harness = makeHarness()
  try {
    await run(harness)
  } finally {
    harness.cleanup()
  }
}

async function runAuth(harness: Harness, argv: string[]): Promise<number> {
  const result = await captureExecute(buildApp({ auth: harness.deps }), ["auth", ...argv])
  if (result.stdout) harness.stdout.push(result.stdout.trimEnd())
  if (result.stderr) harness.stderr.push(result.stderr.trimEnd())
  return result.exitCode
}

function combinedOutput(harness: Harness): string {
  return [...harness.stdout, ...harness.stderr].join("\n")
}

function seedCredential(path: string, service = "typesafe", apiKey = API_KEY): void {
  saveCredential(path, service, { apiKey }, PLATFORM)
}

describe("auth framework routing", () => {
  test("auth with no subcommand prints help and exits 0", async () => {
    await withHarness(async (h) => {
      expect(await runAuth(h, [])).toBe(EXIT_CODES.ok)
      expect(h.stdout.join("\n")).toContain("login")
      expect(h.stdout.join("\n")).toContain("logout")
    })
  })

  test.each([
    [["--help"], "Store credentials"],
    [["login", "--help"], "Store credentials for a service"],
    [["logout", "--help"], "Remove stored credentials for a service"],
  ])("prints help for %j and exits 0", async (argv, expected) => {
    await withHarness(async (h) => {
      expect(await runAuth(h, argv)).toBe(EXIT_CODES.ok)
      expect(h.stdout.join("\n")).toContain(expected)
    })
  })

  test("unknown flags exit 2 with a usage error", async () => {
    await withHarness(async (h) => {
      expect(await runAuth(h, ["--bogus"])).toBe(2)
      expect(h.stderr.join("\n")).toContain("Unknown flag")
    })
  })

  test("unknown subcommands exit 2 with a usage error", async () => {
    await withHarness(async (h) => {
      expect(await runAuth(h, ["bogus"])).toBe(2)
      expect(h.stderr.join("\n")).toContain("Unknown command")
    })
  })

  test("extra positionals exit 2 with a usage error", async () => {
    await withHarness(async (h) => {
      expect(await runAuth(h, ["login", "typesafe", "extra"])).toBe(2)
      expect(h.stderr.join("\n")).toContain("extra")
    })
  })
})

describe("auth login", () => {
  test("saves and reports credentials for a new service", async () => {
    await withHarness(async (h) => {
      expect(await runAuth(h, ["login", "typesafe"])).toBe(EXIT_CODES.ok)
      expect(h.stdout.join("\n")).toContain("Saved credentials for TypeSafe")
      const stored = JSON.parse(readFileSync(h.credentialsPath, "utf-8"))
      expect(stored.services.typesafe.apiKey).toBe(API_KEY)
      if (UNIX) {
        expect(statSync(h.credentialsPath).mode & 0o777).toBe(0o600)
        expect(statSync(dirname(h.credentialsPath)).mode & 0o777).toBe(0o700)
      }
    })
  })

  test("trims the entered key before saving", async () => {
    await withHarness(async (h) => {
      h.control.secret = "  trimmed-key  "
      expect(await runAuth(h, ["login", "typesafe"])).toBe(EXIT_CODES.ok)
      const stored = JSON.parse(readFileSync(h.credentialsPath, "utf-8"))
      expect(stored.services.typesafe.apiKey).toBe("trimmed-key")
    })
  })

  test("reports update messaging on overwrite", async () => {
    await withHarness(async (h) => {
      await runAuth(h, ["login", "typesafe"])
      h.stdout.length = 0

      expect(await runAuth(h, ["login", "typesafe"])).toBe(EXIT_CODES.ok)
      expect(h.stdout.join("\n")).toContain("Updated credentials for TypeSafe")
    })
  })

  test("accepts case-insensitive service names", async () => {
    await withHarness(async (h) => {
      for (const service of ["TypeSafe", "TYPESAFE", "  typesafe  "]) {
        expect(await runAuth(h, ["login", service])).toBe(EXIT_CODES.ok)
      }
      expect(h.stdout.filter((line) => line.includes("credentials for TypeSafe")).length).toBe(3)
    })
  })

  test("rejects empty or whitespace-only input without writing", async () => {
    await withHarness(async (h) => {
      for (const secret of ["", "   "]) {
        h.control.secret = secret
        expect(await runAuth(h, ["login", "typesafe"])).toBe(EXIT_CODES.error)
        expect(h.stderr.join("\n")).toContain("empty")
        expect(existsSync(h.credentialsPath)).toBe(false)
      }
    })
  })

  test("cancelling the secret prompt exits non-zero without writing", async () => {
    await withHarness(async (h) => {
      h.control.secret = null
      expect(await runAuth(h, ["login", "typesafe"])).toBe(EXIT_CODES.error)
      expect(combinedOutput(h).toLowerCase()).toContain("cancel")
      expect(existsSync(h.credentialsPath)).toBe(false)
    })
  })

  test("refuses non-TTY stdin without prompting", async () => {
    await withHarness(async (h) => {
      h.control.tty = false
      expect(await runAuth(h, ["login", "typesafe"])).toBe(EXIT_CODES.error)
      expect(h.stderr.join("\n")).toContain(INTERACTIVE_TTY_ERROR)
      expect(h.control.promptCalls).toBe(0)
      expect(existsSync(h.credentialsPath)).toBe(false)
    })
  })

  test("refuses non-TTY stdin before showing the service picker", async () => {
    await withHarness(async (h) => {
      h.control.tty = false
      expect(await runAuth(h, ["login"])).toBe(EXIT_CODES.error)
      expect(h.stderr.join("\n")).toContain(INTERACTIVE_TTY_ERROR)
      expect(h.control.selectCalls).toBe(0)
    })
  })

  test("errors for unknown services and lists available ones", async () => {
    await withHarness(async (h) => {
      expect(await runAuth(h, ["login", "mystery"])).toBe(EXIT_CODES.error)
      expect(h.stderr.join("\n")).toContain("Unknown service")
      expect(h.stderr.join("\n")).toContain("TypeSafe (typesafe)")
      expect(h.control.promptCalls).toBe(0)
    })
  })

  test("uses the injected picker when the service is omitted", async () => {
    await withHarness(async (h) => {
      h.control.selection = TYPESAFE_SERVICE
      expect(await runAuth(h, ["login"])).toBe(EXIT_CODES.ok)
      expect(h.control.selectCalls).toBe(1)
      expect(h.control.lastSelectionServices.map((s) => s.name)).toEqual(["typesafe"])
      expect(h.stdout.join("\n")).toContain("Saved credentials for TypeSafe")
    })
  })

  test("cancelling the service picker exits non-zero without writing", async () => {
    await withHarness(async (h) => {
      h.control.selection = null
      expect(await runAuth(h, ["login"])).toBe(EXIT_CODES.error)
      expect(combinedOutput(h).toLowerCase()).toContain("cancel")
      expect(existsSync(h.credentialsPath)).toBe(false)
    })
  })

  test("surfaces a malformed credential store without prompting or leaking keys", async () => {
    await withHarness(async (h) => {
      const malformed = '{"version":1,"services":{"typesafe":{"apiKey":"super-secret-key"'
      mkdirSync(dirname(h.credentialsPath), { recursive: true })
      writeFileSync(h.credentialsPath, malformed, { mode: 0o600 })

      expect(await runAuth(h, ["login", "typesafe"])).toBe(EXIT_CODES.error)
      expect(h.stderr.join("\n")).toContain("not valid JSON")
      expect(h.stderr.join("\n")).not.toContain("super-secret-key")
      expect(h.control.promptCalls).toBe(0)
    })
  })

  test("surfaces loose Unix permissions before prompting", async () => {
    if (!UNIX) return
    await withHarness(async (h) => {
      seedCredential(h.credentialsPath, "typesafe", "super-secret-key")
      chmodSync(h.credentialsPath, 0o644)

      expect(await runAuth(h, ["login", "typesafe"])).toBe(EXIT_CODES.error)
      expect(h.stderr.join("\n")).toContain("chmod 600")
      expect(h.stderr.join("\n")).not.toContain("super-secret-key")
      expect(h.control.promptCalls).toBe(0)
    })
  })
})

describe("auth logout", () => {
  test("removes stored credentials and prints confirmation", async () => {
    await withHarness(async (h) => {
      seedCredential(h.credentialsPath)
      expect(await runAuth(h, ["logout", "typesafe"])).toBe(EXIT_CODES.ok)
      expect(h.stdout.join("\n")).toContain("Credentials removed for TypeSafe")
      expect(existsSync(h.credentialsPath)).toBe(false)
      expect(existsSync(dirname(h.credentialsPath))).toBe(true)
    })
  })

  test("is an idempotent no-op for known but unstored services", async () => {
    await withHarness(async (h) => {
      expect(await runAuth(h, ["logout", "typesafe"])).toBe(EXIT_CODES.ok)
      expect(h.stdout.join("\n")).toContain("No credentials stored for TypeSafe")
      expect(h.control.promptCalls).toBe(0)
    })
  })

  test("errors for unknown services and lists available ones", async () => {
    await withHarness(async (h) => {
      expect(await runAuth(h, ["logout", "mystery"])).toBe(EXIT_CODES.error)
      expect(h.stderr.join("\n")).toContain("TypeSafe (typesafe)")
    })
  })

  test("lists stored services via the picker when the service is omitted", async () => {
    await withHarness(async (h) => {
      seedCredential(h.credentialsPath)
      h.control.selection = TYPESAFE_SERVICE
      expect(await runAuth(h, ["logout"])).toBe(EXIT_CODES.ok)
      expect(h.control.selectCalls).toBe(1)
      expect(h.control.lastSelectionServices).toEqual([{ name: "typesafe", displayName: "TypeSafe" }])
      expect(h.stdout.join("\n")).toContain("Credentials removed for TypeSafe")
      expect(existsSync(h.credentialsPath)).toBe(false)
    })
  })

  test("prints a message and exits 0 without a picker when nothing is stored", async () => {
    await withHarness(async (h) => {
      expect(await runAuth(h, ["logout"])).toBe(EXIT_CODES.ok)
      expect(h.stdout.join("\n")).toContain("No stored credentials to remove")
      expect(h.control.selectCalls).toBe(0)
    })
  })

  test("works without a TTY when the service is named", async () => {
    await withHarness(async (h) => {
      seedCredential(h.credentialsPath)
      h.control.tty = false
      expect(await runAuth(h, ["logout", "typesafe"])).toBe(EXIT_CODES.ok)
      expect(h.stdout.join("\n")).toContain("Credentials removed for TypeSafe")
    })
  })

  test("works without a TTY when no stored credentials exist", async () => {
    await withHarness(async (h) => {
      h.control.tty = false
      expect(await runAuth(h, ["logout"])).toBe(EXIT_CODES.ok)
      expect(h.stdout.join("\n")).toContain("No stored credentials to remove")
    })
  })

  test("refuses non-TTY stdin when the picker is needed", async () => {
    await withHarness(async (h) => {
      seedCredential(h.credentialsPath)
      h.control.tty = false
      expect(await runAuth(h, ["logout"])).toBe(EXIT_CODES.error)
      expect(h.stderr.join("\n")).toContain(INTERACTIVE_TTY_ERROR)
      expect(h.control.selectCalls).toBe(0)
      expect(existsSync(h.credentialsPath)).toBe(true)
    })
  })

  test("cancelling the picker exits non-zero and keeps stored credentials", async () => {
    await withHarness(async (h) => {
      seedCredential(h.credentialsPath)
      h.control.selection = null
      expect(await runAuth(h, ["logout"])).toBe(EXIT_CODES.error)
      expect(combinedOutput(h).toLowerCase()).toContain("cancel")
      expect(existsSync(h.credentialsPath)).toBe(true)
    })
  })
})
