import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { captureExecute } from "crustjs/testing"
import { buildApp } from "../app.ts"
import {
  API_KEY_ENV,
  buildJevRequest,
  EXIT_CODES,
  JEV_ENDPOINT,
  JEV_MODEL,
  scoreAnswers,
  type JevAnswer,
  type JudgeDeps,
} from "../commands/judge.ts"
import { JudgeError, loadRubric, type JevConfig } from "../utils/rubric.ts"

const API_KEY = "test-key"
const LEVELS = ["l0", "l1", "l2", "l3", "l4", "l5", "l6", "l7", "l8", "l9"]

const TEST_RUBRIC = `name: sample
target: Plan
checklist:
  - id: a
    check: A check.
jev:
  thresholds:
    pass: 0.75
    revise: 0.45
  questions:
    - id: quality
      type: score
      weight: 3
      instructions: How good is it?
      criteria: [${LEVELS.join(", ")}]
    - id: complete
      type: noul
      weight: 1
      instructions: Is it complete?
      criteria:
        "true": complete
        "false": incomplete
`

const NO_JEV_RUBRIC = `name: plain
target: Plan
checklist:
  - id: a
    check: A check.
`

let workDir: string
let rubricsDir: string
let statePath: string

beforeAll(() => {
  workDir = mkdtempSync(join(tmpdir(), "workbench-judge-"))
  rubricsDir = workDir
  statePath = join(workDir, "state.md")
  writeFileSync(join(workDir, "sample.yml"), TEST_RUBRIC)
  writeFileSync(join(workDir, "plain.yml"), NO_JEV_RUBRIC)
  writeFileSync(statePath, "# State\nreport body\n")
})

afterAll(() => {
  rmSync(workDir, { recursive: true, force: true })
})

function sampleJev(): JevConfig {
  return loadRubric("sample", rubricsDir).jev as JevConfig
}

interface Harness {
  deps: Partial<JudgeDeps>
  calls: Array<{ url: string; init: RequestInit }>
  stdout: string[]
  stderr: string[]
}

function harness(
  response: () => Response,
  env: Record<string, string | undefined> = { [API_KEY_ENV]: API_KEY },
  resolveStoredCredential: (serviceName: string) => string | undefined = () => undefined
): Harness {
  const calls: Harness["calls"] = []
  const stdout: string[] = []
  const stderr: string[] = []
  return {
    calls,
    stdout,
    stderr,
    deps: {
      env,
      rubricsDir,
      resolveStoredCredential,
      fetch: async (url, init) => {
        calls.push({ url, init })
        return response()
      },
    },
  }
}

function answersResponse(score: number, noul: number): () => Response {
  const answers: Record<string, JevAnswer> = {
    quality: { type: "score", score, confidence: 0.8 },
    complete: { type: "noul", noul },
  }
  return () => Response.json({ model: JEV_MODEL, answers, usage: { input_tokens: 1, output_tokens: 1 } })
}

function sampleArgs(...extra: string[]): string[] {
  return ["--rubric", "sample", "--state", statePath, ...extra]
}

async function runJudge(run: Harness, argv: string[]): Promise<number> {
  const result = await captureExecute(buildApp({ judge: run.deps }), ["judge", ...argv])
  if (result.stdout) run.stdout.push(result.stdout.trimEnd())
  if (result.stderr) run.stderr.push(result.stderr.trimEnd())
  return result.exitCode
}

describe("loadRubric validation", () => {
  const base = "name: broken\ntarget: Plan\nchecklist:\n  - id: a\n    check: A check.\n"
  const invalid = {
    "null jev": `${base}jev: null\n`,
    "null question": `${base}jev:\n  thresholds: { pass: 0.75, revise: 0.45 }\n  questions: [null]\n`,
    "missing instructions": `${base}jev:\n  thresholds: { pass: 0.75, revise: 0.45 }\n  questions:\n    - { id: q, type: noul, weight: 1, criteria: { "true": y, "false": n } }\n`,
    "null noul criteria": `${base}jev:\n  thresholds: { pass: 0.75, revise: 0.45 }\n  questions:\n    - { id: q, type: noul, weight: 1, instructions: OK?, criteria: null }\n`,
  }

  for (const [label, yaml] of Object.entries(invalid)) {
    test(`reports a JudgeError for ${label}`, () => {
      writeFileSync(join(rubricsDir, "broken.yml"), yaml)
      expect(() => loadRubric("broken", rubricsDir)).toThrow(JudgeError)
    })
  }
})

