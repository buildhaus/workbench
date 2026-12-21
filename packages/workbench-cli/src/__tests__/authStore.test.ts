import { describe, expect, test } from "bun:test"
import {
  chmodSync,
  existsSync,
  mkdtempSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { basename, dirname, join } from "node:path"
import {
  CREDENTIALS_VERSION,
  CredentialStoreError,
  credentialsPath,
  getCredential,
  readCredentials,
  removeCredential,
  saveCredential,
} from "../auth/store.ts"

const PLATFORM = process.platform
const UNIX = PLATFORM !== "win32"
const SERVICE = "typesafe"
const API_KEY = "secret-key"

function withTempHome(run: (home: string) => void): void {
  const home = mkdtempSync(join(tmpdir(), "workbench-auth-store-"))
  try {
    run(home)
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
}

function storePath(home: string): string {
  return credentialsPath(home)
}

function writeRawCredentials(path: string, content: string): void {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, content, { mode: 0o600 })
  if (UNIX) {
    chmodSync(path, 0o600)
  }
}

describe("credentialsPath", () => {
  test("resolves under ~/.config/workbench/credentials.json", () => {
    expect(credentialsPath("/home/tester")).toBe(join("/home/tester", ".config", "workbench", "credentials.json"))
  })
})

describe("readCredentials", () => {
  test("treats a missing file as an empty store", () => {
    withTempHome((home) => {
      const path = storePath(home)
      expect(readCredentials(path, PLATFORM)).toEqual({ version: CREDENTIALS_VERSION, services: {} })
      expect(getCredential(path, SERVICE, PLATFORM)).toBeUndefined()
    })
  })

  test("rejects malformed JSON without echoing file contents", () => {
    withTempHome((home) => {
      const path = storePath(home)
      writeRawCredentials(path, `{"version":1,"services":{"typesafe":{"apiKey":"super-secret"`)

      expect(() => readCredentials(path, PLATFORM)).toThrow(CredentialStoreError)
      let message = ""
      try {
        readCredentials(path, PLATFORM)
      } catch (error) {
        message = (error as Error).message
      }
      expect(message).not.toContain("super-secret")
    })
  })

  const invalidDocuments: Record<string, string> = {
    "wrong version": JSON.stringify({ version: 2, services: {} }),
    "non-object services": JSON.stringify({ version: 1, services: [] }),
    "missing apiKey": JSON.stringify({ version: 1, services: { typesafe: {} } }),
    "empty apiKey": JSON.stringify({ version: 1, services: { typesafe: { apiKey: "" } } }),
    "whitespace-only apiKey": JSON.stringify({ version: 1, services: { typesafe: { apiKey: "   " } } }),
    "untrimmed apiKey": JSON.stringify({ version: 1, services: { typesafe: { apiKey: " key " } } }),
    "extra service field": JSON.stringify({ version: 1, services: { typesafe: { apiKey: "key", extra: true } } }),
    "extra top-level field": JSON.stringify({ version: 1, services: {}, extra: true }),
    "non-object service entry": JSON.stringify({ version: 1, services: { typesafe: "key" } }),
    "whitespace-only service key": JSON.stringify({ version: 1, services: { " ": { apiKey: "key" } } }),
    "non-object root": JSON.stringify([]),
  }

  for (const [label, content] of Object.entries(invalidDocuments)) {
    test(`rejects ${label}`, () => {
      withTempHome((home) => {
        const path = storePath(home)
        writeRawCredentials(path, content)

        expect(() => readCredentials(path, PLATFORM)).toThrow(CredentialStoreError)
      })
    })
  }

  test("rejects loose Unix permissions with chmod 600 remediation", () => {
    if (!UNIX) return
    withTempHome((home) => {
      const path = storePath(home)
      saveCredential(path, SERVICE, { apiKey: API_KEY }, PLATFORM)
      chmodSync(path, 0o644)

      expect(() => readCredentials(path, PLATFORM)).toThrow(CredentialStoreError)
      let message = ""
      try {
        readCredentials(path, PLATFORM)
      } catch (error) {
        message = (error as Error).message
      }
      expect(message).toContain("chmod 600")
      expect(message).toContain(path)
    })
  })

  test("ignores Unix permissions when the platform is win32", () => {
    if (!UNIX) return
    withTempHome((home) => {
      const path = storePath(home)
      saveCredential(path, SERVICE, { apiKey: API_KEY }, PLATFORM)
      chmodSync(path, 0o644)

      expect(readCredentials(path, "win32")).toEqual({
        version: CREDENTIALS_VERSION,
        services: { typesafe: { apiKey: API_KEY } },
      })
    })
  })
})

describe("saveCredential", () => {
  test("creates the directory and file with the expected schema and modes", () => {
    withTempHome((home) => {
      const path = storePath(home)

      expect(saveCredential(path, SERVICE, { apiKey: API_KEY }, PLATFORM)).toEqual({ created: true })
      expect(JSON.parse(readFileSync(path, "utf-8"))).toEqual({
        version: CREDENTIALS_VERSION,
        services: { typesafe: { apiKey: API_KEY } },
      })
      if (UNIX) {
        expect(statSync(path).mode & 0o777).toBe(0o600)
        expect(statSync(dirname(path)).mode & 0o777).toBe(0o700)
      }
      expect(getCredential(path, SERVICE, PLATFORM)).toEqual({ apiKey: API_KEY })
    })
  })

  test("updates an existing service and preserves other services", () => {
    withTempHome((home) => {
      const path = storePath(home)
      saveCredential(path, "other", { apiKey: "other-key" }, PLATFORM)

      expect(saveCredential(path, SERVICE, { apiKey: API_KEY }, PLATFORM)).toEqual({ created: true })
      expect(saveCredential(path, SERVICE, { apiKey: "updated-key" }, PLATFORM)).toEqual({ created: false })
      expect(readCredentials(path, PLATFORM)).toEqual({
        version: CREDENTIALS_VERSION,
        services: {
          other: { apiKey: "other-key" },
          typesafe: { apiKey: "updated-key" },
        },
      })
    })
  })

  test("leaves no temp files after writing", () => {
    withTempHome((home) => {
      const path = storePath(home)
      saveCredential(path, SERVICE, { apiKey: API_KEY }, PLATFORM)
      saveCredential(path, SERVICE, { apiKey: "new-key" }, PLATFORM)

      expect(readdirSync(dirname(path))).toEqual([basename(path)])
    })
  })

  test("fails without overwriting an existing malformed file", () => {
    withTempHome((home) => {
      const path = storePath(home)
      const malformed = `{"version":1,"services":{"typesafe":{"apiKey":"super-secret"`
      writeRawCredentials(path, malformed)

      expect(() => saveCredential(path, SERVICE, { apiKey: "new-key" }, PLATFORM)).toThrow(CredentialStoreError)
      expect(readFileSync(path, "utf-8")).toBe(malformed)
      expect(readdirSync(dirname(path))).toEqual([basename(path)])
    })
  })

  test("rejects empty or untrimmed keys", () => {
    withTempHome((home) => {
      const path = storePath(home)
      expect(() => saveCredential(path, SERVICE, { apiKey: "" }, PLATFORM)).toThrow(CredentialStoreError)
      expect(() => saveCredential(path, SERVICE, { apiKey: "   " }, PLATFORM)).toThrow(CredentialStoreError)
      expect(existsSync(path)).toBe(false)
    })
  })
})

describe("removeCredential", () => {
  test("returns false when the service is not stored", () => {
    withTempHome((home) => {
      const path = storePath(home)
      expect(removeCredential(path, SERVICE, PLATFORM)).toBe(false)

      saveCredential(path, SERVICE, { apiKey: API_KEY }, PLATFORM)
      expect(removeCredential(path, "other", PLATFORM)).toBe(false)
    })
  })

  test("deletes the file when the last service is removed and keeps the directory", () => {
    withTempHome((home) => {
      const path = storePath(home)
      saveCredential(path, SERVICE, { apiKey: API_KEY }, PLATFORM)

      expect(removeCredential(path, SERVICE, PLATFORM)).toBe(true)
      expect(existsSync(path)).toBe(false)
      expect(existsSync(dirname(path))).toBe(true)
    })
  })

  test("keeps remaining services when one is removed", () => {
    withTempHome((home) => {
      const path = storePath(home)
      saveCredential(path, SERVICE, { apiKey: API_KEY }, PLATFORM)
      saveCredential(path, "other", { apiKey: "other-key" }, PLATFORM)

      expect(removeCredential(path, SERVICE, PLATFORM)).toBe(true)
      expect(readCredentials(path, PLATFORM)).toEqual({
        version: CREDENTIALS_VERSION,
        services: { other: { apiKey: "other-key" } },
      })
    })
  })
})
