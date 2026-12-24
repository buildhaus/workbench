import { DEFAULT_PM, PM_BACKENDS, type ProjectManagement } from "../utils/config.ts"

export const setupFlags = {
  org: {
    type: "string",
    description: "GitHub organization name",
  },
  "code-repository": {
    type: "string",
    multiple: true,
    default: [],
    description: "Code repository URL (can be repeated)",
  },
  "resource-repository": {
    type: "string",
    multiple: true,
    default: [],
    description: "Resource repository URL (can be repeated)",
  },
  "code-branch": {
    type: "string",
    default: "main",
    description: "Branch for all code repositories",
  },
  "resource-branch": {
    type: "string",
    default: "main",
    description: "Branch for all resource repositories",
  },
  pm: {
    type: "string",
    default: DEFAULT_PM,
    choices: PM_BACKENDS,
    description: "Project management backend",
  },
  tui: {
    type: "boolean",
    default: true,
    description: "Run interactively (use --no-tui for non-interactive mode)",
  },
} as const

export interface SetupFlagValues {
  org?: string
  "code-repository": readonly string[]
  "resource-repository": readonly string[]
  "code-branch": string
  "resource-branch": string
  pm: string
  tui: boolean
}

export interface SetupOptions {
  org?: string
  codeRepositories: readonly string[]
  resourceRepositories: readonly string[]
  codeBranch: string
  resourceBranch: string
  pm: ProjectManagement
  tui: boolean
}

export function toSetupOptions(flags: SetupFlagValues): SetupOptions {
  return {
    org: flags.org,
    codeRepositories: flags["code-repository"],
    resourceRepositories: flags["resource-repository"],
    codeBranch: flags["code-branch"],
    resourceBranch: flags["resource-branch"],
    // Validated against PM_BACKENDS by the flag's choices.
    pm: flags.pm as ProjectManagement,
    tui: flags.tui,
  }
}
