import { readFileSync } from "node:fs"
import { parseArgs } from "node:util"
import { CliArgsError, isParseArgsError } from "../args.ts"
import { TYPESAFE_SERVICE } from "../auth/registry.ts"
import { credentialsPath, getCredential } from "../auth/store.ts"
import {
  JudgeError,
  loadRubric,
  RUBRICS_DIR,
  type JevConfig,
  type JevQuestion,
  type JevQuestionType,
  type Rubric,
} from "../utils/rubric.ts"

/** TypeSafe Jev "System One" API: https://docs.typesafe.ai/api/system-one.md */
export const JEV_ENDPOINT = "https://api.typesafe.ai/v1/systemone"
export const JEV_MODEL = "jev-latest"
export const API_KEY_ENV = TYPESAFE_SERVICE.envVar
export const EXIT_CODES = { pass: 0, revise: 10, escalate: 20, error: 1 } as const

const HTTP_BAD_REQUEST = 400
const TOKEN_LIMIT_PATTERN = /token/i
const TOKEN_LIMIT_HINT = "state too large; for code, judge the review report"
const JUDGE_ARGUMENT_HINT = "Run `workbench judge --help` for usage."

export type Verdict = "pass" | "revise" | "escalate"

export interface JudgeOptions {
  rubric: string
  states: string[]
  json: boolean
  help: boolean
}

export interface StateFile {
  path: string
  content: string
}

export interface JevRequest {
  model: string
  state: Array<{ file: string; content: string }>
  questions: Record<string, { type: JevQuestionType; instructions: string; criteria: JevQuestion["criteria"] }>
}

/** Answer shapes returned by Jev: `score` carries `score` and `confidence`; `noul` carries probability `noul`. */
export type JevAnswer =
  | { type: "score"; score: number; confidence: number }
  | { type: "noul"; noul: number }

export interface ScoredAnswer {
  type: JevQuestionType
  value: number
  normalised: number
  weight: number
  confidence: number
}

export interface JudgeResult {
  verdict: Verdict
  score: number
  confidence: number
  answers: Record<string, ScoredAnswer>
}

export interface JudgeDeps {
  fetch: (url: string, init: RequestInit) => Promise<Response>
  env: Record<string, string | undefined>
  readFile: (path: string) => string
  rubricsDir: string
  resolveStoredCredential: (serviceName: string) => string | undefined
  log: (message: string) => void
  error: (message: string) => void
}

const DEFAULT_DEPS: JudgeDeps = {
  fetch: (url, init) => globalThis.fetch(url, init),
  env: process.env,
  readFile: (path) => readFileSync(path, "utf-8"),
  rubricsDir: RUBRICS_DIR,
  resolveStoredCredential: (serviceName) => getCredential(credentialsPath(), serviceName)?.apiKey,
  log: (message) => console.log(message),
  error: (message) => console.error(message),
}

export function parseJudgeArgs(argv: string[]): JudgeOptions {
  let values
  try {
    values = parseArgs({
      options: {
        rubric: { type: "string" },
        state: { type: "string", multiple: true, default: [] },
        json: { type: "boolean", default: false },
        help: { type: "boolean", default: false, short: "h" },
      },
      args: argv,
      strict: true,
      allowPositionals: false,
    }).values
  } catch (error) {
    if (isParseArgsError(error)) {
      throw new CliArgsError(error.message)
    }
    throw error
  }

  const options: JudgeOptions = {
    rubric: values.rubric ?? "",
    states: values.state as string[],
    json: values.json as boolean,
    help: values.help as boolean,
  }
  if (options.help) {
    return options
  }
  if (!options.rubric) {
    throw new CliArgsError("--rubric <name> is required")
  }
  if (options.states.length === 0) {
    throw new CliArgsError("at least one --state <file> is required")
  }
  return options
}

export function buildJevRequest(jev: JevConfig, states: StateFile[]): JevRequest {
  const questions: JevRequest["questions"] = {}
  for (const question of jev.questions) {
    questions[question.id] = {
      type: question.type,
      instructions: question.instructions,
      criteria: question.criteria,
    }
  }
  return {
    model: JEV_MODEL,
    state: states.map(({ path, content }) => ({ file: path, content })),
    questions,
  }
}

