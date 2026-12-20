export type AuthKind = "api-key"

export interface ServiceDefinition {
  name: string
  displayName: string
  envVar: string
  authKind: AuthKind
  credentialField: "apiKey"
}

export const TYPESAFE_SERVICE: ServiceDefinition = {
  name: "typesafe",
  displayName: "TypeSafe",
  envVar: "TYPESAFE_API_KEY",
  authKind: "api-key",
  credentialField: "apiKey",
}

export const SERVICES: readonly ServiceDefinition[] = [TYPESAFE_SERVICE]

export function findService(name: string): ServiceDefinition | undefined {
  const normalized = name.trim().toLowerCase()
  return SERVICES.find((service) => service.name === normalized)
}

export function listServices(): readonly ServiceDefinition[] {
  return SERVICES
}
