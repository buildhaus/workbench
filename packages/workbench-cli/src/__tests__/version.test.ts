import { describe, expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { readPackageVersion } from "../version.ts"

const PACKAGE_JSON = join(import.meta.dir, "..", "..", "package.json")

describe("readPackageVersion", () => {
  test("reads the version from the package manifest", () => {
    const { version } = JSON.parse(readFileSync(PACKAGE_JSON, "utf-8"))
    expect(readPackageVersion()).toBe(version)
  })
})
