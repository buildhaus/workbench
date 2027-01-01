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

describe("pull request skill wiring", () => {
  const COMMAND_FILES = [
    {
      file: ".claude/commands/pr-review.md",
      skill: "pr-review",
      other: "pr-fix",
    },
    {
      file: ".opencode/command/pr-review.md",
      skill: "pr-review",
      other: "pr-fix",
    },
    {
      file: ".claude/commands/pr-fix.md",
      skill: "pr-fix",
      other: "pr-review",
    },
    {
      file: ".opencode/command/pr-fix.md",
      skill: "pr-fix",
      other: "pr-review",
    },
  ]

  for (const name of ["pr-review", "pr-fix", "github-pull-requests"]) {
    test(`${name} skill exists`, () => {
      expect(existsSync(join(REPO_ROOT, SKILLS_PATH, name, "SKILL.md"))).toBe(true)
    })
  }

  test("pr-review-fix skill is split into separate skills", () => {
    expect(existsSync(join(REPO_ROOT, SKILLS_PATH, "pr-review-fix"))).toBe(false)
  })

  for (const { file, skill, other } of COMMAND_FILES) {
    test(`${file} loads ${skill} and github-pull-requests only`, () => {
      const content = readFileSync(join(REPO_ROOT, file), "utf8")
      expect(content).toContain(skill)
      expect(content).toContain("github-pull-requests")
      expect(content).not.toContain("pr-review-fix")
      expect(content).not.toContain(other)
    })
  }

  test("github-pull-requests skill includes its references", () => {
    const skill = readFileSync(join(REPO_ROOT, SKILLS_PATH, "github-pull-requests", "SKILL.md"), "utf8")
    expect(skill).toContain("references/operations.md")
    expect(existsSync(join(REPO_ROOT, SKILLS_PATH, "github-pull-requests", "references", "operations.md"))).toBe(true)
    expect(existsSync(join(REPO_ROOT, SKILLS_PATH, "github-pull-requests", "references", "windows.md"))).toBe(true)
  })

  test("command skills do not describe each other", () => {
    const review = readFileSync(join(REPO_ROOT, SKILLS_PATH, "pr-review", "SKILL.md"), "utf8")
    const fix = readFileSync(join(REPO_ROOT, SKILLS_PATH, "pr-fix", "SKILL.md"), "utf8")
    const pullRequests = readFileSync(join(REPO_ROOT, SKILLS_PATH, "github-pull-requests", "SKILL.md"), "utf8")
    expect(review).not.toContain("pr-fix")
    expect(fix).not.toContain("pr-review")
    expect(pullRequests).not.toContain("pr-review")
    expect(pullRequests).not.toContain("pr-fix")
  })

  test("github-issues skill does not own the pull request references", () => {
    const skill = readFileSync(join(REPO_ROOT, SKILLS_PATH, "github-issues", "SKILL.md"), "utf8")
    expect(skill).not.toContain("references/pr-review.md")
    expect(existsSync(join(REPO_ROOT, SKILLS_PATH, "github-issues", "references", "pr-review.md"))).toBe(false)
    expect(existsSync(join(REPO_ROOT, SKILLS_PATH, "github-issues", "references", "operations.md"))).toBe(false)
  })
})
