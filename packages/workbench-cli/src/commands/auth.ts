import { CrustError, defineCommand, type CrustCommandContext } from "crustjs"
import { INTERACTIVE_TTY_ERROR, promptSecret, promptSelection, type ServiceChoice } from "../auth/prompt.ts"
import { listServices, type ServiceDefinition } from "../auth/registry.ts"
import {
  credentialsPath,
  readCredentials,
  removeCredential,
  saveCredential,
} from "../auth/store.ts"

export const EXIT_CODES = { ok: 0, error: 1 } as const

const LOGIN_SUBCOMMAND = "login"
const LOGOUT_SUBCOMMAND = "logout"
const STATUS_SUBCOMMAND = "status"
const AUTHENTICATED_STATUS = "Authenticated"
const UNAUTHENTICATED_STATUS = "Not authenticated"
const STORED_CREDENTIALS_SOURCE = "Stored credentials"
const NO_SOURCE = "-"
const STATUS_COLUMNS = ["SERVICE", "STATUS", "SOURCE"] as const
const LOGIN_HINT_MESSAGE = "Run `workbench auth login <service>` to authenticate."
const LOGIN_SELECTION_MESSAGE = "Select a service to log in to:"
const LOGOUT_SELECTION_MESSAGE = "Select a stored service to log out:"
const NO_STORED_CREDENTIALS_MESSAGE = "No stored credentials to remove."
const LOGIN_CANCELLED_MESSAGE = "Login cancelled. No credentials were saved."
const LOGOUT_CANCELLED_MESSAGE = "Logout cancelled."
const EMPTY_API_KEY_MESSAGE = "API key cannot be empty."
const SERVICE_ARG_DESCRIPTION = "Service name (case-insensitive); omit to pick from a list"
const CREDENTIALS_LOCATION_NOTE =
  "Credentials are stored in ~/.config/workbench/credentials.json (directory 0700, file 0600)."
const WINDOWS_CREDENTIALS_NOTE =
  "On Windows, credentials are stored in %USERPROFILE%\\.config\\workbench\\credentials.json with a user-only ACL."

export type AuthSubcommand = "login" | "logout"

export interface AuthDeps {
  credentialsPath: string
  platform: NodeJS.Platform
  env: Record<string, string | undefined>
  listServices: () => readonly ServiceDefinition[]
  isStdinTTY: () => boolean
  promptSecret: (message: string) => Promise<string | null>
  selectService: (message: string, services: readonly ServiceChoice[]) => Promise<ServiceChoice | null>
  log: (message: string) => void
  error: (message: string) => void
}

function createDefaultDeps(
  ctx: Pick<CrustCommandContext, "stdin" | "stdout" | "stderr">,
  overrides: Partial<AuthDeps>
): AuthDeps {
  return {
    credentialsPath: credentialsPath(),
    platform: process.platform,
    env: process.env,
    listServices,
    isStdinTTY: () => Boolean(ctx.stdin.isTTY),
    promptSecret: (message) => promptSecret(message, process.stdin, process.stdout),
    selectService: (message, services) => promptSelection(message, services, process.stdin, process.stdout),
    log: (message) => ctx.stdout(message),
    error: (message) => ctx.stderr(message),
    ...overrides,
  }
}

export function createAuthCommands(overrides: Partial<AuthDeps> = {}) {
  return defineCommand(
    "auth",
    {
      description: "Store credentials for external services",
      sections: [
        { title: "SERVICES", body: servicesHelp((overrides.listServices ?? listServices)()), literal: true },
        {
          title: "NOTES",
          body: [
            "Service names are case-insensitive. On login and logout, omit <service> to pick from a numbered list.",
            CREDENTIALS_LOCATION_NOTE,
            WINDOWS_CREDENTIALS_NOTE,
          ].join("\n"),
        },
      ],
    },
    (command) =>
      command.add(
        createAuthServiceCommand(
          LOGIN_SUBCOMMAND,
          {
            description: "Store credentials for a service",
            sections: [
              {
                title: "NOTES",
                body: [
                  "Service names are case-insensitive. Omit <service> to choose from all available services.",
                  "The secret is entered with masked input and saved immediately; no remote validation is performed.",
                  CREDENTIALS_LOCATION_NOTE,
                ].join("\n"),
              },
            ],
          },
          runLogin,
          overrides
        ),
        createAuthServiceCommand(
          LOGOUT_SUBCOMMAND,
          {
            description: "Remove stored credentials for a service",
            sections: [
              {
                title: "NOTES",
                body: [
                  "Service names are case-insensitive. Omit <service> to choose from currently stored services.",
                  "If no credentials are stored, nothing is removed.",
                ].join("\n"),
              },
            ],
          },
          runLogout,
          overrides
        ),
        createAuthStatusCommand(overrides)
      )
  )
}

