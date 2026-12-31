import { describe, expect, test } from "bun:test"
import { createHash } from "node:crypto"
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { load } from "js-yaml"
import { INTERACTIVE_TTY_ERROR } from "../auth/prompt.ts"

const INDEX_TS = join(import.meta.dir, "..", "index.ts")
const PACKAGE_VERSION: string = JSON.parse(
  readFileSync(join(import.meta.dir, "..", "..", "package.json"), "utf-8")
).version
const SPAWN_TIMEOUT_MS = 20_000

interface CliRun {
  stdout: string
  stderr: string
  exitCode: number
}

async function runCli(
  cwd: string,
  args: string[],
  env: Record<string, string> = {}
): Promise<CliRun> {
  const proc = Bun.spawn([process.execPath, INDEX_TS, ...args], {
    cwd,
    env: { ...process.env, ...env },
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
  })
  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ])
  return { stdout, stderr, exitCode }
}

function gitIn(cwd: string, args: string[], env: Record<string, string> = {}): string {
  const proc = Bun.spawnSync(["git", ...args], {
    cwd,
    env: { ...process.env, ...env },
    stdout: "pipe",
    stderr: "pipe",
  })
  if (proc.exitCode !== 0) {
    throw new Error(`git ${args.join(" ")} failed: ${proc.stderr.toString()}`)
  }
  return proc.stdout.toString()
}

/**
 * Hermetic git environment for CLI runs: the init flow deletes `.git`, so local
 * identity is discarded and must come from a temporary global config instead.
 */
function gitEnv(cwd: string): Record<string, string> {
  const configPath = join(cwd, "test-gitconfig")
  writeFileSync(
    configPath,
    "[user]\n\tname = Workbench Test\n\temail = workbench@example.test\n[commit]\n\tgpgsign = false\n"
  )
  return {
    GIT_CONFIG_GLOBAL: configPath,
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_ALLOW_PROTOCOL: "file",
  }
}

function makeGitRepo(dir: string, files: Record<string, string>, env: Record<string, string>): void {
  mkdirSync(dir, { recursive: true })
  gitIn(dir, ["init", "-b", "main"], env)
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true })
    writeFileSync(join(dir, path), content)
  }
  gitIn(dir, ["add", "."], env)
  gitIn(dir, ["commit", "-m", "initial"], env)
}

async function waitFor(predicate: () => boolean, timeoutMs: number): Promise<void> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (predicate()) return
    await Bun.sleep(20)
  }
  throw new Error("Timed out waiting for condition")
}

