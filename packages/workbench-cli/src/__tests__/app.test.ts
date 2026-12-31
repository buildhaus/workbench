import { beforeAll, describe, expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { snapshot, type CommandSnapshot } from "crustjs"
import { captureExecute } from "crustjs/testing"
import { buildApp } from "../app.ts"
import { isProjectManagement } from "../utils/config.ts"

const PACKAGE_VERSION: string = JSON.parse(
  readFileSync(join(import.meta.dir, "..", "..", "package.json"), "utf-8")
).version

let snap: CommandSnapshot

beforeAll(async () => {
  snap = await snapshot(buildApp())
})

function command(path: Array<string>): CommandSnapshot {
  let current = snap
  for (const name of path) {
    const next = current.subCommands[name]
    if (!next) {
      throw new Error(`missing command ${path.join(" ")}`)
    }
    current = next
  }
  return current
}

function flag(path: Array<string>, name: string) {
  const definition = command(path).flags[name]
  if (!definition) {
    throw new Error(`missing flag --${name} on ${path.join(" ")}`)
  }
  return definition
}

describe("command metadata", () => {
  test("lists every command at the root", () => {
    expect(Object.keys(snap.subCommands).sort()).toEqual([
      "auth",
      "init",
      "judge",
      "setup",
      "sync",
    ])
  })

  test("root has no action and carries metadata", () => {
    expect(snap.hasAction).toBe(false)
    expect(snap.meta.name).toBe("workbench")
    expect(snap.meta.examples).toContain("workbench init")
    expect(snap.meta.examples).toContain("workbench judge --rubric plan --state plan.md --json")
  })

  test("init defines the published flags and defaults", () => {
    const init = command(["init"])
    expect(init.hasAction).toBe(true)
    expect(flag(["init"], "name").default).toBe("workbench")
    expect(flag(["init"], "source").default).toBe("buildhaus/workbench")
    expect(flag(["init"], "remote").default).toBe(false)
    expect(flag(["init"], "remote").type).toBe("boolean")
  })

  for (const name of ["init", "setup"]) {
    test(`${name} shares the setup flags`, () => {
      expect(flag([name], "org").type).toBe("string")
      expect(flag([name], "code-repository")).toMatchObject({
        type: "string",
        multiple: true,
        default: [],
      })
      expect(flag([name], "resource-repository")).toMatchObject({
        type: "string",
        multiple: true,
        default: [],
      })
      expect(flag([name], "code-branch").default).toBe("main")
      expect(flag([name], "resource-branch").default).toBe("main")
      expect(flag([name], "pm")).toMatchObject({
        type: "string",
        default: "github-issues",
        choices: ["github-issues", "linear", "clickup", "jira"],
      })
      expect(flag([name], "tui")).toMatchObject({
        type: "boolean",
        default: true,
        negatable: true,
      })
    })
  }

  test("setup defines the flags and has an action", () => {
    expect(command(["setup"]).hasAction).toBe(true)
  })

  test("judge requires rubric and repeatable state", () => {
    expect(command(["judge"]).hasAction).toBe(true)
    expect(flag(["judge"], "rubric")).toMatchObject({ type: "string", required: true })
    expect(flag(["judge"], "state")).toMatchObject({
      type: "string",
      multiple: true,
      required: true,
    })
  })

  test("auth has login, logout and status subcommands", () => {
    const auth = command(["auth"])
    expect(auth.hasAction).toBe(false)
    expect(Object.keys(auth.subCommands).sort()).toEqual(["login", "logout", "status"])
    for (const subcommand of ["login", "logout"]) {
      const node = command(["auth", subcommand])
      expect(node.hasAction).toBe(true)
      expect(node.args).toHaveLength(1)
      expect(node.args[0]).toMatchObject({ name: "service", type: "string" })
      expect(node.args[0].required).toBeUndefined()
    }
    const status = command(["auth", "status"])
    expect(status.hasAction).toBe(true)
    expect(status.args).toHaveLength(0)
  })

  test("sync has an action and a force flag", () => {
    const sync = command(["sync"])
    expect(sync.hasAction).toBe(true)
    expect(Object.keys(sync.flags).sort()).toEqual(["force", "help", "json"])
    expect(flag(["sync"], "force")).toMatchObject({ type: "boolean", default: false })
  })
})

describe("root behavior", () => {
  test("bare workbench prints root help and exits 0", async () => {
    const result = await captureExecute(buildApp(), [])
    expect(result.exitCode).toBe(0)
    expect(result.stdout).toContain("workbench - Initialize a development workbench")
    expect(result.stdout).toContain("Commands:")
    expect(result.stdout).toContain("init")
    expect(result.stdout).toContain("workbench judge --rubric plan --state plan.md --json")
  })

  test.each([["--init"], ["--sync"], ["--tui"], ["--org", "x"]])(
    "removed root form %j exits 2 with a usage error",
    async (...argv: string[]) => {
      const result = await captureExecute(buildApp(), argv)
      expect(result.exitCode).toBe(2)
      expect(result.stdout).toBe("")
      expect(result.stderr).toContain("Unknown flag")
    }
  )

  test("an unknown flag exits 2", async () => {
    const result = await captureExecute(buildApp(), ["--nope"])
    expect(result.exitCode).toBe(2)
    expect(result.stderr).toContain("Unknown flag")
  })

  test("an unknown command exits 2", async () => {
    const result = await captureExecute(buildApp(), ["bogus"])
    expect(result.exitCode).toBe(2)
    expect(result.stderr).toContain("Unknown command")
  })

  test("--version and -v print the bare version", async () => {
    for (const argv of [["--version"], ["-v"]]) {
      const result = await captureExecute(buildApp(), argv)
      expect(result.exitCode).toBe(0)
      expect(result.stdout).toBe(`${PACKAGE_VERSION}\n`)
    }
  })

  test("--version with a removed form exits 2", async () => {
    const result = await captureExecute(buildApp(), ["--version", "--init"])
    expect(result.exitCode).toBe(2)
  })

  test("--help wins over --version", async () => {
    const result = await captureExecute(buildApp(), ["--help", "--version"])
    expect(result.exitCode).toBe(0)
    expect(result.stdout).toContain("Usage:")
  })
})

describe("command help", () => {
  test("judge help carries the environment, auth and exit code details", async () => {
    const result = await captureExecute(buildApp(), ["judge", "--help"])
    expect(result.exitCode).toBe(0)
    expect(result.stdout).toContain("rubrics/<name>.yml")
    expect(result.stdout).toContain("relative to the current directory")
    expect(result.stdout).toContain("TYPESAFE_API_KEY")
    expect(result.stdout).toContain("stored TypeSafe credential")
    expect(result.stdout).toContain("2 usage error")
  })

  test("auth help lists services, env override and credential locations", async () => {
    const result = await captureExecute(buildApp(), ["auth", "--help"])
    expect(result.exitCode).toBe(0)
    expect(result.stdout).toContain("typesafe (TypeSafe)")
    expect(result.stdout).toContain("TYPESAFE_API_KEY overrides stored credentials")
    expect(result.stdout).toContain("case-insensitive")
    expect(result.stdout).toContain("~/.config/workbench/credentials.json")
    expect(result.stdout).toContain("0700, file 0600")
  })

  test("auth login help documents masked input", async () => {
    const result = await captureExecute(buildApp(), ["auth", "login", "--help"])
    expect(result.exitCode).toBe(0)
    expect(result.stdout).toContain("masked input")
    expect(result.stdout).toContain("case-insensitive")
  })

  test("auth logout help documents the stored-services picker", async () => {
    const result = await captureExecute(buildApp(), ["auth", "logout", "--help"])
    expect(result.exitCode).toBe(0)
    expect(result.stdout).toContain("currently stored services")
    expect(result.stdout).toContain("nothing is removed")
  })

  test("auth with no subcommand prints help and exits 0", async () => {
    const result = await captureExecute(buildApp(), ["auth"])
    expect(result.exitCode).toBe(0)
    expect(result.stdout).toContain("Store credentials for external services")
  })
})

describe("isProjectManagement", () => {
  test("rejects a backend outside the enum", () => {
    expect(isProjectManagement("asana")).toBe(false)
  })

  test("accepts the clickup backend", () => {
    expect(isProjectManagement("clickup")).toBe(true)
  })

  test("accepts the jira backend", () => {
    expect(isProjectManagement("jira")).toBe(true)
  })
})