/**
 * Combines Jev answers into one verdict.
 *
 * Each answer is normalised to 0..1: a `score` answer is divided by its highest
 * level (Jev scores levels from 0, so 10 levels give 0..9), and a `noul` answer
 * is its probability `p`. Confidence is the reported `confidence` for `score`
 * and `|2p - 1|` for `noul`. The combined score and confidence are weighted
 * means. The verdict is `pass` when score >= thresholds.pass, `revise` when
 * score >= thresholds.revise, and `escalate` otherwise.
 */
export function scoreAnswers(jev: JevConfig, answers: Record<string, JevAnswer>): JudgeResult {
  const scored: Record<string, ScoredAnswer> = {}
  let totalWeight = 0
  let weightedScore = 0
  let weightedConfidence = 0

  for (const question of jev.questions) {
    const answer = scoreAnswer(question, answers[question.id])
    scored[question.id] = answer
    totalWeight += answer.weight
    weightedScore += answer.weight * answer.normalised
    weightedConfidence += answer.weight * answer.confidence
  }

  const score = weightedScore / totalWeight
  return {
    verdict: verdictFor(score, jev.thresholds),
    score,
    confidence: weightedConfidence / totalWeight,
    answers: scored,
  }
}

function scoreAnswer(question: JevQuestion, answer: JevAnswer | undefined): ScoredAnswer {
  if (!answer || answer.type !== question.type) {
    throw new JudgeError(`Jev returned no ${question.type} answer for question "${question.id}"`)
  }
  if (answer.type === "score") {
    requireFinite(answer.score, question.id, "score")
    requireFinite(answer.confidence, question.id, "confidence")
    const highestLevel = (question.criteria as string[]).length - 1
    return {
      type: "score",
      value: answer.score,
      normalised: clampUnit(answer.score / highestLevel),
      weight: question.weight,
      confidence: answer.confidence,
    }
  }
  requireFinite(answer.noul, question.id, "noul")
  return {
    type: "noul",
    value: answer.noul,
    normalised: clampUnit(answer.noul),
    weight: question.weight,
    confidence: Math.abs(2 * answer.noul - 1),
  }
}

function requireFinite(value: unknown, questionId: string, field: string): void {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new JudgeError(`Jev returned a non-numeric ${field} for question "${questionId}"`)
  }
}

function clampUnit(value: number): number {
  return Math.min(1, Math.max(0, value))
}

function verdictFor(score: number, thresholds: JevConfig["thresholds"]): Verdict {
  if (score >= thresholds.pass) return "pass"
  if (score >= thresholds.revise) return "revise"
  return "escalate"
}

export async function runJudge(options: JudgeOptions, deps: JudgeDeps = DEFAULT_DEPS): Promise<JudgeResult> {
  const apiKey = resolveApiKey(deps)

  const rubric = loadRubric(options.rubric, deps.rubricsDir)
  const jev = requireJev(rubric)
  const states = options.states.map((path) => readState(path, deps))
  const answers = await postToJev(buildJevRequest(jev, states), apiKey, deps)
  return scoreAnswers(jev, answers)
}

function resolveApiKey(deps: JudgeDeps): string {
  const envKey = deps.env[API_KEY_ENV]?.trim()
  if (envKey) {
    return envKey
  }
  const storedKey = deps.resolveStoredCredential(TYPESAFE_SERVICE.name)?.trim()
  if (storedKey) {
    return storedKey
  }
  throw new JudgeError(
    `${API_KEY_ENV} is not set and no stored credential was found. Export ${API_KEY_ENV} or run \`workbench auth login ${TYPESAFE_SERVICE.name}\`; the key is never read from settings.yml.`
  )
}

function requireJev(rubric: Rubric): JevConfig {
  if (!rubric.jev) {
    throw new JudgeError(`Rubric "${rubric.name}" has no jev block`)
  }
  return rubric.jev
}