function createAuthStatusCommand(overrides: Partial<AuthDeps>) {
  return defineCommand(
    STATUS_SUBCOMMAND,
    {
      description: "Show which services are authenticated",
      sections: [
        {
          title: "NOTES",
          body: [
            "Lists every supported service and where its credential comes from.",
            "The environment variable overrides the stored credential; empty or whitespace-only values are ignored.",
            "API keys are never printed. The credentials file is always read and validated.",
          ].join("\n"),
        },
      ],
    },
    (command) =>
      command.action(async (ctx) => {
        const deps = createDefaultDeps(ctx, overrides)
        const code = runStatus(deps)
        if (code !== EXIT_CODES.ok) {
          ctx.exitCode(code)
        }
      })
  )
}

function createAuthServiceCommand(
  name: AuthSubcommand,
  config: { description: string; sections: Array<{ title: string; body: string }> },
  run: (serviceName: string | undefined, deps: AuthDeps) => Promise<number>,
  overrides: Partial<AuthDeps>
) {
  return defineCommand(name, config, (command) =>
    command
      .args({ name: "service", type: "string", description: SERVICE_ARG_DESCRIPTION })
      .action(async (ctx) => {
        const deps = createDefaultDeps(ctx, overrides)
        const code = await run(ctx.args.service, deps)
        if (code !== EXIT_CODES.ok) {
          ctx.exitCode(code)
        }
      })
  )
}

function servicesHelp(services: readonly ServiceDefinition[]): string {
  return services
    .map(
      (service) =>
        `  ${service.name} (${service.displayName})  ${service.authKind}; ${service.envVar} overrides stored credentials`
    )
    .join("\n")
}

async function runLogin(serviceName: string | undefined, deps: AuthDeps): Promise<number> {
  const namedService =
    serviceName === undefined ? undefined : resolveNamedService(serviceName, deps.listServices())
  if (!deps.isStdinTTY()) {
    throw new Error(INTERACTIVE_TTY_ERROR)
  }

  const service = namedService ?? (await deps.selectService(LOGIN_SELECTION_MESSAGE, deps.listServices()))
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
    const service = resolveNamedService(serviceName, deps.listServices())
    return logoutService(service.name, service.displayName, deps)
  }

  const credentials = readCredentials(deps.credentialsPath, deps.platform)
  const storedServices = storedServiceChoices(credentials.services, deps.listServices())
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

function runStatus(deps: AuthDeps): number {
  // Always read and validate the store first so malformed files or loose
  // permissions fail the command even when an environment variable is set.
  const credentials = readCredentials(deps.credentialsPath, deps.platform)

  const services = deps.listServices().map((service) => ({
    service,
    source: credentialSource(service, deps.env, credentials.services),
  }))
  const rows = services.map(({ service, source }) => [
    service.displayName,
    source ? AUTHENTICATED_STATUS : UNAUTHENTICATED_STATUS,
    source ?? NO_SOURCE,
  ])

  for (const line of formatStatusTable(rows)) {
    deps.log(line)
  }
  if (services.some(({ source }) => source === undefined)) {
    deps.log("")
    deps.log(LOGIN_HINT_MESSAGE)
  }
  return EXIT_CODES.ok
}

function credentialSource(
  service: ServiceDefinition,
  env: AuthDeps["env"],
  storedServices: Record<string, unknown>
): string | undefined {
  if (env[service.envVar]?.trim()) {
    return service.envVar
  }
  if (Object.hasOwn(storedServices, service.name)) {
    return STORED_CREDENTIALS_SOURCE
  }
  return undefined
}

function formatStatusTable(rows: ReadonlyArray<readonly string[]>): string[] {
  const widths = STATUS_COLUMNS.map((header, index) =>
    Math.max(header.length, ...rows.map((row) => row[index]?.length ?? 0))
  )
  const formatRow = (cells: readonly string[]) =>
    cells
      .map((cell, index) => cell.padEnd(widths[index] ?? 0))
      .join("  ")
      .trimEnd()
  return [formatRow(STATUS_COLUMNS), ...rows.map((row) => formatRow(row))]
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

function storedServiceChoices(
  services: Record<string, unknown>,
  serviceDefinitions: readonly ServiceDefinition[]
): ServiceChoice[] {
  return Object.keys(services).map((name) => ({
    name,
    displayName: findServiceInList(name, serviceDefinitions)?.displayName ?? name,
  }))
}

function resolveNamedService(name: string, serviceDefinitions: readonly ServiceDefinition[]): ServiceDefinition {
  const service = findServiceInList(name, serviceDefinitions)
  if (!service) {
    const available = serviceDefinitions
      .map((candidate) => `${candidate.displayName} (${candidate.name})`)
      .join(", ")
    throw new CrustError("VALIDATION", `Unknown service "${name}". Available services: ${available}`)
  }
  return service
}

function findServiceInList(
  name: string,
  serviceDefinitions: readonly ServiceDefinition[]
): ServiceDefinition | undefined {
  const normalized = name.trim().toLowerCase()
  return serviceDefinitions.find((service) => service.name === normalized)
}