describe("judge framework parsing", () => {
  test("requires --rubric with a usage error", async () => {
    const run = harness(answersResponse(9, 1))
    expect(await runJudge(run, ["--state", statePath])).toBe(EXIT_CODES.usage)
    expect(run.stderr[0]).toContain("--rubric")
  })

  test("requires at least one --state with a usage error", async () => {
    const run = harness(answersResponse(9, 1))
    expect(await runJudge(run, ["--rubric", "sample"])).toBe(EXIT_CODES.usage)
    expect(run.stderr[0]).toContain("--state")
  })

  test("rejects unknown flags with a usage error", async () => {
    const run = harness(answersResponse(9, 1))
    expect(await runJudge(run, ["--bogus"])).toBe(EXIT_CODES.usage)
    expect(run.stderr[0]).toContain("Unknown flag")
  })

  test("collects repeated --state flags into an array", async () => {
    const run = harness(answersResponse(9, 1))
    expect(await runJudge(run, ["--rubric", "sample", "--state", statePath, "--state", statePath])).toBe(
      EXIT_CODES.pass
    )
    const body = JSON.parse(run.calls[0].init.body as string)
    expect(body.state).toHaveLength(2)
  })
})

describe("buildJevRequest", () => {
  test("pins the Jev request shape", () => {
    const request = buildJevRequest(sampleJev(), [{ path: "report.md", content: "body" }])

    expect(request).toEqual({
      model: JEV_MODEL,
      state: [{ file: "report.md", content: "body" }],
      questions: {
        quality: { type: "score", instructions: "How good is it?", criteria: LEVELS },
        complete: { type: "noul", instructions: "Is it complete?", criteria: { true: "complete", false: "incomplete" } },
      },
    })
  })
})

describe("scoreAnswers", () => {
  function score(quality: number, complete: number) {
    return scoreAnswers(sampleJev(), {
      quality: { type: "score", score: quality, confidence: 0.6 },
      complete: { type: "noul", noul: complete },
    })
  }

  test("normalises score levels from 0 (lowest) to 1 (highest)", () => {
    expect(score(0, 0).answers.quality.normalised).toBe(0)
    expect(score(9, 0).answers.quality.normalised).toBe(1)
  })

  test("uses weighted means for score and confidence", () => {
    const result = score(9, 0.25)

    expect(result.score).toBeCloseTo((3 * 1 + 1 * 0.25) / 4)
    expect(result.answers.complete.confidence).toBeCloseTo(0.5)
    expect(result.confidence).toBeCloseTo((3 * 0.6 + 1 * 0.5) / 4)
  })

  test("applies thresholds inclusively", () => {
    const noulOnly: JevConfig = {
      thresholds: { pass: 0.75, revise: 0.45 },
      questions: [{ id: "ok", type: "noul", weight: 1, instructions: "OK?", criteria: { true: "yes", false: "no" } }],
    }
    const verdict = (p: number) => scoreAnswers(noulOnly, { ok: { type: "noul", noul: p } }).verdict

    expect(verdict(0.75)).toBe("pass")
    expect(verdict(0.74)).toBe("revise")
    expect(verdict(0.45)).toBe("revise")
    expect(verdict(0.44)).toBe("escalate")
  })

  test("fails when an answer is missing", () => {
    expect(() => scoreAnswers(sampleJev(), {})).toThrow(JudgeError)
  })

  test("fails instead of escalating when an answer is not numeric", () => {
    const bad = (quality: unknown, confidence: unknown, complete: unknown) => () =>
      scoreAnswers(sampleJev(), {
        quality: { type: "score", score: quality, confidence },
        complete: { type: "noul", noul: complete },
      } as never)

    expect(bad(undefined, 0.6, 0.5)).toThrow(JudgeError)
    expect(bad(5, "high", 0.5)).toThrow(JudgeError)
    expect(bad(5, 0.6, null)).toThrow(JudgeError)
    expect(bad(Number.NaN, 0.6, 0.5)).toThrow(JudgeError)
  })
})

