import { describe, expect, test } from "bun:test"
import { SERVICES, TYPESAFE_SERVICE, findService, listServices } from "../auth/registry.ts"

describe("service registry", () => {
  test("registers TypeSafe with its metadata", () => {
    expect(TYPESAFE_SERVICE).toEqual({
      name: "typesafe",
      displayName: "TypeSafe",
      envVar: "TYPESAFE_API_KEY",
      authKind: "api-key",
      credentialField: "apiKey",
    })
  })

  test("finds services case-insensitively and trims input", () => {
    expect(findService("typesafe")).toBe(TYPESAFE_SERVICE)
    expect(findService("TypeSafe")).toBe(TYPESAFE_SERVICE)
    expect(findService("  TYPESAFE  ")).toBe(TYPESAFE_SERVICE)
  })

  test("returns undefined for unknown services", () => {
    expect(findService("unknown")).toBeUndefined()
    expect(findService("")).toBeUndefined()
  })

  test("lists registered services", () => {
    expect(listServices()).toContain(TYPESAFE_SERVICE)
    expect(SERVICES).toContain(TYPESAFE_SERVICE)
  })
})
