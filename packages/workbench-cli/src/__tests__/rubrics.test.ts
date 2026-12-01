import { describe, expect, test } from "bun:test"
import { join } from "node:path"
import { load } from "js-yaml"

const REPO_ROOT = join(import.meta.dir, "../../../..")
const RUBRICS_DIR = join(REPO_ROOT, ".workbench/workflow/rubrics")
const SHIPPED_RUBRICS = ["ticket", "research", "plan", "code"]
const TARGETS = ["Ticket", "Research", "Plan", "code"]
const QUESTION_TYPES = ["score", "noul"]
const SCORE_LEVELS = 10

interface RubricDocument {
  name: string
  target: string
  checklist: Array<{ id: string; check: string }>
  jev?: {
    thresholds: { pass: number; revise: number }
    questions: Array<{ id: string; type: string; weight: number; criteria: unknown }>
  }
}

async function readRubric(name: string): Promise<RubricDocument> {
  return load(await Bun.file(join(RUBRICS_DIR, `${name}.yml`)).text()) as RubricDocument
}

function uniqueIds(items: Array<{ id: string }>): boolean {
  return new Set(items.map((item) => item.id)).size === items.length
}

describe.each(SHIPPED_RUBRICS)("rubric %s", (name) => {
  test("has a matching name, a known target and a non-empty checklist", async () => {
    const rubric = await readRubric(name)

    expect(rubric.name).toBe(name)
    expect(TARGETS).toContain(rubric.target)
    expect(rubric.checklist.length).toBeGreaterThan(0)
    expect(uniqueIds(rubric.checklist)).toBe(true)
  })

  test("has a well-formed jev block when present", async () => {
    const { jev } = await readRubric(name)
    if (!jev) return

    expect(0 <= jev.thresholds.revise && jev.thresholds.revise <= jev.thresholds.pass).toBe(true)
    expect(jev.thresholds.pass <= 1).toBe(true)
    expect(jev.questions.length).toBeGreaterThan(0)
    expect(uniqueIds(jev.questions)).toBe(true)
    for (const question of jev.questions) {
      expect(question.weight).toBeGreaterThan(0)
      expect(QUESTION_TYPES).toContain(question.type)
      if (question.type === "score") {
        expect(question.criteria).toBeArrayOfSize(SCORE_LEVELS)
      } else {
        expect(question.criteria).toHaveProperty("true")
        expect(question.criteria).toHaveProperty("false")
      }
    }
  })
})
