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

describe("shared issue-context skill wiring", () => {
  const FILES_REFERENCING_ISSUE_CONTEXT = [
    ".claude/commands/context.md",
    ".opencode/command/context.md",
    ".claude/commands/implement.md",
    ".opencode/command/implement.md",
    `${SKILLS_PATH}/implement/SKILL.md`,
  ]

  test("issue-context skill exists", () => {
    expect(existsSync(join(REPO_ROOT, SKILLS_PATH, "issue-context", "SKILL.md"))).toBe(true)
  })

  for (const file of FILES_REFERENCING_ISSUE_CONTEXT) {
    test(`${file} references issue-context`, () => {
      expect(readFileSync(join(REPO_ROOT, file), "utf8")).toContain("issue-context")
    })
  }
})

describe("shared pr-review-fix skill wiring", () => {
  const FILES_REFERENCING_PR_REVIEW_FIX = [
    ".claude/commands/pr-review.md",
    ".opencode/command/pr-review.md",
    ".claude/commands/pr-fix.md",
    ".opencode/command/pr-fix.md",
  ]

  test("pr-review-fix skill exists", () => {
    expect(existsSync(join(REPO_ROOT, SKILLS_PATH, "pr-review-fix", "SKILL.md"))).toBe(true)
  })

  for (const file of FILES_REFERENCING_PR_REVIEW_FIX) {
    test(`${file} references pr-review-fix`, () => {
      expect(readFileSync(join(REPO_ROOT, file), "utf8")).toContain("pr-review-fix")
    })
  }

  test("pr-review-fix skill includes its PR review reference", () => {
    const skill = readFileSync(join(REPO_ROOT, SKILLS_PATH, "pr-review-fix", "SKILL.md"), "utf8")
    expect(skill).toContain("references/pr-review.md")
    expect(existsSync(join(REPO_ROOT, SKILLS_PATH, "pr-review-fix", "references", "pr-review.md"))).toBe(true)
    expect(existsSync(join(REPO_ROOT, SKILLS_PATH, "pr-review-fix", "references", "windows.md"))).toBe(true)
  })

  test("github-issues skill does not own the PR review reference", () => {
    const skill = readFileSync(join(REPO_ROOT, SKILLS_PATH, "github-issues", "SKILL.md"), "utf8")
    expect(skill).not.toContain("references/pr-review.md")
    expect(existsSync(join(REPO_ROOT, SKILLS_PATH, "github-issues", "references", "pr-review.md"))).toBe(false)
  })
})
