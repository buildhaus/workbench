import { describe, expect, test } from "bun:test"
import { join } from "node:path"
import { loadRubric } from "../utils/rubric.ts"

const REPO_ROOT = join(import.meta.dir, "../../../..")
const RUBRICS_DIR = join(REPO_ROOT, ".workbench/workflow/rubrics")
const SHIPPED_RUBRICS = ["ticket", "research", "plan", "code", "docs"]
const TARGETS = ["Ticket", "Research", "Plan", "code", "docs"]
const SCORE_LEVELS = 10

function uniqueIds(items: Array<{ id: string }>): boolean {
  return new Set(items.map((item) => item.id)).size === items.length
}

describe.each(SHIPPED_RUBRICS)("rubric %s", (name) => {
  test("loads with a valid jev block", () => {
    expect(() => loadRubric(name, RUBRICS_DIR)).not.toThrow()
  })

  test("has a known target and a non-empty checklist with unique ids", () => {
    const rubric = loadRubric(name, RUBRICS_DIR)

    expect(TARGETS).toContain(rubric.target)
    expect(rubric.checklist.length).toBeGreaterThan(0)
    expect(uniqueIds(rubric.checklist)).toBe(true)
  })

  test("uses the full 10-level scale for score questions", () => {
    const questions = loadRubric(name, RUBRICS_DIR).jev?.questions ?? []

    for (const question of questions.filter((item) => item.type === "score")) {
      expect(question.criteria).toBeArrayOfSize(SCORE_LEVELS)
    }
  })
})
