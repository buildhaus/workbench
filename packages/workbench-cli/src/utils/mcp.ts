import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import type { ProjectManagement } from "./config.ts"
import { hashBytes, readSyncManifest, writeSyncManifest } from "./syncManifest.ts"

export const OPENCODE_CONFIG_PATH = ".opencode/opencode.json"
export const CLAUDE_MCP_CONFIG_PATH = ".mcp.json"

interface TrackerServer {
  name: string
  url: string
}

export const TRACKER_MCP_SERVERS: Record<ProjectManagement, TrackerServer | null> = {
  "github-issues": null,
  linear: { name: "linear", url: "https://mcp.linear.app/mcp" },
  clickup: { name: "clickup", url: "https://mcp.clickup.com/mcp" },
  jira: { name: "jira", url: "https://mcp.atlassian.com/v2/mcp" },
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

export function detectIndent(text: string): string {
  const match = text.match(/\n([ \t]+)"/)
  return match ? match[1] : "  "
}

function parseJsonObject(text: string, path: string): Record<string, unknown> {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error)
    throw new Error(`Failed to update MCP configuration in ${path}: ${reason}`)
  }
  if (!isPlainObject(parsed)) {
    throw new Error(`Failed to update MCP configuration in ${path}: expected a JSON object`)
  }
  return parsed
}

export function buildOpencodeConfig(
  existingText: string | null,
  pm: ProjectManagement,
  options: { createMissingStructure: boolean }
): string | null {
  const server = TRACKER_MCP_SERVERS[pm]
  if (server === null || existingText === null) return null

  const config = parseJsonObject(existingText, OPENCODE_CONFIG_PATH)
  if (!isPlainObject(config.mcp)) {
    if (!options.createMissingStructure) return null
    config.mcp = {}
  }
  const mcp = config.mcp as Record<string, unknown>
  if (!isPlainObject(mcp.servers)) {
    if (!options.createMissingStructure) return null
    mcp.servers = {}
  }
  const servers = mcp.servers as Record<string, unknown>
  servers[server.name] = { type: "remote", url: server.url, codemode: false }

  return `${JSON.stringify(config, null, detectIndent(existingText))}\n`
}

export function buildClaudeConfig(
  existingText: string | null,
  pm: ProjectManagement
): string | null {
  const server = TRACKER_MCP_SERVERS[pm]
  if (server === null) return null

  const entry = { type: "http", url: server.url }
  if (existingText === null) {
    return `${JSON.stringify({ mcpServers: { [server.name]: entry } }, null, 2)}\n`
  }

  const config = parseJsonObject(existingText, CLAUDE_MCP_CONFIG_PATH)
  if (!isPlainObject(config.mcpServers)) {
    config.mcpServers = {}
  }
  const servers = config.mcpServers as Record<string, unknown>
  servers[server.name] = entry

  return `${JSON.stringify(config, null, detectIndent(existingText))}\n`
}

export function provisionTrackerMcpServers(pm: ProjectManagement, dir = process.cwd()): void {
  const server = TRACKER_MCP_SERVERS[pm]
  if (server === null) return

  const manifest = readSyncManifest(dir)

  const opencodePath = join(dir, OPENCODE_CONFIG_PATH)
  const claudePath = join(dir, CLAUDE_MCP_CONFIG_PATH)
  const opencodeRaw = existsSync(opencodePath) ? readFileSync(opencodePath) : null
  const claudeRaw = existsSync(claudePath) ? readFileSync(claudePath) : null
  const opencodeText = opencodeRaw === null ? null : opencodeRaw.toString("utf-8")
  const claudeText = claudeRaw === null ? null : claudeRaw.toString("utf-8")

  const newOpencode = buildOpencodeConfig(opencodeText, pm, { createMissingStructure: true })
  const newClaude = buildClaudeConfig(claudeText, pm)

  const manifestEntries = { ...manifest.entries }
  let manifestChanged = false
  if (
    manifest.exists &&
    Object.prototype.hasOwnProperty.call(manifest.entries, OPENCODE_CONFIG_PATH) &&
    opencodeRaw !== null &&
    newOpencode !== null &&
    hashBytes(opencodeRaw) === manifest.entries[OPENCODE_CONFIG_PATH]
  ) {
    const updated = hashBytes(Buffer.from(newOpencode, "utf-8"))
    if (updated !== manifestEntries[OPENCODE_CONFIG_PATH]) {
      manifestEntries[OPENCODE_CONFIG_PATH] = updated
      manifestChanged = true
    }
  }

  writeIfChanged(
    opencodePath,
    OPENCODE_CONFIG_PATH,
    opencodeRaw !== null && newOpencode !== opencodeText ? newOpencode : null
  )
  writeIfChanged(
    claudePath,
    CLAUDE_MCP_CONFIG_PATH,
    claudeRaw === null || newClaude !== claudeText ? newClaude : null
  )
  if (manifest.exists && manifestChanged) {
    writeFileSyncWithError(onWriteError(SYNC_MANIFEST_DISPLAY_PATH), () =>
      writeSyncManifest(dir, manifestEntries)
    )
  }
}

const SYNC_MANIFEST_DISPLAY_PATH = ".workbench/sync-manifest.json"

function writeIfChanged(path: string, displayPath: string, content: string | null): void {
  if (content === null) return
  writeFileSyncWithError(onWriteError(displayPath), () => {
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, content, "utf-8")
  })
}

function onWriteError(path: string): (error: unknown) => Error {
  return (error: unknown) => {
    const reason = error instanceof Error ? error.message : String(error)
    return new Error(`Failed to update MCP configuration in ${path}: ${reason}`)
  }
}

function writeFileSyncWithError(toError: (error: unknown) => Error, run: () => void): void {
  try {
    run()
  } catch (error) {
    throw toError(error)
  }
}

export function reapplyTrackerServerToOpencode(pm: ProjectManagement, dir = process.cwd()): void {
  const server = TRACKER_MCP_SERVERS[pm]
  if (server === null) return

  const path = join(dir, OPENCODE_CONFIG_PATH)
  if (!existsSync(path)) return

  const text = readFileSync(path, "utf-8")
  let updated: string | null
  try {
    updated = buildOpencodeConfig(text, pm, { createMissingStructure: false })
  } catch {
    return
  }
  if (updated === null || updated === text) return
  writeFileSync(path, updated, "utf-8")
}
