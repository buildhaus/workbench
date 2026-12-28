import { describe, expect, test } from "bun:test"
import { existsSync, readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"

// OpenCode loads skills straight from the canonical folder through its config.
// Symlinks under .opencode/skill break on Windows (core.symlinks=false), and
// copies drift from the canonical files and block `workbench sync`.

const REPO_ROOT = join(import.meta.dir, "../../../..")
const SKILLS_PATH = ".workbench/workflow/skills"

describe("OpenCode skill delivery", () => {
  test("opencode.json loads skills from the canonical folder", () => {
    const config = JSON.parse(readFileSync(join(REPO_ROOT, ".opencode/opencode.json"), "utf8"))
    expect(config.skills).toContain(SKILLS_PATH)
  })

  test("opencode.json ships with an empty MCP server map", () => {
    const config = JSON.parse(readFileSync(join(REPO_ROOT, ".opencode/opencode.json"), "utf8"))
    expect(config.mcp.servers).toEqual({})
  })

  test("every canonical skill folder has a SKILL.md", () => {
    const skills = readdirSync(join(REPO_ROOT, SKILLS_PATH), { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
    expect(skills.length).toBeGreaterThan(0)
    for (const skill of skills) {
      expect(existsSync(join(REPO_ROOT, SKILLS_PATH, skill, "SKILL.md"))).toBe(true)
    }
  })

  test("no second copy exists under .opencode/skill", () => {
    expect(existsSync(join(REPO_ROOT, ".opencode/skill"))).toBe(false)
  })
})
