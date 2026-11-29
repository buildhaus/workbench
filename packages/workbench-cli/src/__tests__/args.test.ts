import { describe, expect, test } from "bun:test"
import { CliArgsError, formatArgumentError, parseCliArgs } from "../args.ts"
import { isProjectManagement } from "../utils/config.ts"

describe("parseCliArgs", () => {
  test("defaults the project management backend to github-issues", () => {
    expect(parseCliArgs([]).pm).toBe("github-issues")
  })

  test("accepts an explicit linear backend", () => {
    expect(parseCliArgs(["--pm", "linear"]).pm).toBe("linear")
  })

  test("defaults the version flag to false", () => {
    expect(parseCliArgs([]).version).toBe(false)
  })

  test("accepts --version", () => {
    expect(parseCliArgs(["--version"]).version).toBe(true)
  })

  test("accepts -v as the version alias", () => {
    expect(parseCliArgs(["-v"]).version).toBe(true)
  })

  test("accepts -h as the help alias", () => {
    expect(parseCliArgs(["-h"]).help).toBe(true)
  })

  test("parses --version together with a mode flag", () => {
    const args = parseCliArgs(["--version", "--init"])
    expect(args.version).toBe(true)
    expect(args.init).toBe(true)
  })
})

describe("isProjectManagement", () => {
  test("rejects a backend outside the enum", () => {
    expect(isProjectManagement("jira")).toBe(false)
  })
})

describe("parseCliArgs argument errors", () => {
  test("translates an unknown option into a CliArgsError", () => {
    expect(() => parseCliArgs(["--nope"])).toThrow(CliArgsError)
  })

  test("preserves the parser message verbatim", () => {
    let caught: unknown
    try {
      parseCliArgs(["--nope"])
    } catch (error) {
      caught = error
    }
    expect((caught as Error).message).toBe("Unknown option '--nope'")
  })

  test("rejects a missing option value as a CliArgsError", () => {
    expect(() => parseCliArgs(["--name"])).toThrow(CliArgsError)
  })

  test("rejects an unexpected positional as a CliArgsError", () => {
    expect(() => parseCliArgs(["foo"])).toThrow(CliArgsError)
  })
})

describe("formatArgumentError", () => {
  test("renders the two-line diagnostic", () => {
    expect(formatArgumentError("Unknown option '--nope'")).toBe(
      "error: Unknown option '--nope'\nRun `workbench --help` for usage."
    )
  })
})
