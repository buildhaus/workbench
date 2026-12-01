import { readFileSync } from "node:fs"
import { join } from "node:path"
import { load } from "js-yaml"

export const RUBRICS_DIR = ".workbench/workflow/rubrics"
export const RUBRIC_NAME_PATTERN = /^[a-z][a-z0-9-]*$/
export const QUESTION_TYPES = ["score", "noul"] as const
/** Jev accepts 1-10 score levels; at least 2 are needed to normalise a score. */
const MIN_SCORE_LEVELS = 2
const MAX_SCORE_LEVELS = 10

export type JevQuestionType = (typeof QUESTION_TYPES)[number]

export interface NoulCriteria {
  true: string
  false: string
}

export interface JevQuestion {
  id: string
  type: JevQuestionType
  weight: number
  instructions: string
  criteria: string[] | NoulCriteria
}

export interface JevConfig {
  thresholds: { pass: number; revise: number }
  questions: JevQuestion[]
}

export interface Rubric {
  name: string
  target: string
  description?: string
  checklist: Array<{ id: string; check: string }>
  jev?: JevConfig
}

export class JudgeError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "JudgeError"
  }
}

export function loadRubric(name: string, rubricsDir: string = RUBRICS_DIR): Rubric {
  if (!RUBRIC_NAME_PATTERN.test(name)) {
    throw new JudgeError(`Invalid rubric name "${name}". Use lowercase letters, digits and hyphens.`)
  }

  const path = join(rubricsDir, `${name}.yml`)
  let rubric: Rubric
  try {
    rubric = load(readFileSync(path, "utf-8")) as Rubric
  } catch (error) {
    throw new JudgeError(`Cannot read rubric "${name}" from ${path}: ${(error as Error).message}`)
  }

  const problems = rubricProblems(name, rubric)
  if (problems.length > 0) {
    throw new JudgeError(`Invalid rubric "${name}":\n- ${problems.join("\n- ")}`)
  }
  return rubric
}

function rubricProblems(name: string, rubric: Rubric): string[] {
  if (typeof rubric !== "object" || rubric === null) {
    return ["expected a YAML mapping"]
  }
  const problems: string[] = []
  if (rubric.name !== name) {
    problems.push(`name "${rubric.name}" does not match the file name`)
  }
  if (rubric.jev !== undefined) {
    problems.push(...jevProblems(rubric.jev))
  }
  return problems
}

function jevProblems(jev: JevConfig): string[] {
  if (!isObject(jev)) {
    return ["jev must be a mapping"]
  }
  const problems: string[] = []
  const { pass, revise } = jev.thresholds ?? {}
  if (!(typeof pass === "number" && typeof revise === "number" && 0 <= revise && revise <= pass && pass <= 1)) {
    problems.push("jev.thresholds must satisfy 0 <= revise <= pass <= 1")
  }

  const questions = Array.isArray(jev.questions) ? jev.questions : []
  if (questions.length === 0) {
    problems.push("jev.questions must not be empty")
  }
  const mappings = questions.filter(isObject) as JevQuestion[]
  if (mappings.length !== questions.length) {
    problems.push("every jev question must be a mapping")
  }
  const ids = mappings.map((question) => question.id)
  if (new Set(ids).size !== ids.length) {
    problems.push("jev.questions ids must be unique")
  }
  for (const question of mappings) {
    problems.push(...questionProblems(question))
  }
  return problems
}

function questionProblems(question: JevQuestion): string[] {
  const label = `jev question "${question.id}"`
  const problems: string[] = []
  if (typeof question.id !== "string" || question.id === "") {
    problems.push(`${label}: id must be a non-empty string`)
  }
  if (typeof question.instructions !== "string" || question.instructions.trim() === "") {
    problems.push(`${label}: instructions must be a non-empty string`)
  }
  if (!(typeof question.weight === "number" && question.weight > 0)) {
    problems.push(`${label}: weight must be > 0`)
  }
  if (question.type === "score") {
    const levels = Array.isArray(question.criteria) ? question.criteria.length : 0
    if (levels < MIN_SCORE_LEVELS || levels > MAX_SCORE_LEVELS) {
      problems.push(`${label}: score criteria must list ${MIN_SCORE_LEVELS}-${MAX_SCORE_LEVELS} levels`)
    }
  } else if (question.type === "noul") {
    const criteria = question.criteria as Partial<NoulCriteria> | undefined
    if (!isObject(criteria) || criteria.true === undefined || criteria.false === undefined) {
      problems.push(`${label}: noul criteria must define true and false`)
    }
  } else {
    problems.push(`${label}: type must be one of ${QUESTION_TYPES.join(", ")}`)
  }
  return problems
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}
