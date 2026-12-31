import { dump, load } from "js-yaml"
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "fs"
import type { Repo } from "../screens/repoSelect.ts"

export interface WorkbenchConfig {
  source?: {
    repository: string   // e.g., "buildhaus/workbench"
    branch: string       // e.g., "main" or a release tag
  }
  github: { org: string }
  codes: Array<Record<string, { url: string; branch: string }>>
  resources: Array<Record<string, { url: string; branch: string }>>
}

export function readConfig(): WorkbenchConfig {
  const raw = readFileSync(".workbench/config.yaml", "utf-8")
  return load(raw) as WorkbenchConfig
}

export function writeSourceConfig(repository: string, branch: string): void {
  mkdirSync(".workbench", { recursive: true })
  let existing: Partial<WorkbenchConfig> = {}
  if (existsSync(".workbench/config.yaml")) {
    existing = load(readFileSync(".workbench/config.yaml", "utf-8")) as Partial<WorkbenchConfig>
  }
  const config = { ...existing, source: { repository, branch } }
  writeFileSync(".workbench/config.yaml", dump(config))
}

export function writeConfig(
  org: string,
  codeRepos: Repo[],
  resourceRepos: Repo[],
  branches: Map<string, string>
): void {
  // Preserve source info if config already exists
  let existingSource: WorkbenchConfig["source"] | undefined
  if (existsSync(".workbench/config.yaml")) {
    const existing = load(readFileSync(".workbench/config.yaml", "utf-8")) as Partial<WorkbenchConfig>
    existingSource = existing.source
  }

  const config: WorkbenchConfig = {
    source: existingSource ?? { repository: "", branch: "" },
    github: { org },
    codes: codeRepos.map((r) => ({
      [r.name]: { url: r.url, branch: branches.get(r.name) ?? r.defaultBranch },
    })),
    resources: resourceRepos.map((r) => ({
      [r.name]: { url: r.url, branch: branches.get(r.name) ?? r.defaultBranch },
    })),
  }

  mkdirSync(".workbench", { recursive: true })
  writeFileSync(".workbench/config.yaml", dump(config))
}

export const PM_BACKENDS = ["github-issues", "linear", "clickup", "jira"] as const

export type ProjectManagement = (typeof PM_BACKENDS)[number]

export const DEFAULT_PM: ProjectManagement = "github-issues"

export function isProjectManagement(value: string): value is ProjectManagement {
  return (PM_BACKENDS as readonly string[]).includes(value)
}

export const DOCUMENTATION_STEP_AGENT = "documenter"

const DOCUMENTATION_ONLY_CONDITION =
  "the issue requires code, configuration, workflow or script changes, not documentation only"

/** Mirrors the Default Flow block in .workbench/workflow/skills/implement/SKILL.md; workflow.test.ts catches drift. */
const DEFAULT_WORKFLOW = {
  max_review_rounds: 2,
  log_review_documents: true,
  judge: "none",
  steps: [
    { name: "ticket", agent: "ticketer", enabled: true, manual_review: false, status: "open" },
    { name: "research", agent: "researcher", enabled: true, manual_review: false, status: "researched" },
    { name: "plan", agent: "planner", enabled: true, manual_review: false, status: "planned" },
    { name: "prepare", agent: "preparer", enabled: true, manual_review: false, status: null },
    {
      name: "execute",
      agent: "executer",
      enabled: true,
      manual_review: false,
      status: "implemented",
      review: { agent: "reviewer", rubric: "code", status: "reviewed" },
    },
    { name: "commit", agent: "committer", enabled: true, manual_review: false, status: null },
    { name: "submit", agent: "submitter", enabled: true, manual_review: true, status: null },
  ],
}

/** Merge a backend selection into an existing settings document, preserving every other key and its order. */
export function serializeSettings(existingYaml: string | null, pm: ProjectManagement): string {
  const existing = parseSettings(existingYaml)
  if (existing === null) {
    return dump({ project_management: pm, workflow: DEFAULT_WORKFLOW })
  }
  return dump({ ...existing, project_management: pm })
}

