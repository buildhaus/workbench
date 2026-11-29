import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const MODULE_DIR = dirname(fileURLToPath(import.meta.url))
const PACKAGE_JSON_PATH = join(MODULE_DIR, "..", "package.json")

export function readPackageVersion(): string {
  const { version } = JSON.parse(readFileSync(PACKAGE_JSON_PATH, "utf-8")) as { version: string }
  return version
}
