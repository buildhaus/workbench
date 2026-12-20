import { spawnSync } from "node:child_process"
import { randomBytes } from "node:crypto"
import {
  chmodSync,
  mkdirSync,
  readFileSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "node:fs"
import { homedir, userInfo } from "node:os"
import { basename, dirname, join } from "node:path"

export const CREDENTIALS_VERSION = 1 as const
export const CREDENTIALS_DIR_NAME = ".config/workbench"
export const CREDENTIALS_FILE_NAME = "credentials.json"
export const DIR_MODE = 0o700
export const FILE_MODE = 0o600
export const PERMISSION_MASK = 0o077

const WINDOWS_PLATFORM = "win32"
const API_KEY_FIELD = "apiKey"

export interface StoredServiceCredential {
  apiKey: string
}

export interface CredentialsFile {
  version: typeof CREDENTIALS_VERSION
  services: Record<string, StoredServiceCredential>
}

export class CredentialStoreError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "CredentialStoreError"
  }
}

export function credentialsPath(homeDir: string = homedir()): string {
  return join(homeDir, CREDENTIALS_DIR_NAME, CREDENTIALS_FILE_NAME)
}

export function readCredentials(path: string, platform: NodeJS.Platform = process.platform): CredentialsFile {
  let raw: string
  try {
    raw = readFileSync(path, "utf-8")
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return { version: CREDENTIALS_VERSION, services: {} }
    }
    throw new CredentialStoreError(`Cannot read credentials file ${path}: ${(error as Error).message}`)
  }

  if (platform !== WINDOWS_PLATFORM) {
    rejectLoosePermissions(path)
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    throw new CredentialStoreError(`Credentials file ${path} is not valid JSON. Fix or remove it.`)
  }
  return validateCredentials(parsed, path)
}

export function getCredential(
  path: string,
  serviceName: string,
  platform: NodeJS.Platform = process.platform
): StoredServiceCredential | undefined {
  const credentials = readCredentials(path, platform)
  if (!Object.hasOwn(credentials.services, serviceName)) {
    return undefined
  }
  return { apiKey: credentials.services[serviceName].apiKey }
}

export function saveCredential(
  path: string,
  serviceName: string,
  credential: StoredServiceCredential,
  platform: NodeJS.Platform = process.platform
): { created: boolean } {
  if (!isNonEmptyTrimmedString(serviceName)) {
    throw new CredentialStoreError("Cannot save credential: service name must be a non-empty trimmed string.")
  }
  if (!isNonEmptyTrimmedString(credential.apiKey)) {
    throw new CredentialStoreError(
      `Cannot save credential for service "${serviceName}": apiKey must be a non-empty trimmed string.`
    )
  }

  const existing = readCredentials(path, platform)
  const existed = Object.hasOwn(existing.services, serviceName)
  const services: Record<string, StoredServiceCredential> = {
    ...existing.services,
    [serviceName]: { apiKey: credential.apiKey },
  }
  writeCredentials(path, { version: CREDENTIALS_VERSION, services }, platform)
  return { created: !existed }
}

export function removeCredential(
  path: string,
  serviceName: string,
  platform: NodeJS.Platform = process.platform
): boolean {
  const credentials = readCredentials(path, platform)
  if (!Object.hasOwn(credentials.services, serviceName)) {
    return false
  }

  const services = { ...credentials.services }
  delete services[serviceName]

  if (Object.keys(services).length === 0) {
    try {
      unlinkSync(path)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        throw new CredentialStoreError(`Cannot delete credentials file ${path}: ${(error as Error).message}`)
      }
    }
    return true
  }

  writeCredentials(path, { version: CREDENTIALS_VERSION, services }, platform)
  return true
}

function validateCredentials(data: unknown, path: string): CredentialsFile {
  if (!isPlainObject(data)) {
    throw invalidFormat(path)
  }
  const topLevelKeys = Object.keys(data)
  if (
    topLevelKeys.length !== 2 ||
    !topLevelKeys.includes("version") ||
    !topLevelKeys.includes("services")
  ) {
    throw invalidFormat(path)
  }
  if (data.version !== CREDENTIALS_VERSION) {
    throw new CredentialStoreError(
      `Credentials file ${path} has an unsupported version. Expected version ${CREDENTIALS_VERSION}.`
    )
  }
  if (!isPlainObject(data.services)) {
    throw invalidFormat(path)
  }

  const services: Record<string, StoredServiceCredential> = {}
  for (const [name, entry] of Object.entries(data.services)) {
    if (!isNonEmptyTrimmedString(name) || !isPlainObject(entry)) {
      throw invalidFormat(path)
    }
    if (Object.keys(entry).some((key) => key !== API_KEY_FIELD)) {
      throw invalidFormat(path)
    }
    const apiKey = entry[API_KEY_FIELD]
    if (!isNonEmptyTrimmedString(apiKey)) {
      throw invalidFormat(path)
    }
    services[name] = { apiKey }
  }
  return { version: CREDENTIALS_VERSION, services }
}

function writeCredentials(path: string, data: CredentialsFile, platform: NodeJS.Platform): void {
  const directory = dirname(path)
  try {
    mkdirSync(directory, { recursive: true, mode: DIR_MODE })
    if (platform !== WINDOWS_PLATFORM) {
      chmodSync(directory, DIR_MODE)
    }
  } catch (error) {
    throw new CredentialStoreError(`Cannot create credentials directory ${directory}: ${(error as Error).message}`)
  }

  const tempPath = join(directory, `${basename(path)}.${process.pid}.${randomBytes(6).toString("hex")}.tmp`)
  try {
    writeFileSync(tempPath, `${JSON.stringify(data, null, 2)}\n`, { mode: FILE_MODE })
    chmodSync(tempPath, FILE_MODE)
    renameSync(tempPath, path)
    if (platform !== WINDOWS_PLATFORM) {
      chmodSync(path, FILE_MODE)
    }
  } catch (error) {
    removeIfExists(tempPath)
    throw new CredentialStoreError(`Cannot write credentials file ${path}: ${(error as Error).message}`)
  }

  if (platform === WINDOWS_PLATFORM) {
    applyUserOnlyAcl(path)
  }
}

function rejectLoosePermissions(path: string): void {
  const mode = statSync(path).mode
  if ((mode & PERMISSION_MASK) !== 0) {
    throw new CredentialStoreError(
      `Credentials file ${path} has overly permissive permissions. Restrict it with: chmod 600 ${path}`
    )
  }
}

function applyUserOnlyAcl(path: string): void {
  try {
    spawnSync("icacls", [path, "/inheritance:r", "/grant:r", `${userInfo().username}:F`], { stdio: "ignore" })
  } catch {
    // Best-effort ACL restriction; failure does not block credential storage.
  }
}

function removeIfExists(path: string): void {
  try {
    unlinkSync(path)
  } catch {
    // Best-effort cleanup of the temp file.
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function isNonEmptyTrimmedString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.trim() === value
}

function invalidFormat(path: string): CredentialStoreError {
  return new CredentialStoreError(
    `Credentials file ${path} has an unexpected format. Expected {"version": ${CREDENTIALS_VERSION}, "services": { "<name>": { "${API_KEY_FIELD}": "..." } }}.`
  )
}
