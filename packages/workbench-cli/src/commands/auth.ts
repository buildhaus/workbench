import { parseArgs } from "node:util"
import { CliArgsError, isParseArgsError } from "../args.ts"
import { INTERACTIVE_TTY_ERROR, promptSecret, promptSelection, type ServiceChoice } from "../auth/prompt.ts"
import { findService, listServices, type ServiceDefinition } from "../auth/registry.ts"
import {
  credentialsPath,
  readCredentials,
  removeCredential,
  saveCredential,
} from "../auth/store.ts"

export const EXIT_CODES = { ok: 0, error: 1 } as const
export const AUTH_ARGUMENT_HINT = "Run `workbench auth --help` for usage."

const LOGIN_SUBCOMMAND = "login"
const LOGOUT_SUBCOMMAND = "logout"
const LOGIN_SELECTION_MESSAGE = "Select a service to log in to:"
const LOGOUT_SELECTION_MESSAGE = "Select a stored service to log out:"
const NO_STORED_CREDENTIALS_MESSAGE = "No stored credentials to remove."
const LOGIN_CANCELLED_MESSAGE = "Login cancelled. No credentials were saved."
const LOGOUT_CANCELLED_MESSAGE = "Logout cancelled."
const EMPTY_API_KEY_MESSAGE = "API key cannot be empty."

export type AuthSubcommand = "login" | "logout"

export interface AuthArgs {
  help: boolean
  noSubcommand: boolean
  subcommand?: AuthSubcommand
  service?: string
}

export interface AuthDeps {
  credentialsPath: string
  platform: NodeJS.Platform
  isStdinTTY: () => boolean
  promptSecret: (message: string) => Promise<string | null>
  selectService: (message: string, services: readonly ServiceChoice[]) => Promise<ServiceChoice | null>
  log: (message: string) => void
  error: (message: string) => void
}

const defaultLog = (message: string): void => console.log(message)
const defaultError = (message: string): void => console.error(message)

const DEFAULT_DEPS: AuthDeps = {
  credentialsPath: credentialsPath(),
  platform: process.platform,
  isStdinTTY: () => Boolean(process.stdin.isTTY),
  promptSecret: (message) => promptSecret(message, process.stdin, process.stdout),
  selectService: (message, services) => promptSelection(message, services, process.stdin, process.stdout),
  log: defaultLog,
  error: defaultError,
}

export function parseAuthArgs(argv: string[]): AuthArgs {
  let parsed
  try {
    parsed = parseArgs({
      options: {
        help: { type: "boolean", default: false, short: "h" },
      },
      args: argv,
      strict: true,
      allowPositionals: true,
    })
  } catch (error) {
    if (isParseArgsError(error)) {
      throw new CliArgsError(error.message)
    }
    throw error
  }

  const [subcommand, ...positionals] = parsed.positionals
  const help = parsed.values.help as boolean
  if (subcommand === undefined) {
    return { help, noSubcommand: !help }
  }
  if (subcommand !== LOGIN_SUBCOMMAND && subcommand !== LOGOUT_SUBCOMMAND) {
    throw new CliArgsError(`Unknown auth subcommand '${subcommand}'`)
  }
  if (help) {
    return { help: true, noSubcommand: false, subcommand }
  }
  if (positionals.length > 1) {
    throw new CliArgsError(`Unexpected argument '${positionals[1]}'`)
  }
  return { help: false, noSubcommand: false, subcommand, service: positionals[0] }
}

export async function runAuthCommand(argv: string[], overrides: Partial<AuthDeps> = {}): Promise<number> {
  const deps: AuthDeps = { ...DEFAULT_DEPS, ...overrides }
  try {
    const args = parseAuthArgs(argv)
    if (args.help) {
      printSubcommandHelp(args.subcommand, deps.log)
      return EXIT_CODES.ok
    }
    if (args.noSubcommand) {
      printAuthHelp(deps.log)
      return EXIT_CODES.error
    }
    if (args.subcommand === LOGIN_SUBCOMMAND) {
      return await runLogin(args.service, deps)
    }
    return await runLogout(args.service, deps)
  } catch (error) {
    const hint = error instanceof CliArgsError ? `\n${AUTH_ARGUMENT_HINT}` : ""
    deps.error(`error: ${(error as Error).message}${hint}`)
    return EXIT_CODES.error
  }
}

