import { describe, expect, test } from "bun:test"
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { load } from "js-yaml"
import {
  isWorkbenchConfigured,
  readLocalProjectManagement,
  readSyncPaths,
  writeSourceConfig,
} from "../utils/config.ts"

function withTempDir(run: (dir: string) => void): void {
  const dir = mkdtempSync(join(tmpdir(), "workbench-config-"))
  try {
    run(dir)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

function write(path: string, content: string): void {
  mkdirSync(join(path, ".."), { recursive: true })
  writeFileSync(path, content, "utf-8")
}

describe("isWorkbenchConfigured", () => {
  test("returns false for a missing config", () => {
    withTempDir((dir) => {
      expect(isWorkbenchConfigured(join(dir, "config.yaml"))).toBe(false)
    })
  })

  test("returns false for a source-only or empty config", () => {
    withTempDir((dir) => {
      const path = join(dir, "config.yaml")
      write(path, "source:\n  repository: x\n  branch: main\n")
      expect(isWorkbenchConfigured(path)).toBe(false)
      write(path, "{}\n")
      expect(isWorkbenchConfigured(path)).toBe(false)
    })
  })

  test("returns true for a fully configured config", () => {
    withTempDir((dir) => {
      const path = join(dir, "config.yaml")
      write(path, "source:\n  repository: x\n  branch: main\ngithub:\n  org: probe\ncodes: []\nresources: []\n")
      expect(isWorkbenchConfigured(path)).toBe(true)
    })
  })

  test("returns true for corrupt YAML", () => {
    withTempDir((dir) => {
      const path = join(dir, "config.yaml")
      write(path, "github: [unterminated")
      expect(isWorkbenchConfigured(path)).toBe(true)
    })
  })
})

describe("writeSourceConfig", () => {
  test("records the ref and preserves other keys", () => {
    withTempDir((dir) => {
      const previousCwd = process.cwd()
      const path = join(dir, ".workbench/config.yaml")
      write(path, "source:\n  repository: x\n  branch: main\ngithub:\n  org: probe\ncodes: []\nresources: []\n")
      process.chdir(dir)
      try {
        writeSourceConfig("buildhaus/workbench", "v0.4.6")
      } finally {
        process.chdir(previousCwd)
      }
      const config = load(readFileSync(path, "utf-8")) as Record<string, unknown>
      expect(config.source).toEqual({ repository: "buildhaus/workbench", branch: "v0.4.6" })
      expect(config.github).toEqual({ org: "probe" })
      expect(config.codes).toEqual([])
      expect(config.resources).toEqual([])
    })
  })
})

describe("readLocalProjectManagement", () => {
  test("defaults to github-issues when the file is missing", () => {
    withTempDir((dir) => {
      expect(readLocalProjectManagement(join(dir, "settings.yml"))).toBe("github-issues")
    })
  })

  test("reads valid backends", () => {
    withTempDir((dir) => {
      const path = join(dir, "settings.yml")
      write(path, "project_management: linear\n")
      expect(readLocalProjectManagement(path)).toBe("linear")
      write(path, "project_management: clickup\n")
      expect(readLocalProjectManagement(path)).toBe("clickup")
      write(path, "project_management: jira\n")
      expect(readLocalProjectManagement(path)).toBe("jira")
    })
  })

  test("defaults to github-issues for missing or unknown backends", () => {
    withTempDir((dir) => {
      const path = join(dir, "settings.yml")
      write(path, "project_management: unknown\n")
      expect(readLocalProjectManagement(path)).toBe("github-issues")
      write(path, "workflow: {}\n")
      expect(readLocalProjectManagement(path)).toBe("github-issues")
    })
  })

  test("throws a prefixed error for malformed settings", () => {
    withTempDir((dir) => {
      const path = join(dir, "settings.yml")
      write(path, "project_management: [unterminated\n")
      expect(() => readLocalProjectManagement(path)).toThrow(
        "Failed to read .workbench/settings.yml:"
      )
      write(path, "- not a mapping\n")
      expect(() => readLocalProjectManagement(path)).toThrow(
        "Failed to read .workbench/settings.yml:"
      )
    })
  })
})

describe("readSyncPaths", () => {
  test("returns undefined when missing or not an array of strings", () => {
    withTempDir((dir) => {
      const path = join(dir, "settings.yml")
      expect(readSyncPaths(path)).toBeUndefined()
      write(path, "sync:\n  paths: nope\n")
      expect(readSyncPaths(path)).toBeUndefined()
      write(path, "workflow: {}\n")
      expect(readSyncPaths(path)).toBeUndefined()
    })
  })

  test("returns the configured path list", () => {
    withTempDir((dir) => {
      const path = join(dir, "settings.yml")
      write(path, "sync:\n  paths:\n    - README.md\n    - .opencode\n")
      expect(readSyncPaths(path)).toEqual(["README.md", ".opencode"])
    })
  })

  test("throws for malformed YAML or a non-mapping document", () => {
    withTempDir((dir) => {
      const path = join(dir, "settings.yml")
      write(path, "sync: [unterminated\n")
      expect(() => readSyncPaths(path)).toThrow()
      write(path, "- item\n")
      expect(() => readSyncPaths(path)).toThrow(
        "Invalid .workbench/settings.yml: expected a YAML mapping"
      )
    })
  })
})
