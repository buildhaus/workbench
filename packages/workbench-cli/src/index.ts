import { execute } from "crustjs"
import { buildApp } from "./app.ts"

process.exitCode = await execute(buildApp())
