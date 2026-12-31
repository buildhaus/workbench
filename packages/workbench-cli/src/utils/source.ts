import { readPackageVersion } from "../version.ts"

export const OFFICIAL_REPOSITORY = "buildhaus/workbench"
export const OFFICIAL_CLONE_URL = "https://github.com/buildhaus/workbench.git"

export function releaseTag(version: string = readPackageVersion()): string {
  return `v${version}`
}

export function missingReleaseTagMessage(tag: string): string {
  return `Release tag ${tag} not found in ${OFFICIAL_REPOSITORY}. This CLI version has no matching release.`
}

export function cloneUrlForSource(source: string): string {
  const trimmed = source.trim()
  if (trimmed.includes("://") || /^[^@\s]+@[^:\s]+:.+/.test(trimmed)) return trimmed
  const repository = trimmed.replace(/\/+$/, "").replace(/\.git$/i, "")
  return `https://github.com/${repository}.git`
}

export function isOfficialSource(source: string): boolean {
  return normaliseGitHubRepository(source) === OFFICIAL_REPOSITORY
}

function normaliseGitHubRepository(source: string): string | null {
  let cleaned = source.trim().replace(/\/+$/, "")
  if (cleaned.endsWith(".git")) {
    cleaned = cleaned.slice(0, -4)
  }
  if (cleaned.length === 0) return null

  const scp = /^git@github\.com:(.+)$/i.exec(cleaned)
  if (scp) return scp[1].replace(/^\/+/, "").toLowerCase()

  if (cleaned.includes("://")) {
    let url: URL
    try {
      url = new URL(cleaned)
    } catch {
      return null
    }
    if (url.hostname.toLowerCase() !== "github.com") return null
    return url.pathname.replace(/^\/+/, "").toLowerCase()
  }

  return cleaned.toLowerCase()
}
