import { Crust } from "crustjs"
import { help, json, version } from "crustjs/extensions"
import { createInitCommand } from "./commands/initialise.ts"
import { createSetupCommand } from "./commands/setup.ts"
import { createSyncCommand } from "./commands/sync.ts"
import { createAuthCommands, type AuthDeps } from "./commands/auth.ts"
import { createJudgeCommand, type JudgeDeps } from "./commands/judge.ts"
import { readPackageVersion } from "./version.ts"

export interface AppOverrides {
  auth?: Partial<AuthDeps>
  judge?: Partial<JudgeDeps>
}

export function buildApp(overrides: AppOverrides = {}) {
  const packageVersion = readPackageVersion()
  return new Crust("workbench", {
    description: "Initialize a development workbench",
    version: packageVersion,
    examples: [
      "workbench init",
      "workbench setup",
      "workbench sync",
      "workbench auth login typesafe",
      "workbench judge --rubric plan --state plan.md --json",
    ],
  })
    .extend(help(), json(), version(packageVersion, { format: "plain" }))
    .add(
      createInitCommand(),
      createSetupCommand(),
      createSyncCommand(),
      createAuthCommands(overrides.auth),
      createJudgeCommand(overrides.judge)
    )
}