async function runLogin(serviceName: string | undefined, deps: AuthDeps): Promise<number> {
  const namedService = serviceName === undefined ? undefined : resolveNamedService(serviceName)
  if (!deps.isStdinTTY()) {
    throw new Error(INTERACTIVE_TTY_ERROR)
  }

  const service = namedService ?? (await deps.selectService(LOGIN_SELECTION_MESSAGE, listServices()))
  if (!service) {
    deps.error(LOGIN_CANCELLED_MESSAGE)
    return EXIT_CODES.error
  }

  // Validate any existing credential file before prompting so store errors fail early.
  readCredentials(deps.credentialsPath, deps.platform)

  const apiKey = await deps.promptSecret(`API key for ${service.displayName}: `)
  if (apiKey === null) {
    deps.error(LOGIN_CANCELLED_MESSAGE)
    return EXIT_CODES.error
  }
  const trimmedKey = apiKey.trim()
  if (!trimmedKey) {
    deps.error(EMPTY_API_KEY_MESSAGE)
    return EXIT_CODES.error
  }

  const { created } = saveCredential(deps.credentialsPath, service.name, { apiKey: trimmedKey }, deps.platform)
  deps.log(`${created ? "Saved" : "Updated"} credentials for ${service.displayName}`)
  return EXIT_CODES.ok
}

async function runLogout(serviceName: string | undefined, deps: AuthDeps): Promise<number> {
  if (serviceName !== undefined) {
    const service = resolveNamedService(serviceName)
    return logoutService(service.name, service.displayName, deps)
  }

  const credentials = readCredentials(deps.credentialsPath, deps.platform)
  const storedServices = storedServiceChoices(credentials.services)
  if (storedServices.length === 0) {
    deps.log(NO_STORED_CREDENTIALS_MESSAGE)
    return EXIT_CODES.ok
  }
  if (!deps.isStdinTTY()) {
    throw new Error(INTERACTIVE_TTY_ERROR)
  }

  const selected = await deps.selectService(LOGOUT_SELECTION_MESSAGE, storedServices)
  if (!selected) {
    deps.error(LOGOUT_CANCELLED_MESSAGE)
    return EXIT_CODES.error
  }
  return logoutService(selected.name, selected.displayName, deps)
}

function logoutService(serviceName: string, displayName: string, deps: AuthDeps): number {
  const removed = removeCredential(deps.credentialsPath, serviceName, deps.platform)
  if (removed) {
    deps.log(`Credentials removed for ${displayName}`)
  } else {
    deps.log(`No credentials stored for ${displayName}.`)
  }
  return EXIT_CODES.ok
}

function storedServiceChoices(services: Record<string, unknown>): ServiceChoice[] {
  return Object.keys(services).map((name) => ({
    name,
    displayName: findService(name)?.displayName ?? name,
  }))
}

function resolveNamedService(name: string): ServiceDefinition {
  const service = findService(name)
  if (!service) {
    const available = listServices()
      .map((candidate) => `${candidate.displayName} (${candidate.name})`)
      .join(", ")
    throw new Error(`Unknown service "${name}". Available services: ${available}`)
  }
  return service
}

function printSubcommandHelp(subcommand: AuthSubcommand | undefined, log: (message: string) => void): void {
  if (subcommand === LOGIN_SUBCOMMAND) {
    printAuthLoginHelp(log)
  } else if (subcommand === LOGOUT_SUBCOMMAND) {
    printAuthLogoutHelp(log)
  } else {
    printAuthHelp(log)
  }
}

export function printAuthHelp(log: (message: string) => void = defaultLog): void {
  const services = listServices()
    .map(
      (service) =>
        `  ${service.name} (${service.displayName})  ${service.authKind}; ${service.envVar} overrides stored credentials`
    )
    .join("\n")
  log(`workbench auth - Store credentials for external services

USAGE:
  workbench auth login [<service>]
  workbench auth logout [<service>]
  workbench auth --help

SUBCOMMANDS:
  login [<service>]   Store credentials for a service
  logout [<service>]  Remove stored credentials for a service

SERVICES:
${services}

Service names are case-insensitive. Omit <service> to pick from a numbered list.
Credentials are stored in ~/.config/workbench/credentials.json (directory 0700, file 0600).
On Windows, credentials are stored in %USERPROFILE%\\.config\\workbench\\credentials.json with a user-only ACL.
`)
}

export function printAuthLoginHelp(log: (message: string) => void = defaultLog): void {
  log(`workbench auth login - Store credentials for a service

USAGE:
  workbench auth login [<service>]

Service names are case-insensitive. Omit <service> to choose from all available services.
The secret is entered with masked input and saved immediately; no remote validation is performed.
Credentials are stored in ~/.config/workbench/credentials.json (directory 0700, file 0600).
`)
}

export function printAuthLogoutHelp(log: (message: string) => void = defaultLog): void {
  log(`workbench auth logout - Remove stored credentials for a service

USAGE:
  workbench auth logout [<service>]

Service names are case-insensitive. Omit <service> to choose from currently stored services.
If no credentials are stored, nothing is removed.
`)
}