function readState(path: string, deps: JudgeDeps): StateFile {
  try {
    return { path, content: deps.readFile(path) }
  } catch (error) {
    throw new JudgeError(`Cannot read state file ${path}: ${(error as Error).message}`)
  }
}

async function postToJev(request: JevRequest, apiKey: string, deps: JudgeDeps): Promise<Record<string, JevAnswer>> {
  let response: Response
  try {
    response = await deps.fetch(JEV_ENDPOINT, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify(request),
    })
  } catch (error) {
    throw new JudgeError(`Jev API request failed: ${(error as Error).message}`)
  }

  if (!response.ok) {
    throw new JudgeError(await httpErrorMessage(response))
  }
  const body = (await response.json()) as { answers?: Record<string, JevAnswer> }
  if (!body.answers) {
    throw new JudgeError("Jev API response has no answers")
  }
  return body.answers
}

/** Jev errors carry `{ detail }`, a string or a list of validation items. */
async function httpErrorMessage(response: Response): Promise<string> {
  const text = await response.text()
  let detail = text
  try {
    const parsed = JSON.parse(text) as { detail?: unknown }
    if (parsed.detail !== undefined) {
      detail = typeof parsed.detail === "string" ? parsed.detail : JSON.stringify(parsed.detail)
    }
  } catch {
    // Not JSON: keep the raw body.
  }
  const message = `Jev API request failed (HTTP ${response.status}): ${detail}`
  if (response.status === HTTP_BAD_REQUEST && TOKEN_LIMIT_PATTERN.test(detail)) {
    return `${message}\nHint: ${TOKEN_LIMIT_HINT}`
  }
  return message
}

function formatResult(result: JudgeResult): string {
  const lines = [
    `verdict: ${result.verdict}`,
    `score: ${result.score.toFixed(3)}`,
    `confidence: ${result.confidence.toFixed(3)}`,
  ]
  for (const [id, answer] of Object.entries(result.answers)) {
    lines.push(
      `${id} (${answer.type}, weight ${answer.weight}): ${answer.value} -> ${answer.normalised.toFixed(3)}`
    )
  }
  return lines.join("\n")
}

export function printJudgeHelp(log: (message: string) => void = DEFAULT_DEPS.log): void {
  log(`workbench judge - Score state files against a rubric with TypeSafe Jev

USAGE:
  workbench judge --rubric <name> --state <file> [--state <file>...] [--json]

OPTIONS:
  --rubric <name>   Rubric in ${RUBRICS_DIR}/<name>.yml (must define a jev block).
                    The path is relative to the current directory, so run from the repo root.
  --state <file>    File sent to Jev as state (can be repeated)
  --json            Print the result as JSON
  --help            Display this help message

ENVIRONMENT:
  ${API_KEY_ENV}  Jev API key (overrides stored credentials; never read from settings.yml)

AUTHENTICATION:
  When ${API_KEY_ENV} is empty or unset, workbench judge uses the stored TypeSafe credential.
  Run \`workbench auth login typesafe\` to store a key, or \`workbench auth logout typesafe\` to remove it.

EXIT CODES:
  ${EXIT_CODES.pass} pass, ${EXIT_CODES.revise} revise, ${EXIT_CODES.escalate} escalate, ${EXIT_CODES.error} error
`)
}

export async function runJudgeCommand(argv: string[], overrides: Partial<JudgeDeps> = {}): Promise<number> {
  const deps: JudgeDeps = { ...DEFAULT_DEPS, ...overrides }
  try {
    const options = parseJudgeArgs(argv)
    if (options.help) {
      printJudgeHelp(deps.log)
      return EXIT_CODES.pass
    }
    const result = await runJudge(options, deps)
    deps.log(options.json ? JSON.stringify(result) : formatResult(result))
    return EXIT_CODES[result.verdict]
  } catch (error) {
    const hint = error instanceof CliArgsError ? `\n${JUDGE_ARGUMENT_HINT}` : ""
    deps.error(`error: ${(error as Error).message}${hint}`)
    return EXIT_CODES.error
  }
}
