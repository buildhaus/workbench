import { describe, expect, test } from "bun:test"
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"

const INDEX_TS = join(import.meta.dir, "..", "index.ts")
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

async function inTempDir(run: (cwd: string) => Promise<void>): Promise<void> {
  const cwd = mkdtempSync(join(tmpdir(), "workbench-cli-"))
  try {
    await run(cwd)
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
}

describe("invalid --pm value", () => {
  test(
    "exits non-zero, lists allowed values and writes nothing",
    async () => {
      await inTempDir(async (cwd) => {
        const result = await runCli(cwd, [
          "--init",
          "--no-tui",
          "--name",
          "probe",
          "--pm",
          "jira",
        ])

        expect(result.exitCode).toBe(1)
        expect(result.stderr).toContain("github-issues")
        expect(result.stderr).toContain("linear")
        expect(readdirSync(cwd)).toEqual([])
      })
    },
    SPAWN_TIMEOUT_MS
  )
})

describe("standalone setup guard", () => {
  test(
    "refuses to run when .workbench/config.yaml already exists",
    async () => {
      await inTempDir(async (cwd) => {
        mkdirSync(join(cwd, ".workbench"))
        writeFileSync(join(cwd, ".workbench/config.yaml"), "source:\n  repository: x\n  branch: main\n")

        const result = await runCli(cwd, [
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
})

describe("--init --no-tui", () => {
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
          ["--init", "--no-tui", "--name", "probe", "--source", `file://${origin}`],
          env
        )

        const probe = join(cwd, "probe")
        expect(result.exitCode).toBe(0)
        expect(gitIn(probe, ["status", "--porcelain"], env).trim()).toBe("")
        expect(gitIn(probe, ["log", "-1", "--pretty=%s"], env).trim()).toBe("Source Import")
        expect(
          gitIn(probe, ["show", "--name-only", "--pretty=format:", "HEAD"], env)
        ).toContain(".workbench/config.yaml")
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
            "--init",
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
})
