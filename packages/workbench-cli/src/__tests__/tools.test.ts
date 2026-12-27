import { describe, expect, test } from "bun:test"
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { findOnPath, requireTool } from "../utils/tools.ts"

describe("findOnPath", () => {
  test("finds an executable in a PATH directory", () => {
    const dir = mkdtempSync(join(tmpdir(), "workbench-tools-"))
    try {
      const name = process.platform === "win32" ? "faketool.exe" : "faketool"
      const file = join(dir, name)
      writeFileSync(file, "")
      if (process.platform !== "win32") chmodSync(file, 0o755)

      const found = findOnPath("faketool", { PATH: dir, PATHEXT: ".EXE;.CMD;.BAT" })
      expect(found?.toLowerCase()).toBe(file.toLowerCase())
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test("returns null when the tool is not on PATH", () => {
    const dir = mkdtempSync(join(tmpdir(), "workbench-tools-"))
    try {
      expect(findOnPath("definitely-missing-tool", { PATH: dir })).toBeNull()
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe("requireTool", () => {
  test("throws an actionable install message when git is missing", () => {
    const originalPath = process.env.PATH
    process.env.PATH = ""
    try {
      expect(() => requireTool("git")).toThrow(/git-scm\.com\/downloads/)
    } finally {
      process.env.PATH = originalPath
    }
  })

  test("throws an actionable install message when gh is missing", () => {
    const originalPath = process.env.PATH
    process.env.PATH = ""
    try {
      expect(() => requireTool("gh")).toThrow(/cli\.github\.com/)
    } finally {
      process.env.PATH = originalPath
    }
  })
})
