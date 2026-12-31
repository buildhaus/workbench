import { describe, expect, test } from "bun:test"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { readPackageVersion } from "../version.ts"
import {
  cloneUrlForSource,
  isOfficialSource,
  missingReleaseTagMessage,
  releaseTag,
} from "../utils/source.ts"
import { checkRemoteTag, currentBranch } from "../utils/git.ts"

function git(cwd: string, args: string[]): string {
  const proc = Bun.spawnSync(["git", ...args], {
    cwd,
    stdout: "pipe",
    stderr: "pipe",
  })
  if (proc.exitCode !== 0) {
    throw new Error(`git ${args.join(" ")} failed: ${proc.stderr.toString()}`)
  }
  return proc.stdout.toString()
}

function makeRepo(tag?: string): string {
  const dir = mkdtempSync(join(tmpdir(), "workbench-source-"))
  git(dir, ["init", "-b", "main"])
  git(dir, ["config", "user.name", "Workbench Test"])
  git(dir, ["config", "user.email", "workbench@example.test"])
  git(dir, ["config", "commit.gpgsign", "false"])
  writeFileSync(join(dir, "README.md"), "readme\n")
  git(dir, ["add", "."])
  git(dir, ["commit", "-m", "initial"])
  if (tag) git(dir, ["tag", tag])
  return dir
}

describe("releaseTag", () => {
  test("defaults to the package version", () => {
    expect(releaseTag()).toBe(`v${readPackageVersion()}`)
  })

  test("prefixes prerelease versions unchanged", () => {
    expect(releaseTag("0.5.0-rc.1")).toBe("v0.5.0-rc.1")
  })
})

describe("missingReleaseTagMessage", () => {
  test("names the tag and the official repository", () => {
    expect(missingReleaseTagMessage("v0.4.6")).toBe(
      "Release tag v0.4.6 not found in buildhaus/workbench. This CLI version has no matching release."
    )
  })
})

describe("cloneUrlForSource", () => {
  test("adds the GitHub HTTPS prefix for owner/repo", () => {
    expect(cloneUrlForSource("owner/repo")).toBe("https://github.com/owner/repo.git")
  })

  test("leaves URLs unchanged", () => {
    expect(cloneUrlForSource("file:///path")).toBe("file:///path")
    expect(cloneUrlForSource("https://host/path")).toBe("https://host/path")
  })

  test("leaves SSH git@host:owner/repo addresses unchanged", () => {
    expect(cloneUrlForSource("git@github.com:myorg/wb.git")).toBe("git@github.com:myorg/wb.git")
  })

  test("strips trailing slashes and .git from owner/repo", () => {
    expect(cloneUrlForSource("myorg/wb/")).toBe("https://github.com/myorg/wb.git")
    expect(cloneUrlForSource("myorg/wb.git")).toBe("https://github.com/myorg/wb.git")
  })
})

describe("isOfficialSource", () => {
  test.each([
    ["buildhaus/workbench"],
    ["https://github.com/buildhaus/workbench"],
    ["https://github.com/buildhaus/workbench.git"],
    ["git@github.com:buildhaus/workbench.git"],
    ["ssh://git@github.com/buildhaus/workbench"],
    ["ssh://git@github.com/buildhaus/workbench.git"],
    ["https://github.com/buildhaus/workbench/"],
    ["  Buildhaus/Workbench  "],
  ])("recognises %s as the official source", (source) => {
    expect(isOfficialSource(source)).toBe(true)
  })

  test.each([
    ["myorg/workbench"],
    ["https://github.com/buildhaus/workbench-fork"],
    ["https://gitlab.com/buildhaus/workbench"],
    ["file:///tmp/source"],
    ["git@github.com:myorg/workbench.git"],
    ["https://github.com.myorg.example/buildhaus/workbench"],
  ])("rejects %s", (source) => {
    expect(isOfficialSource(source)).toBe(false)
  })
})

describe("checkRemoteTag", () => {
  test("reports found for a tagged repo, missing for an untagged repo, unreachable for a missing path", async () => {
    const tagged = makeRepo("v1.2.3")
    const untagged = makeRepo()
    try {
      expect(await checkRemoteTag(`file://${tagged}`, "v1.2.3")).toBe("found")
      expect(await checkRemoteTag(`file://${tagged}`, "v9.9.9")).toBe("missing")
      expect(await checkRemoteTag(`file://${untagged}`, "v1.2.3")).toBe("missing")
      expect(await checkRemoteTag("file:///nonexistent-workbench-source", "v1.2.3")).toBe(
        "unreachable"
      )
    } finally {
      rmSync(tagged, { recursive: true, force: true })
      rmSync(untagged, { recursive: true, force: true })
    }
  })
})

describe("currentBranch", () => {
  test("returns the checked out branch", async () => {
    const dir = mkdtempSync(join(tmpdir(), "workbench-branch-"))
    try {
      git(dir, ["init", "-b", "trunk"])
      git(dir, ["config", "user.name", "Workbench Test"])
      git(dir, ["config", "user.email", "workbench@example.test"])
      git(dir, ["config", "commit.gpgsign", "false"])
      mkdirSync(join(dir, "sub"))
      writeFileSync(join(dir, "README.md"), "readme\n")
      git(dir, ["add", "."])
      git(dir, ["commit", "-m", "initial"])
      expect(await currentBranch(dir)).toBe("trunk")
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