describe("judge command via framework", () => {
  test("returns 0 for pass", async () => {
    const run = harness(answersResponse(9, 1))
    expect(await runJudge(run, sampleArgs())).toBe(EXIT_CODES.pass)
    expect(run.stdout[0]).toContain("verdict: pass")
  })

  test("returns 10 for revise", async () => {
    const run = harness(answersResponse(5, 0.5))
    expect(await runJudge(run, sampleArgs())).toBe(EXIT_CODES.revise)
  })

  test("returns 20 for escalate", async () => {
    const run = harness(answersResponse(0, 0))
    expect(await runJudge(run, sampleArgs())).toBe(EXIT_CODES.escalate)
  })

  test("returns 1 without calling the API when the key is missing", async () => {
    const run = harness(answersResponse(9, 1), {})

    expect(await runJudge(run, sampleArgs())).toBe(EXIT_CODES.error)
    expect(run.stderr[0]).toContain(API_KEY_ENV)
    expect(run.stderr[0]).toContain("workbench auth login typesafe")
    expect(run.calls).toHaveLength(0)
  })

  test("prefers a non-empty environment variable and skips the stored credential", async () => {
    let resolverCalls = 0
    const run = harness(answersResponse(9, 1), { [API_KEY_ENV]: API_KEY }, () => {
      resolverCalls += 1
      return "stored-key"
    })

    expect(await runJudge(run, sampleArgs())).toBe(EXIT_CODES.pass)
    const headers = run.calls[0].init.headers as Record<string, string>
    expect(headers.Authorization).toBe(`Bearer ${API_KEY}`)
    expect(resolverCalls).toBe(0)
  })

  test("falls back to the stored credential when the environment variable is empty or whitespace", async () => {
    for (const envValue of ["", "   "]) {
      const run = harness(answersResponse(9, 1), { [API_KEY_ENV]: envValue }, () => "stored-key")

      expect(await runJudge(run, sampleArgs())).toBe(EXIT_CODES.pass)
      const headers = run.calls[0].init.headers as Record<string, string>
      expect(headers.Authorization).toBe("Bearer stored-key")
    }
  })

  test("returns 1 without calling the API when reading the stored credential fails", async () => {
    const run = harness(answersResponse(9, 1), {}, () => {
      throw new Error("credentials file has loose permissions")
    })

    expect(await runJudge(run, sampleArgs())).toBe(EXIT_CODES.error)
    expect(run.stderr[0]).toContain("loose permissions")
    expect(run.calls).toHaveLength(0)
  })

  test("returns 1 for a rubric without a jev block", async () => {
    const run = harness(answersResponse(9, 1))

    expect(await runJudge(run, ["--rubric", "plain", "--state", statePath])).toBe(EXIT_CODES.error)
    expect(run.stderr[0]).toContain("no jev block")
  })

  test("returns 1 for an unreadable state file", async () => {
    const run = harness(answersResponse(9, 1))

    expect(await runJudge(run, ["--rubric", "sample", "--state", join(workDir, "missing.md")])).toBe(
      EXIT_CODES.error
    )
    expect(run.calls).toHaveLength(0)
  })

  test("returns 1 for HTTP 401", async () => {
    const run = harness(() => Response.json({ detail: "Invalid API key" }, { status: 401 }))

    expect(await runJudge(run, sampleArgs())).toBe(EXIT_CODES.error)
    expect(run.stderr[0]).toContain("HTTP 401")
    expect(run.stderr[0]).toContain("Invalid API key")
  })

  test("adds a hint for a 400 token limit error", async () => {
    const run = harness(() => Response.json({ detail: "max_tokens_exceeded" }, { status: 400 }))

    expect(await runJudge(run, sampleArgs())).toBe(EXIT_CODES.error)
    expect(run.stderr[0]).toContain("judge the review report")
  })

  test("prints JSON with --json", async () => {
    const run = harness(answersResponse(9, 1))

    await runJudge(run, sampleArgs("--json"))
    expect(Object.keys(JSON.parse(run.stdout[0]))).toEqual(["verdict", "score", "confidence", "answers"])
  })

  test("sends the key, endpoint, model, questions and state contents", async () => {
    const run = harness(answersResponse(9, 1))

    await runJudge(run, sampleArgs())
    const [call] = run.calls
    const headers = call.init.headers as Record<string, string>
    const body = JSON.parse(call.init.body as string)

    expect(call.url).toBe(JEV_ENDPOINT)
    expect(call.init.method).toBe("POST")
    expect(headers.Authorization).toBe(`Bearer ${API_KEY}`)
    expect(body.model).toBe(JEV_MODEL)
    expect(Object.keys(body.questions)).toEqual(["quality", "complete"])
    expect(body.state[0].content).toContain("report body")
  })

  test("prints usage and returns 0 for --help", async () => {
    const run = harness(answersResponse(9, 1))

    expect(await runJudge(run, ["--help"])).toBe(0)
    expect(run.stdout[0]).toContain("workbench judge")
    expect(run.stdout[0]).toContain("--rubric")
    expect(run.stdout[0]).toContain("workbench auth login")
  })
})
