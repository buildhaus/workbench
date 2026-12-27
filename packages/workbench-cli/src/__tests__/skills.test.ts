import { describe, expect, test } from "bun:test"
import { existsSync, lstatSync, readdirSync, readFileSync } from "node:fs"
import { join, relative } from "node:path"

// Skills are edited in .workbench/workflow/skills and delivered to OpenCode as
// real directory copies under .opencode/skill (no git symlinks, so Windows
// checkouts with core.symlinks=false can load them). This test guards layout
// and catches drift between the canonical and delivered copies.

const REPO_ROOT = join(import.meta.dir, "../../../..")
const CANONICAL_SKILLS = join(REPO_ROOT, ".workbench/workflow/skills")
const OPENCODE_SKILLS = join(REPO_ROOT, ".opencode/skill")

const EXPECTED_SKILLS = [
  "clean-code",
  "clickup",
  "github-issues",
  "implement",
  "linear",
  "opentui",
  "tui-design",
  "workbench-context",
]

function sortedExpectedSkills(): string[] {
  return [...EXPECTED_SKILLS].sort()
}

function skillDirectories(root: string): string[] {
  return readdirSync(root)
    .filter((name) => lstatSync(join(root, name)).isDirectory())
    .sort()
}

function listFiles(dir: string): string[] {
  const files: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const entryPath = join(dir, entry.name)
    if (entry.isDirectory()) {
      files.push(...listFiles(entryPath).map((file) => join(entry.name, file)))
    } else {
      files.push(entry.name)
    }
  }
  return files.sort()
}

function findSymlinks(dir: string): string[] {
  const links: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const entryPath = join(dir, entry.name)
    if (entry.isSymbolicLink()) {
      links.push(relative(REPO_ROOT, entryPath))
    } else if (entry.isDirectory()) {
      links.push(...findSymlinks(entryPath))
    }
  }
  return links
}

function readText(path: string): string {
  return readFileSync(path, "utf8").replace(/\r\n/g, "\n")
}

describe("OpenCode skill delivery", () => {
  test("every expected skill is a real directory with SKILL.md", () => {
    for (const skill of EXPECTED_SKILLS) {
      const delivered = lstatSync(join(OPENCODE_SKILLS, skill))
      expect(delivered.isDirectory()).toBe(true)
      expect(delivered.isSymbolicLink()).toBe(false)
      expect(existsSync(join(OPENCODE_SKILLS, skill, "SKILL.md"))).toBe(true)
    }
  })

  test("canonical and delivered skill sets match", () => {
    expect(skillDirectories(CANONICAL_SKILLS)).toEqual(sortedExpectedSkills())
    expect(skillDirectories(OPENCODE_SKILLS)).toEqual(sortedExpectedSkills())
  })

  test("delivered skill files match canonical content", () => {
    for (const skill of EXPECTED_SKILLS) {
      const canonicalDir = join(CANONICAL_SKILLS, skill)
      const deliveredDir = join(OPENCODE_SKILLS, skill)
      const canonicalFiles = listFiles(canonicalDir)
      expect(listFiles(deliveredDir)).toEqual(canonicalFiles)
      for (const file of canonicalFiles) {
        expect(readText(join(deliveredDir, file))).toBe(readText(join(canonicalDir, file)))
      }
    }
  })

  test("no symlinks exist under .opencode/skill", () => {
    expect(findSymlinks(OPENCODE_SKILLS)).toEqual([])
  })
})