async function inTempDir(run: (cwd: string) => Promise<void>): Promise<void> {
  const cwd = mkdtempSync(join(tmpdir(), "workbench-cli-"))
  try {
    await run(cwd)
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
}

/** Isolated home directory so credential reads never touch the developer's real config. */
function isolatedHomeEnv(cwd: string): Record<string, string> {
  const home = join(cwd, "home")
  mkdirSync(home, { recursive: true })
  return { HOME: home, USERPROFILE: home }
}

describe("invalid --pm value", () => {
  test(
    "exits non-zero, lists allowed values and writes nothing",
    async () => {
      await inTempDir(async (cwd) => {
        const result = await runCli(cwd, [
          "init",
          "--no-tui",
          "--name",
          "probe",
          "--pm",
          "asana",
        ])

        expect(result.exitCode).toBe(2)
        expect(result.stderr).toContain("github-issues")
        expect(result.stderr).toContain("linear")
        expect(result.stderr).toContain("clickup")
        expect(result.stderr).toContain("jira")
        expect(readdirSync(cwd)).toEqual([])
      })
    },
    SPAWN_TIMEOUT_MS
  )
})

describe("argument errors", () => {
  test(
    "exits 2 for an unknown flag",
    async () => {
      await inTempDir(async (cwd) => {
        const result = await runCli(cwd, ["--nope"])
        expect(result.exitCode).toBe(2)
        expect(result.stderr).toContain('Unknown flag "--nope"')
      })
    },
    SPAWN_TIMEOUT_MS
  )

  test(
    "writes nothing to stdout for an unknown flag",
    async () => {
      await inTempDir(async (cwd) => {
        const result = await runCli(cwd, ["--nope"])
        expect(result.stdout).toBe("")
      })
    },
    SPAWN_TIMEOUT_MS
  )

  test(
    "exits 2 for a missing flag value",
    async () => {
      await inTempDir(async (cwd) => {
        const result = await runCli(cwd, ["init", "--name"])
        expect(result.exitCode).toBe(2)
        expect(result.stderr).toContain("--name")
      })
    },
    SPAWN_TIMEOUT_MS
  )

  test(
    "exits 2 for an unknown command",
    async () => {
      await inTempDir(async (cwd) => {
        const result = await runCli(cwd, ["foo"])
        expect(result.exitCode).toBe(2)
        expect(result.stderr).toContain('Unknown command "foo"')
      })
    },
    SPAWN_TIMEOUT_MS
  )

  test(
    "exits 2 for an unexpected positional on init",
    async () => {
      await inTempDir(async (cwd) => {
        const result = await runCli(cwd, ["init", "foo", "--no-tui"])
        expect(result.exitCode).toBe(2)
        expect(result.stderr).toContain("foo")
      })
    },
    SPAWN_TIMEOUT_MS
  )
})

describe("--version", () => {
  test(
    "prints the package version and exits 0",
    async () => {
      await inTempDir(async (cwd) => {
        const result = await runCli(cwd, ["--version"])
        expect(result.stdout).toBe(`${PACKAGE_VERSION}\n`)
        expect(result.exitCode).toBe(0)
      })
    },
    SPAWN_TIMEOUT_MS
  )

  test(
    "supports the -v alias with identical output",
    async () => {
      await inTempDir(async (cwd) => {
        const result = await runCli(cwd, ["-v"])
        expect(result.stdout).toBe(`${PACKAGE_VERSION}\n`)
      })
    },
    SPAWN_TIMEOUT_MS
  )

  test(
    "fails with a usage error when combined with a removed form",
    async () => {
      await inTempDir(async (cwd) => {
        const result = await runCli(cwd, ["--version", "--init"])
        expect(result.exitCode).toBe(2)
        expect(result.stderr).toContain('Unknown flag "--init"')
        expect(readdirSync(cwd)).toEqual([])
      })
    },
    SPAWN_TIMEOUT_MS
  )

  test(
    "yields to --help",
    async () => {
      await inTempDir(async (cwd) => {
        const result = await runCli(cwd, ["--help", "--version"])
        expect(result.exitCode).toBe(0)
        expect(result.stdout).toContain("Usage:")
      })
    },
    SPAWN_TIMEOUT_MS
  )
})

describe("--help", () => {
  test(
    "documents --version",
    async () => {
      await inTempDir(async (cwd) => {
        const result = await runCli(cwd, ["--help"])
        expect(result.stdout).toContain("--version")
      })
    },
    SPAWN_TIMEOUT_MS
  )

  test(
    "bare workbench prints help and exits 0",
    async () => {
      await inTempDir(async (cwd) => {
        const result = await runCli(cwd, [])
        expect(result.exitCode).toBe(0)
        expect(result.stdout).toContain("workbench - Initialize a development workbench")
        expect(result.stdout).toContain("Commands:")
      })
    },
    SPAWN_TIMEOUT_MS
  )
})

describe("removed root forms", () => {
  test.each([["--init"], ["--sync"], ["--tui"], ["--org", "probe"]])(
    "rejects %j with exit code 2 and no stdout",
    async (...argv: string[]) => {
      await inTempDir(async (cwd) => {
        const result = await runCli(cwd, argv)
        expect(result.exitCode).toBe(2)
        expect(result.stdout).toBe("")
        expect(result.stderr).toContain("Unknown flag")
      })
    },
    SPAWN_TIMEOUT_MS
  )
})

describe("non-interactive TUI guard", () => {
  test(
    "init without a terminal fails and writes nothing",
    async () => {
      await inTempDir(async (cwd) => {
        const result = await runCli(cwd, ["init"])
        expect(result.exitCode).toBe(1)
        expect(result.stderr).toContain("--no-tui")
        expect(readdirSync(cwd)).toEqual([])
      })
    },
    SPAWN_TIMEOUT_MS
  )

  test(
    "setup without a terminal fails and writes nothing",
    async () => {
      await inTempDir(async (cwd) => {
        const result = await runCli(cwd, ["setup"])
        expect(result.exitCode).toBe(1)
        expect(result.stderr).toContain("--no-tui")
        expect(readdirSync(cwd)).toEqual([])
      })
    },
    SPAWN_TIMEOUT_MS
  )
})

describe("TUI Ctrl+C", () => {
  test(
    "second Ctrl+C restores the terminal and exits 0 while a clone is running",
    async () => {
      await inTempDir(async (cwd) => {
        // A server that never answers keeps the clone running on every platform.
        const server = Bun.serve({ port: 0, idleTimeout: 0, fetch: () => new Promise<Response>(() => {}) })
        const source = `http://127.0.0.1:${server.port}/probe`
        let output = ""
        const proc = Bun.spawn([process.execPath, INDEX_TS, "init", "--source", source], {
          cwd,
          env: { ...process.env, no_proxy: "127.0.0.1", NO_PROXY: "127.0.0.1" },
          terminal: {
            columns: 80,
            rows: 24,
            data(_terminal, data) {
              output += Buffer.from(data).toString()
            },
          },
        })
        try {
          await waitFor(() => output.includes("Source Repository"), 10_000)
          proc.terminal.write("\r")
          await waitFor(() => output.includes("Name Your Workbench"), 10_000)
          proc.terminal.write("\r")
          await waitFor(() => output.includes("Cloning"), 10_000)
          proc.terminal.write("\x03")
          await Bun.sleep(50)
          proc.terminal.write("\x03")
          const exitCode = await Promise.race([
            proc.exited,
            Bun.sleep(2_000).then(() => "timeout" as const),
          ])
          expect(exitCode).toBe(0)
          // git removes its partial clone once the connection drops.
          await server.stop(true)
          await waitFor(() => readdirSync(cwd).length === 0, 10_000)
        } finally {
          proc.kill()
          await server.stop(true)
        }
      })
    },
    SPAWN_TIMEOUT_MS
  )
})

describe("sync", () => {
  test(
    "reports a missing git instead of a repository problem",
    async () => {
      await inTempDir(async (cwd) => {
        mkdirSync(join(cwd, ".workbench"))
        writeFileSync(join(cwd, ".workbench/config.yaml"), "source:\n  repository: x/y\n  branch: main\n")

        // Windows names the variable Path, so clear both spellings.
        const result = await runCli(cwd, ["sync"], { PATH: "", Path: "" })

        expect(result.exitCode).toBe(1)
        expect(result.stderr).toContain("git is not installed or not on PATH")
      })
    },
    SPAWN_TIMEOUT_MS
  )
})

describe("setup TUI flag validation", () => {
  test.each([
    ["--org", "probe"],
    ["--code-repository", "https://example.invalid/x"],
    ["--resource-repository", "https://example.invalid/y"],
  ])(
    "rejects %j without --no-tui with exit code 2",
    async (...argv: string[]) => {
      await inTempDir(async (cwd) => {
        const result = await runCli(cwd, ["setup", ...argv])
        expect(result.exitCode).toBe(2)
        expect(result.stderr).toContain("only work with --no-tui")
        expect(readdirSync(cwd)).toEqual([])
      })
    },
    SPAWN_TIMEOUT_MS
  )
})

describe("setup --no-tui", () => {
  test(
    "refuses to run when .workbench/config.yaml already exists",
    async () => {
      await inTempDir(async (cwd) => {
        mkdirSync(join(cwd, ".workbench"))
        writeFileSync(
          join(cwd, ".workbench/config.yaml"),
          "source:\n  repository: x\n  branch: main\ngithub:\n  org: probe\ncodes: []\nresources: []\n"
        )

        const result = await runCli(cwd, [
          "setup",
          "--no-tui",
          "--org",
          "probe",
          "--code-repository",
          "https://example.invalid/x",
        ])

        expect(result.exitCode).toBe(1)
        expect(result.stderr).toContain(".workbench/ already exists")
        expect(readdirSync(cwd)).toEqual([".workbench"])
      })
    },
    SPAWN_TIMEOUT_MS
  )

  test(
    "requires --org",
    async () => {
      await inTempDir(async (cwd) => {
        const result = await runCli(cwd, [
          "setup",
          "--no-tui",
          "--code-repository",
          "https://example.invalid/x",
        ])
        expect(result.exitCode).toBe(2)
        expect(result.stderr).toContain("organization is required (--org)")
        expect(readdirSync(cwd)).toEqual([])
      })
    },
    SPAWN_TIMEOUT_MS
  )

  test(
    "requires at least one repository",
    async () => {
      await inTempDir(async (cwd) => {
        const result = await runCli(cwd, ["setup", "--no-tui", "--org", "probe"])
        expect(result.exitCode).toBe(2)
        expect(result.stderr).toContain(
          "at least one repository required (--code-repository or --resource-repository)"
        )
        expect(readdirSync(cwd)).toEqual([])
      })
    },
    SPAWN_TIMEOUT_MS
  )
})

describe("init --no-tui", () => {
  test(
    "setup declined leaves a clean tree with config in the Source Import commit",
    async () => {
      await inTempDir(async (cwd) => {
        const env = gitEnv(cwd)
        const origin = join(cwd, "origin")
        makeGitRepo(
          origin,
          {
            "README.md": "# origin\n",
            ".workbench/settings.yml": "# workbench settings\nproject_management: github-issues\n",
          },
          env
        )

        const result = await runCli(
          cwd,
          ["init", "--no-tui", "--name", "probe", "--source", `file://${origin}`],
          env
        )

        const probe = join(cwd, "probe")
        expect(result.exitCode).toBe(0)
        expect(gitIn(probe, ["status", "--porcelain"], env).trim()).toBe("")
        expect(gitIn(probe, ["log", "-1", "--pretty=%s"], env).trim()).toBe("Source Import")
        const committed = gitIn(probe, ["show", "--name-only", "--pretty=format:", "HEAD"], env)
        expect(committed).toContain(".workbench/config.yaml")
        expect(committed).toContain(".workbench/sync-manifest.json")
        expect(
          JSON.parse(gitIn(probe, ["show", "HEAD:.workbench/sync-manifest.json"], env))
        ).toEqual({})
      })
    },
    SPAWN_TIMEOUT_MS
  )

  test(
    "records sync manifest hashes for shipped files in the Source Import commit",
    async () => {
      await inTempDir(async (cwd) => {
        const env = gitEnv(cwd)
        const origin = join(cwd, "origin")
        const opencode = '{\n    "mcp": {\n        "servers": {}\n    }\n}\n'
        makeGitRepo(
          origin,
          {
            "README.md": "# origin\n",
            ".opencode/opencode.json": opencode,
            "AGENTS.md": "# agents\n",
            ".workbench/settings.yml": `project_management: github-issues
sync:
  paths:
    - .opencode
    - AGENTS.md
`,
          },
          env
        )

        const result = await runCli(
          cwd,
          ["init", "--no-tui", "--name", "probe", "--source", `file://${origin}`],
          env
        )

        const probe = join(cwd, "probe")
        expect(result.exitCode).toBe(0)
        expect(gitIn(probe, ["status", "--porcelain"], env).trim()).toBe("")
        expect(gitIn(probe, ["log", "-1", "--pretty=%s"], env).trim()).toBe("Source Import")
        const committed = gitIn(probe, ["show", "--name-only", "--pretty=format:", "HEAD"], env)
        expect(committed).toContain(".workbench/sync-manifest.json")
        const manifest = JSON.parse(
          readFileSync(join(probe, ".workbench/sync-manifest.json"), "utf-8")
        ) as Record<string, string>
        const sha = (content: Buffer) => createHash("sha256").update(content).digest("hex")
        expect(manifest[".opencode/opencode.json"]).toBe(
          sha(readFileSync(join(probe, ".opencode/opencode.json")))
        )
        expect(manifest["AGENTS.md"]).toBe(sha(readFileSync(join(probe, "AGENTS.md"))))
        expect(Object.keys(manifest).sort()).toEqual([".opencode/opencode.json", "AGENTS.md"])
      })
    },
    SPAWN_TIMEOUT_MS
  )

  test(
    "removes docs and the documentation step from the new workbench",
    async () => {
      await inTempDir(async (cwd) => {
        const env = gitEnv(cwd)
        const origin = join(cwd, "origin")
        makeGitRepo(
          origin,
          {
            "README.md": "# origin\n",
            "docs/index.md": "# docs\n",
            "docs/src/content/docs/index.md": "# site\n",
            ".workbench/workflow/agents/documenter.body.md": "Documenter body\n",
            ".workbench/settings.yml": `project_management: github-issues
orchestrator:
  escalation:
    escalate_on_blocking: true
workflow:
  max_review_rounds: 2
  steps:
  - name: ticket
    agent: ticketer
    enabled: true
    manual_review: false
    status: open
  - name: prepare
    agent: preparer
    enabled: true
    manual_review: false
    status: null
  - name: execute
    agent: executer
    enabled: true
    manual_review: false
    condition: the issue requires code, configuration, workflow or script changes, not documentation only
    status: implemented
    review:
      agent: reviewer
      rubric: code
      status: reviewed
  - name: document
    agent: documenter
    enabled: true
    manual_review: false
    instructions: docs/documentation-instructions.md
    status: documented
    review:
      agent: reviewer
      rubric: docs
      status: docs-reviewed
  - name: commit
    agent: committer
    enabled: true
    manual_review: false
    status: null
  - name: submit
    agent: submitter
    enabled: true
    manual_review: true
    status: null
`,
          },
          env
        )

        const result = await runCli(
          cwd,
          ["init", "--no-tui", "--name", "probe", "--source", `file://${origin}`],
          env
        )

        const probe = join(cwd, "probe")
        expect(result.exitCode).toBe(0)
        expect(existsSync(join(probe, "docs"))).toBe(false)

        const settings = load(
          readFileSync(join(probe, ".workbench/settings.yml"), "utf-8")
        ) as {
          orchestrator?: unknown
          workflow?: {
            steps: Array<{
              name: string
              agent: string
              condition?: string
              status?: string | null
              manual_review?: boolean
            }>
          }
        }
        expect(settings.workflow?.steps.some((step) => step.agent === "documenter")).toBe(false)
        expect(settings.workflow?.steps.map((step) => step.name)).toEqual([
          "ticket",
          "prepare",
          "execute",
          "commit",
          "submit",
        ])
        expect(settings.workflow?.steps.find((step) => step.name === "prepare")?.status).toBeNull()
        expect(settings.workflow?.steps.find((step) => step.name === "submit")).toMatchObject({
          status: null,
          manual_review: true,
        })
        expect(
          settings.workflow?.steps.find((step) => step.name === "execute")?.condition
        ).toBeUndefined()
        expect(settings.orchestrator).toEqual({ escalation: { escalate_on_blocking: true } })
        expect(existsSync(join(probe, ".workbench/workflow/agents/documenter.body.md"))).toBe(true)

        expect(gitIn(probe, ["status", "--porcelain"], env).trim()).toBe("")
        expect(gitIn(probe, ["log", "-1", "--pretty=%s"], env).trim()).toBe("Source Import")
        const committed = gitIn(probe, ["show", "--name-only", "--pretty=format:", "HEAD"], env)
        expect(committed).toContain(".workbench/config.yaml")
        expect(committed).not.toContain("docs/")
      })
    },
    SPAWN_TIMEOUT_MS
  )

  test(
    "full setup commits the workbench configuration",
    async () => {
      await inTempDir(async (cwd) => {
        const env = gitEnv(cwd)
        const origin = join(cwd, "origin")
        makeGitRepo(
          origin,
          {
            "README.md": "# origin\n",
            ".workbench/settings.yml": "# workbench settings\nproject_management: github-issues\n",
          },
          env
        )
        const codeRepo = join(cwd, "origin-alpha")
        makeGitRepo(codeRepo, { "index.txt": "alpha\n" }, env)

        const result = await runCli(
          cwd,
          [
            "init",
            "--no-tui",
            "--name",
            "probe",
            "--source",
            `file://${origin}`,
            "--org",
            "probe",
            "--code-repository",
            codeRepo,
          ],
          env
        )

        const probe = join(cwd, "probe")
        expect(result.exitCode).toBe(0)
        expect(gitIn(probe, ["status", "--porcelain"], env).trim()).toBe("")
        expect(gitIn(probe, ["log", "-1", "--pretty=%s"], env).trim()).toBe(
          "(chore) configure workbench"
        )
        const committed = gitIn(probe, ["show", "--name-only", "--pretty=format:", "HEAD"], env)
        expect(committed).toContain(".gitmodules")
        expect(committed).toContain("projects/origin-alpha")
        expect(committed).toContain(".workbench/config.yaml")
        expect(committed).toContain(".workbench/settings.yml")
      })
    },
    SPAWN_TIMEOUT_MS
  )

  test(
    "accepts --pm clickup and writes it to the workbench settings",
    async () => {
      await inTempDir(async (cwd) => {
        const env = gitEnv(cwd)
        const origin = join(cwd, "origin")
        makeGitRepo(
          origin,
          {
            "README.md": "# origin\n",
            ".workbench/settings.yml": "# workbench settings\nproject_management: github-issues\n",
          },
          env
        )
        const codeRepo = join(cwd, "origin-alpha")
        makeGitRepo(codeRepo, { "index.txt": "alpha\n" }, env)

        const result = await runCli(
          cwd,
          [
            "init",
            "--no-tui",
            "--name",
            "probe",
            "--source",
            `file://${origin}`,
            "--org",
            "probe",
            "--code-repository",
            codeRepo,
            "--pm",
            "clickup",
          ],
          env
        )

        const probe = join(cwd, "probe")
        expect(result.exitCode).toBe(0)
        const settings = load(
          readFileSync(join(probe, ".workbench/settings.yml"), "utf-8")
        ) as { project_management: string }
        expect(settings.project_management).toBe("clickup")
        expect(existsSync(join(probe, ".opencode/opencode.json"))).toBe(false)
        expect(existsSync(join(probe, ".mcp.json"))).toBe(true)
        const mcp = JSON.parse(readFileSync(join(probe, ".mcp.json"), "utf-8"))
        expect(mcp.mcpServers.clickup).toEqual({
          type: "http",
          url: "https://mcp.clickup.com/mcp",
        })
        const committed = gitIn(probe, ["show", "--name-only", "--pretty=format:", "HEAD"], env)
        expect(committed).toContain(".mcp.json")
        expect(gitIn(probe, ["status", "--porcelain"], env).trim()).toBe("")
      })
    },
    SPAWN_TIMEOUT_MS
  )

  test(
    "accepts --pm jira and writes both MCP configurations",
    async () => {
      await inTempDir(async (cwd) => {
        const env = gitEnv(cwd)
        const origin = join(cwd, "origin")
        makeGitRepo(
          origin,
          {
            "README.md": "# origin\n",
            ".workbench/settings.yml": "# workbench settings\nproject_management: github-issues\n",
            ".opencode/opencode.json": '{\n  "skills": [],\n  "mcp": {\n    "servers": {}\n  }\n}\n',
          },
          env
        )
        const codeRepo = join(cwd, "origin-alpha")
        makeGitRepo(codeRepo, { "index.txt": "alpha\n" }, env)

        const result = await runCli(
          cwd,
          [
            "init",
            "--no-tui",
            "--name",
            "probe",
            "--source",
            `file://${origin}`,
            "--org",
            "probe",
            "--code-repository",
            codeRepo,
            "--pm",
            "jira",
          ],
          env
        )

        const probe = join(cwd, "probe")
        expect(result.exitCode).toBe(0)
        const settings = load(
          readFileSync(join(probe, ".workbench/settings.yml"), "utf-8")
        ) as { project_management: string }
        expect(settings.project_management).toBe("jira")
        expect(existsSync(join(probe, ".mcp.json"))).toBe(true)
        const mcp = JSON.parse(readFileSync(join(probe, ".mcp.json"), "utf-8"))
        expect(mcp.mcpServers.jira).toEqual({
          type: "http",
          url: "https://mcp.atlassian.com/v2/mcp",
        })
        const opencode = JSON.parse(
          readFileSync(join(probe, ".opencode/opencode.json"), "utf-8")
        )
        expect(opencode.mcp.servers.jira).toEqual({
          type: "remote",
          url: "https://mcp.atlassian.com/v2/mcp",
          codemode: false,
        })
        const committed = gitIn(probe, ["show", "--name-only", "--pretty=format:", "HEAD"], env)
        expect(committed).toContain(".mcp.json")
        expect(committed).toContain(".opencode/opencode.json")
        expect(gitIn(probe, ["status", "--porcelain"], env).trim()).toBe("")
      })
    },
    SPAWN_TIMEOUT_MS
  )
})

describe("auth", () => {
  test(
    "with no subcommand prints help and exits 0",
    async () => {
      await inTempDir(async (cwd) => {
        const result = await runCli(cwd, ["auth"], isolatedHomeEnv(cwd))
        expect(result.exitCode).toBe(0)
        expect(result.stdout).toContain("Store credentials for external services")
        expect(result.stdout).toContain("login")
        expect(result.stdout).toContain("logout")
      })
    },
    SPAWN_TIMEOUT_MS
  )

  test(
    "prints help and exits 0 for auth --help",
    async () => {
      await inTempDir(async (cwd) => {
        const result = await runCli(cwd, ["auth", "--help"], isolatedHomeEnv(cwd))
        expect(result.exitCode).toBe(0)
        expect(result.stdout).toContain("Store credentials for external services")
        expect(result.stdout).toContain("typesafe")
      })
    },
    SPAWN_TIMEOUT_MS
  )

  test(
    "prints help and exits 0 for auth login --help",
    async () => {
      await inTempDir(async (cwd) => {
        const result = await runCli(cwd, ["auth", "login", "--help"], isolatedHomeEnv(cwd))
        expect(result.exitCode).toBe(0)
        expect(result.stdout).toContain("Store credentials for a service")
      })
    },
    SPAWN_TIMEOUT_MS
  )

  test(
    "prints help and exits 0 for auth logout --help",
    async () => {
      await inTempDir(async (cwd) => {
        const result = await runCli(cwd, ["auth", "logout", "--help"], isolatedHomeEnv(cwd))
        expect(result.exitCode).toBe(0)
        expect(result.stdout).toContain("Remove stored credentials for a service")
      })
    },
    SPAWN_TIMEOUT_MS
  )

  test(
    "exits 2 for an unknown auth flag",
    async () => {
      await inTempDir(async (cwd) => {
        const result = await runCli(cwd, ["auth", "login", "--bogus"], isolatedHomeEnv(cwd))
        expect(result.exitCode).toBe(2)
        expect(result.stderr).toContain("Unknown flag")
      })
    },
    SPAWN_TIMEOUT_MS
  )

  test(
    "lists auth in top-level help",
    async () => {
      await inTempDir(async (cwd) => {
        const result = await runCli(cwd, ["--help"], isolatedHomeEnv(cwd))
        expect(result.exitCode).toBe(0)
        expect(result.stdout).toContain("Store credentials for external services")
      })
    },
    SPAWN_TIMEOUT_MS
  )

  test(
    "refuses non-TTY login with a clear TTY error",
    async () => {
      await inTempDir(async (cwd) => {
        const result = await runCli(cwd, ["auth", "login", "typesafe"], isolatedHomeEnv(cwd))
        expect(result.exitCode).toBe(1)
        expect(result.stderr).toContain(INTERACTIVE_TTY_ERROR)
      })
    },
    SPAWN_TIMEOUT_MS
  )
})

describe("judge", () => {
  test(
    "exits 1 and names the key when TYPESAFE_API_KEY is missing",
    async () => {
      await inTempDir(async (cwd) => {
        const statePath = join(cwd, "state.md")
        writeFileSync(statePath, "# state\n")

        const result = await runCli(cwd, ["judge", "--rubric", "code", "--state", statePath], {
          ...isolatedHomeEnv(cwd),
          TYPESAFE_API_KEY: "",
        })

        expect(result.exitCode).toBe(1)
        expect(result.stderr).toContain("TYPESAFE_API_KEY")
        expect(result.stderr).toContain("workbench auth login typesafe")
      })
    },
    SPAWN_TIMEOUT_MS
  )

  test(
    "documents workbench auth login in judge --help",
    async () => {
      await inTempDir(async (cwd) => {
        const result = await runCli(cwd, ["judge", "--help"], isolatedHomeEnv(cwd))
        expect(result.exitCode).toBe(0)
        expect(result.stdout).toContain("workbench auth login")
      })
    },
    SPAWN_TIMEOUT_MS
  )

  test(
    "exits 2 for an unknown flag",
    async () => {
      await inTempDir(async (cwd) => {
        const result = await runCli(cwd, ["judge", "--bogus"])
        expect(result.exitCode).toBe(2)
        expect(result.stderr).toContain("Unknown flag")
      })
    },
    SPAWN_TIMEOUT_MS
  )

  test(
    "leaves --help working and documents the judge command",
    async () => {
      await inTempDir(async (cwd) => {
        const result = await runCli(cwd, ["--help"])
        expect(result.exitCode).toBe(0)
        expect(result.stdout).toContain("workbench judge")
      })
    },
    SPAWN_TIMEOUT_MS
  )
})
