import { createHash } from "node:crypto"
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs"
import { dirname, join, relative, sep } from "node:path"
import { readSyncPaths } from "./config.ts"

export const SYNC_MANIFEST_PATH = ".workbench/sync-manifest.json"

export interface SyncManifest {
  exists: boolean
  entries: Record<string, string>
}

export function hashBytes(data: Buffer): string {
  const normalized = Buffer.from(data.toString("latin1").replace(/\r\n/g, "\n"), "latin1")
  return createHash("sha256").update(normalized).digest("hex")
}

export function hashFile(path: string): string {
  return hashBytes(readFileSync(path))
}

export function readSyncManifest(dir: string): SyncManifest {
  const manifestPath = join(dir, SYNC_MANIFEST_PATH)
  if (!existsSync(manifestPath)) {
    return { exists: false, entries: {} }
  }

  let raw: string
  try {
    raw = readFileSync(manifestPath, "utf-8")
  } catch (error) {
    throw manifestError(error)
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch (error) {
    throw manifestError(error)
  }

  if (!isPlainObject(parsed)) {
    throw manifestError("expected a JSON object")
  }
  const entries: Record<string, string> = {}
  for (const [key, value] of Object.entries(parsed)) {
    if (typeof value !== "string") {
      throw manifestError("expected string values")
    }
    entries[key] = value
  }

  return { exists: true, entries }
}

function manifestError(reason: unknown): Error {
  const message = reason instanceof Error ? reason.message : String(reason)
  return new Error(`Failed to read .workbench/sync-manifest.json: ${message}`)
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

export function manifestEntriesEqual(
  a: Record<string, string>,
  b: Record<string, string>
): boolean {
  const aKeys = Object.keys(a)
  const bKeys = Object.keys(b)
  if (aKeys.length !== bKeys.length) return false
  return aKeys.every(
    (key) => Object.prototype.hasOwnProperty.call(b, key) && a[key] === b[key]
  )
}

export function serializeSyncManifest(entries: Record<string, string>): string {
  const sorted: Record<string, string> = {}
  for (const key of Object.keys(entries).sort()) {
    sorted[key] = entries[key]
  }
  return `${JSON.stringify(sorted, null, 2)}\n`
}

export function writeSyncManifest(dir: string, entries: Record<string, string>): void {
  const manifestPath = join(dir, SYNC_MANIFEST_PATH)
  mkdirSync(dirname(manifestPath), { recursive: true })
  writeFileSync(manifestPath, serializeSyncManifest(entries), "utf-8")
}

export function collectManagedFiles(
  rootDir: string,
  syncPaths: string[]
): { files: string[]; missingPaths: string[] } {
  const files = new Set<string>()
  const missingPaths: string[] = []

  for (const syncPath of syncPaths) {
    const fullPath = join(rootDir, syncPath)
    if (!existsSync(fullPath)) {
      missingPaths.push(syncPath)
      continue
    }
    const stat = statSync(fullPath)
    if (stat.isDirectory()) {
      collectDirectoryFiles(rootDir, fullPath, files)
    } else {
      files.add(toPosixRelative(rootDir, fullPath))
    }
  }

  return { files: [...files].sort(), missingPaths }
}

function collectDirectoryFiles(rootDir: string, dir: string, files: Set<string>): void {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = join(dir, entry.name)
    const stat = statSync(fullPath)
    if (stat.isDirectory()) {
      collectDirectoryFiles(rootDir, fullPath, files)
    } else {
      files.add(toPosixRelative(rootDir, fullPath))
    }
  }
}

function toPosixRelative(rootDir: string, fullPath: string): string {
  return relative(rootDir, fullPath).split(sep).join("/")
}

export function writeInitialSyncManifest(rootDir: string): void {
  const settingsPath = join(rootDir, ".workbench", "settings.yml")
  const syncPaths = readSyncPaths(settingsPath) ?? []
  const { files } = collectManagedFiles(rootDir, syncPaths)
  const entries: Record<string, string> = {}
  for (const file of files) {
    entries[file] = hashFile(join(rootDir, file))
  }
  writeSyncManifest(rootDir, entries)
}
