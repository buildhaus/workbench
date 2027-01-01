import { describe, expect, test } from "bun:test"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import {
  buildClaudeConfig,
  buildOpencodeConfig,
  CLAUDE_MCP_CONFIG_PATH,
  detectIndent,
  OPENCODE_CONFIG_PATH,
  provisionTrackerMcpServers,
  reapplyTrackerServerToOpencode,
  TRACKER_MCP_SERVERS,
} from "../utils/mcp.ts"
import { hashBytes, readSyncManifest, writeSyncManifest } from "../utils/syncManifest.ts"

function withTempDir(run: (dir: string) => void): void {
  const dir = mkdtempSync(join(tmpdir(), "workbench-mcp-"))
  try {
    run(dir)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

function writeFile(dir: string, relativePath: string, content: string): void {
  const fullPath = join(dir, relativePath)
  mkdirSync(dirname(fullPath), { recursive: true })
  writeFileSync(fullPath, content, "utf-8")
}

const OPENCODE_WITH_SERVERS = JSON.stringify(
  {
    mcp: {
      servers: {
        myserver: { type: "remote", url: "https://example.test/mcp" },
      },
    },
    other: true,
  },
  null,
  4
)

describe("tracker server mapping", () => {
  test("maps all supported backends", () => {
    expect(TRACKER_MCP_SERVERS).toEqual({
      "github-issues": null,
      linear: { name: "linear", url: "https://mcp.linear.app/mcp" },
      clickup: { name: "clickup", url: "https://mcp.clickup.com/mcp" },
      jira: { name: "jira", url: "https://mcp.atlassian.com/v2/mcp" },
    })
  })
})

describe("detectIndent", () => {
  test("detects spaces, tabs and defaults to two spaces", () => {
    expect(detectIndent('{\n    "a": 1\n}')).toBe("    ")
    expect(detectIndent('{\n\t"a": 1\n}')).toBe("\t")
    expect(detectIndent("{}")).toBe("  ")
  })
})

describe("buildOpencodeConfig", () => {
  test("adds the tracker server and preserves other keys and servers", () => {
    const result = buildOpencodeConfig(OPENCODE_WITH_SERVERS, "linear", {
      createMissingStructure: true,
    })
    const parsed = JSON.parse(result as string)
    expect(parsed.other).toBe(true)
    expect(parsed.mcp.servers.myserver).toEqual({
      type: "remote",
      url: "https://example.test/mcp",
    })
    expect(parsed.mcp.servers.linear).toEqual({
      type: "remote",
      url: "https://mcp.linear.app/mcp",
      codemode: false,
    })
    expect(result?.endsWith("\n")).toBe(true)
    expect(result).toContain('\n    "mcp"')
  })

  test("adds the jira server as a remote server with codemode disabled", () => {
    const result = buildOpencodeConfig(OPENCODE_WITH_SERVERS, "jira", {
      createMissingStructure: true,
    })
    const parsed = JSON.parse(result as string)
    expect(parsed.mcp.servers.jira).toEqual({
      type: "remote",
      url: "https://mcp.atlassian.com/v2/mcp",
      codemode: false,
    })
    expect(parsed.mcp.servers.myserver).toBeDefined()
  })

  test("never creates opencode.json or adds servers for github-issues", () => {
    expect(buildOpencodeConfig(null, "linear", { createMissingStructure: true })).toBeNull()
    expect(
      buildOpencodeConfig(OPENCODE_WITH_SERVERS, "github-issues", { createMissingStructure: true })
    ).toBeNull()
  })

  test("creates missing structure in setup mode but no-ops in sync mode", () => {
    const minimal = '{\n  "skills": []\n}\n'
    expect(
      JSON.parse(buildOpencodeConfig(minimal, "clickup", { createMissingStructure: true }) as string)
        .mcp.servers.clickup
    ).toEqual({ type: "remote", url: "https://mcp.clickup.com/mcp", codemode: false })
    expect(
      buildOpencodeConfig(minimal, "clickup", { createMissingStructure: false })
    ).toBeNull()

    const noServers = '{\n  "mcp": {}\n}\n'
    expect(
      JSON.parse(buildOpencodeConfig(noServers, "clickup", { createMissingStructure: true }) as string)
        .mcp.servers.clickup
    ).toBeDefined()
    expect(buildOpencodeConfig(noServers, "clickup", { createMissingStructure: false })).toBeNull()
  })

  test("throws on invalid JSON", () => {
    expect(() =>
      buildOpencodeConfig("{bad", "linear", { createMissingStructure: true })
    ).toThrow("Failed to update MCP configuration in .opencode/opencode.json:")
  })
})

describe("buildClaudeConfig", () => {
  test("creates .mcp.json content when missing", () => {
    expect(buildClaudeConfig(null, "clickup")).toBe(
      '{\n  "mcpServers": {\n    "clickup": {\n      "type": "http",\n      "url": "https://mcp.clickup.com/mcp"\n    }\n  }\n}\n'
    )
  })

  test("creates .mcp.json content for jira when missing", () => {
    expect(buildClaudeConfig(null, "jira")).toBe(
      '{\n  "mcpServers": {\n    "jira": {\n      "type": "http",\n      "url": "https://mcp.atlassian.com/v2/mcp"\n    }\n  }\n}\n'
    )
  })

  test("preserves other keys and servers and uses detected indentation", () => {
    const existing = '{\n    "mcpServers": {\n        "myserver": { "type": "http" }\n    },\n    "x": 1\n}\n'
    const result = buildClaudeConfig(existing, "linear") as string
    const parsed = JSON.parse(result)
    expect(parsed.x).toBe(1)
    expect(parsed.mcpServers.myserver).toEqual({ type: "http" })
    expect(parsed.mcpServers.linear).toEqual({
      type: "http",
      url: "https://mcp.linear.app/mcp",
    })
    expect(result).toContain('\n    "mcpServers"')
  })

  test("returns null for github-issues and throws on invalid JSON", () => {
    expect(buildClaudeConfig(null, "github-issues")).toBeNull()
    expect(() => buildClaudeConfig("{bad", "linear")).toThrow(
      "Failed to update MCP configuration in .mcp.json:"
    )
  })
})

describe("provisionTrackerMcpServers", () => {
  test("returns without reading manifest or writing files for github-issues", () => {
    withTempDir((dir) => {
      writeFile(dir, ".workbench/sync-manifest.json", "{bad")
      provisionTrackerMcpServers("github-issues", dir)
      expect(existsSync(join(dir, CLAUDE_MCP_CONFIG_PATH))).toBe(false)
      expect(existsSync(join(dir, OPENCODE_CONFIG_PATH))).toBe(false)
    })
  })

  test("writes both files preserving existing configuration", () => {
    withTempDir((dir) => {
      writeFile(dir, OPENCODE_CONFIG_PATH, OPENCODE_WITH_SERVERS)
      writeFile(dir, CLAUDE_MCP_CONFIG_PATH, '{\n  "mcpServers": { "myserver": {} }\n}\n')

      provisionTrackerMcpServers("linear", dir)

      const opencode = JSON.parse(readFileSync(join(dir, OPENCODE_CONFIG_PATH), "utf-8"))
      expect(opencode.mcp.servers.linear.url).toBe("https://mcp.linear.app/mcp")
      expect(opencode.mcp.servers.myserver).toBeDefined()
      const claude = JSON.parse(readFileSync(join(dir, CLAUDE_MCP_CONFIG_PATH), "utf-8"))
      expect(claude.mcpServers.linear).toEqual({
        type: "http",
        url: "https://mcp.linear.app/mcp",
      })
      expect(claude.mcpServers.myserver).toEqual({})
    })
  })

  test("provisions jira into both opencode and claude configs", () => {
    withTempDir((dir) => {
      writeFile(dir, OPENCODE_CONFIG_PATH, OPENCODE_WITH_SERVERS)
      writeFile(dir, CLAUDE_MCP_CONFIG_PATH, '{\n  "mcpServers": {}\n}\n')

      provisionTrackerMcpServers("jira", dir)

      const opencode = JSON.parse(readFileSync(join(dir, OPENCODE_CONFIG_PATH), "utf-8"))
      expect(opencode.mcp.servers.jira).toEqual({
        type: "remote",
        url: "https://mcp.atlassian.com/v2/mcp",
        codemode: false,
      })
      const claude = JSON.parse(readFileSync(join(dir, CLAUDE_MCP_CONFIG_PATH), "utf-8"))
      expect(claude.mcpServers.jira).toEqual({
        type: "http",
        url: "https://mcp.atlassian.com/v2/mcp",
      })
    })
  })

  test("creates .mcp.json but never creates a missing opencode.json", () => {
    withTempDir((dir) => {
      provisionTrackerMcpServers("clickup", dir)
      expect(existsSync(join(dir, OPENCODE_CONFIG_PATH))).toBe(false)
      const claude = JSON.parse(readFileSync(join(dir, CLAUDE_MCP_CONFIG_PATH), "utf-8"))
      expect(claude.mcpServers.clickup.url).toBe("https://mcp.clickup.com/mcp")
    })
  })

  test("throws before writing anything when either file is invalid", () => {
    withTempDir((dir) => {
      writeFile(dir, OPENCODE_CONFIG_PATH, OPENCODE_WITH_SERVERS)
      writeFile(dir, CLAUDE_MCP_CONFIG_PATH, "{bad")
      expect(() => provisionTrackerMcpServers("linear", dir)).toThrow(
        "Failed to update MCP configuration in .mcp.json:"
      )
      expect(JSON.parse(readFileSync(join(dir, OPENCODE_CONFIG_PATH), "utf-8")).mcp.servers.linear)
        .toBeUndefined()
      expect(readFileSync(join(dir, CLAUDE_MCP_CONFIG_PATH), "utf-8")).toBe("{bad")
    })
  })

  test("updates the opencode manifest entry only when the file matched its recorded hash", () => {
    withTempDir((dir) => {
      writeFile(dir, OPENCODE_CONFIG_PATH, OPENCODE_WITH_SERVERS)
      writeSyncManifest(dir, {
        [OPENCODE_CONFIG_PATH]: hashBytes(Buffer.from(OPENCODE_WITH_SERVERS)),
      })

      provisionTrackerMcpServers("linear", dir)

      const afterText = readFileSync(join(dir, OPENCODE_CONFIG_PATH), "utf-8")
      const manifest = readSyncManifest(dir)
      expect(manifest.entries[OPENCODE_CONFIG_PATH]).toBe(
        hashBytes(Buffer.from(afterText, "utf-8"))
      )
      expect(manifest.entries[CLAUDE_MCP_CONFIG_PATH]).toBeUndefined()
      expect(Object.keys(manifest.entries)).toEqual([OPENCODE_CONFIG_PATH])
    })
  })

  test("keeps the old hash when the user had changed opencode.json", () => {
    withTempDir((dir) => {
      writeFile(dir, OPENCODE_CONFIG_PATH, OPENCODE_WITH_SERVERS)
      writeSyncManifest(dir, { [OPENCODE_CONFIG_PATH]: "stale-hash" })

      provisionTrackerMcpServers("linear", dir)

      expect(readSyncManifest(dir).entries).toEqual({ [OPENCODE_CONFIG_PATH]: "stale-hash" })
      expect(
        JSON.parse(readFileSync(join(dir, OPENCODE_CONFIG_PATH), "utf-8")).mcp.servers.linear
      ).toBeDefined()
    })
  })

  test("does not create a manifest entry when none exists", () => {
    withTempDir((dir) => {
      writeFile(dir, OPENCODE_CONFIG_PATH, OPENCODE_WITH_SERVERS)
      provisionTrackerMcpServers("linear", dir)
      expect(readSyncManifest(dir).exists).toBe(false)
    })
  })

  test("throws on a corrupt manifest without touching MCP files", () => {
    withTempDir((dir) => {
      writeFile(dir, OPENCODE_CONFIG_PATH, OPENCODE_WITH_SERVERS)
      writeFile(dir, ".workbench/sync-manifest.json", "{bad")
      expect(() => provisionTrackerMcpServers("linear", dir)).toThrow(
        "Failed to read .workbench/sync-manifest.json:"
      )
      expect(readFileSync(join(dir, OPENCODE_CONFIG_PATH), "utf-8")).toBe(OPENCODE_WITH_SERVERS)
      expect(existsSync(join(dir, CLAUDE_MCP_CONFIG_PATH))).toBe(false)
    })
  })
})

describe("reapplyTrackerServerToOpencode", () => {
  test("re-adds the tracker server and preserves user servers", () => {
    withTempDir((dir) => {
      writeFile(dir, OPENCODE_CONFIG_PATH, OPENCODE_WITH_SERVERS)
      reapplyTrackerServerToOpencode("clickup", dir)
      const parsed = JSON.parse(readFileSync(join(dir, OPENCODE_CONFIG_PATH), "utf-8"))
      expect(parsed.mcp.servers.clickup.url).toBe("https://mcp.clickup.com/mcp")
      expect(parsed.mcp.servers.myserver).toBeDefined()
    })
  })

  test("re-adds the jira tracker server", () => {
    withTempDir((dir) => {
      writeFile(dir, OPENCODE_CONFIG_PATH, OPENCODE_WITH_SERVERS)
      reapplyTrackerServerToOpencode("jira", dir)
      const parsed = JSON.parse(readFileSync(join(dir, OPENCODE_CONFIG_PATH), "utf-8"))
      expect(parsed.mcp.servers.jira).toEqual({
        type: "remote",
        url: "https://mcp.atlassian.com/v2/mcp",
        codemode: false,
      })
      expect(parsed.mcp.servers.myserver).toBeDefined()
    })
  })

  test("no-ops on a missing file, missing structure, invalid JSON or github-issues", () => {
    withTempDir((dir) => {
      reapplyTrackerServerToOpencode("linear", dir)
      expect(existsSync(join(dir, OPENCODE_CONFIG_PATH))).toBe(false)

      writeFile(dir, OPENCODE_CONFIG_PATH, '{"skills": []}\n')
      reapplyTrackerServerToOpencode("linear", dir)
      expect(readFileSync(join(dir, OPENCODE_CONFIG_PATH), "utf-8")).toBe('{"skills": []}\n')

      writeFile(dir, OPENCODE_CONFIG_PATH, "{bad")
      reapplyTrackerServerToOpencode("linear", dir)
      expect(readFileSync(join(dir, OPENCODE_CONFIG_PATH), "utf-8")).toBe("{bad")

      writeFile(dir, OPENCODE_CONFIG_PATH, OPENCODE_WITH_SERVERS)
      reapplyTrackerServerToOpencode("github-issues", dir)
      expect(readFileSync(join(dir, OPENCODE_CONFIG_PATH), "utf-8")).toBe(OPENCODE_WITH_SERVERS)
    })
  })
})