export function writeSettings(pm: ProjectManagement): void {
  const path = ".workbench/settings.yml"
  const existing = existsSync(path) ? readFileSync(path, "utf-8") : null
  writeFileSync(path, serializeSettings(existing, pm))
}

/** Remove the documentation step and the documentation-only execute condition from an existing settings document, preserving every other key, step and their order. */
export function removeDocumentationStep(existingYaml: string): string {
  const existing = parseSettings(existingYaml)
  if (existing === null) {
    return existingYaml
  }
  const workflow = existing.workflow
  if (!isMapping(workflow) || !Array.isArray(workflow.steps)) {
    return existingYaml
  }
  const steps = workflow.steps as unknown[]
  const hasDocumentationStep = steps.some(isDocumentationStep)
  const hasDocumentationCondition = steps.some(isDocumentationConditionStep)
  if (!hasDocumentationStep && !hasDocumentationCondition) {
    return existingYaml
  }
  return dump({
    ...existing,
    workflow: {
      ...workflow,
      steps: steps
        .filter((step) => !isDocumentationStep(step))
        .map(withoutDocumentationCondition),
    },
  })
}

function isDocumentationStep(step: unknown): boolean {
  return isMapping(step) && step.agent === DOCUMENTATION_STEP_AGENT
}

function isDocumentationConditionStep(step: unknown): step is Record<string, unknown> {
  return isMapping(step) && step.agent === "executer" && isDocumentationCondition(step.condition)
}

function isDocumentationCondition(value: unknown): boolean {
  return typeof value === "string" && value.trim() === DOCUMENTATION_ONLY_CONDITION
}

function withoutDocumentationCondition(step: unknown): unknown {
  if (!isDocumentationConditionStep(step)) {
    return step
  }
  const { condition: _condition, ...rest } = step
  return rest
}

function parseSettings(existingYaml: string | null): Record<string, unknown> | null {
  if (!existingYaml || existingYaml.trim() === "") {
    return null
  }
  const parsed = load(existingYaml)
  if (!isMapping(parsed)) {
    throw new Error("Invalid .workbench/settings.yml: expected a YAML mapping")
  }
  return parsed
}

function isMapping(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

export function isWorkbenchConfigured(configPath = ".workbench/config.yaml"): boolean {
  if (!existsSync(configPath)) return false
  let parsed: unknown
  try {
    parsed = load(readFileSync(configPath, "utf-8"))
  } catch {
    return true
  }
  if (!isMapping(parsed)) return true
  return "github" in parsed || "codes" in parsed || "resources" in parsed
}

export function readSyncPaths(settingsPath: string): string[] | undefined {
  if (!existsSync(settingsPath)) return undefined
  const parsed = load(readFileSync(settingsPath, "utf-8"))
  if (!isMapping(parsed)) {
    throw new Error("Invalid .workbench/settings.yml: expected a YAML mapping")
  }
  const sync = parsed.sync
  if (!isMapping(sync) || !Array.isArray(sync.paths)) return undefined
  const paths = sync.paths
  if (!paths.every((path): path is string => typeof path === "string")) return undefined
  return paths
}

export function readLocalProjectManagement(settingsPath = ".workbench/settings.yml"): ProjectManagement {
  if (!existsSync(settingsPath)) return DEFAULT_PM
  let parsed: unknown
  try {
    parsed = load(readFileSync(settingsPath, "utf-8"))
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error)
    throw new Error(`Failed to read .workbench/settings.yml: ${reason}`)
  }
  if (!isMapping(parsed)) {
    throw new Error("Failed to read .workbench/settings.yml: expected a YAML mapping")
  }
  const pm = parsed.project_management
  if (typeof pm !== "string" || !isProjectManagement(pm)) return DEFAULT_PM
  return pm
}
