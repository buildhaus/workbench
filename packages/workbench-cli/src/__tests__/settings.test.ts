import { describe, expect, test } from "bun:test"
import { join } from "node:path"
import { load } from "js-yaml"
import {
  DOCUMENTATION_STEP_AGENT,
  isProjectManagement,
  PM_BACKENDS,
  removeDocumentationStep,
  serializeSettings,
  type ProjectManagement,
} from "../utils/config.ts"

const REPO_ROOT = join(import.meta.dir, "../../../..")
const TEMPLATE_SETTINGS = join(REPO_ROOT, ".workbench/settings.yml")
const SETTINGS_SCHEMA = join(REPO_ROOT, ".workbench/schemas/settings.json")

interface SettingsDocument {
  project_management: string
  [key: string]: unknown
}

interface SettingsSchema {
  properties: {
    project_management: { enum: string[] }
    sync: {
      properties: { paths: { default: string[] } }
      default: { paths: string[] }
    }
    [key: string]: unknown
  }
}

function toDocument(yaml: string): SettingsDocument {
  return load(yaml) as SettingsDocument
}

async function readTemplate(): Promise<{ yaml: string; document: SettingsDocument }> {
  // Git for Windows checks files out with CRLF by default; the committed file uses LF.
  const yaml = (await Bun.file(TEMPLATE_SETTINGS).text()).replace(/\r\n/g, "\n")
  return { yaml, document: toDocument(yaml) }
}

/** The backend the committed template currently selects, narrowed to a supported value. */
function templateBackend(document: SettingsDocument): ProjectManagement {
  const pm = document.project_management
  if (!isProjectManagement(pm)) {
    throw new Error(`settings template backend is not a supported value: ${pm}`)
  }
  return pm
}

async function readSchema(): Promise<SettingsSchema> {
  return JSON.parse(await Bun.file(SETTINGS_SCHEMA).text()) as SettingsSchema
}

const EXPECTED_DEFAULT_WORKFLOW = {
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

const EXISTING_SETTINGS = `project_management: linear
orchestrator:
  strategy:
    name: minimum-changes-expandability
  escalation:
    escalate_on_blocking: true
    max_auto_answers_per_step: 2
sync:
  paths:
  - .opencode
  - .claude
  - README.md
ticketer:
  allow_decomposition: true
future_tooling:
  enabled: false
`

describe("serializeSettings", () => {
  test("creates the backend and default workflow when no document exists", () => {
    expect(toDocument(serializeSettings(null, "linear"))).toEqual({
      project_management: "linear",
      workflow: EXPECTED_DEFAULT_WORKFLOW,
    })
  })

  test("creates the clickup backend and default workflow when no document exists", () => {
    expect(toDocument(serializeSettings(null, "clickup"))).toEqual({
      project_management: "clickup",
      workflow: EXPECTED_DEFAULT_WORKFLOW,
    })
  })

  test("replaces project_management with clickup while preserving every other key", () => {
    const original = toDocument(EXISTING_SETTINGS)
    const updated = toDocument(serializeSettings(EXISTING_SETTINGS, "clickup"))

    expect(updated.project_management).toBe("clickup")
    expect(updated.orchestrator).toEqual(original.orchestrator)
    expect(updated.sync).toEqual(original.sync)
    expect(updated.ticketer).toEqual(original.ticketer)
    expect(updated.future_tooling).toEqual(original.future_tooling)
  })

  test("treats empty input as an empty document", () => {
    expect(toDocument(serializeSettings("", "github-issues"))).toEqual({
      project_management: "github-issues",
      workflow: EXPECTED_DEFAULT_WORKFLOW,
    })
  })

  test("treats whitespace-only input as an empty document", () => {
    expect(toDocument(serializeSettings("  \n", "github-issues"))).toEqual({
      project_management: "github-issues",
      workflow: EXPECTED_DEFAULT_WORKFLOW,
    })
  })

  test("emits project_management then workflow for a new document", () => {
    expect(Object.keys(toDocument(serializeSettings(null, "linear")))).toEqual([
      "project_management",
      "workflow",
    ])
  })

  test("does not add a workflow key to an existing document without one", () => {
    const updated = toDocument(serializeSettings(EXISTING_SETTINGS, "github-issues"))

    expect("workflow" in updated).toBe(false)
  })

  test("replaces project_management while preserving every other key", () => {
    const original = toDocument(EXISTING_SETTINGS)
    const updated = toDocument(serializeSettings(EXISTING_SETTINGS, "github-issues"))

    expect(updated.project_management).toBe("github-issues")
    expect(updated.orchestrator).toEqual(original.orchestrator)
    expect(updated.sync).toEqual(original.sync)
    expect(updated.ticketer).toEqual(original.ticketer)
    expect(updated.future_tooling).toEqual(original.future_tooling)
  })

  test("preserves sync.paths order", () => {
    const original = toDocument(EXISTING_SETTINGS)
    const updated = toDocument(serializeSettings(EXISTING_SETTINGS, "linear"))

    expect((updated.sync as { paths: string[] }).paths).toEqual(
      (original.sync as { paths: string[] }).paths
    )
  })

  test("preserves top-level key order", () => {
    const original = toDocument(EXISTING_SETTINGS)
    const updated = toDocument(serializeSettings(EXISTING_SETTINGS, "linear"))

    expect(Object.keys(updated)).toEqual(Object.keys(original))
  })

  test("overwrites a stale hand-edited backend value", () => {
    const stale = EXISTING_SETTINGS.replace("project_management: linear", "project_management: asana")

    expect(toDocument(serializeSettings(stale, "linear")).project_management).toBe("linear")
  })

  test("throws on corrupt YAML", () => {
    expect(() => serializeSettings("orchestrator: [unclosed", "linear")).toThrow()
  })

  test("throws on a non-mapping document", () => {
    expect(() => serializeSettings("- linear", "linear")).toThrow("expected a YAML mapping")
  })
})

const SETTINGS_WITH_DOCUMENTATION_STEP = `project_management: github-issues
orchestrator:
  escalation:
    escalate_on_blocking: true
workflow:
  max_review_rounds: 2
  steps:
  - name: ticket
    agent: ticketer
    enabled: true
    manual_review: false
    status: open
  - name: prepare
    agent: preparer
    enabled: true
    manual_review: false
    status: null
  - name: execute
    agent: executer
    enabled: true
    manual_review: false
    condition: the issue requires code, configuration, workflow or script changes, not documentation only
    status: implemented
    review:
      agent: reviewer
      rubric: code
      status: reviewed
  - name: document
    agent: documenter
    enabled: true
    manual_review: false
    instructions: docs/documentation-instructions.md
    status: documented
    review:
      agent: reviewer
      rubric: docs
      status: docs-reviewed
  - name: commit
    agent: committer
    enabled: true
    manual_review: false
    status: null
  - name: submit
    agent: submitter
    enabled: true
    manual_review: true
    status: null
`

describe("removeDocumentationStep", () => {
  test("removes the documenter step and the execute condition, preserving step order and other keys", () => {
    const original = toDocument(SETTINGS_WITH_DOCUMENTATION_STEP)
    const updated = toDocument(removeDocumentationStep(SETTINGS_WITH_DOCUMENTATION_STEP))
    const originalSteps = (original.workflow as {
      steps: Array<{ name: string; agent: string; condition?: string }>
    }).steps
    const updatedSteps = (updated.workflow as {
      steps: Array<{ name: string; agent: string; condition?: string }>
    }).steps

    expect(updated.project_management).toBe(original.project_management)
    expect(updated.orchestrator).toEqual(original.orchestrator)
    expect(updatedSteps.map((step) => step.name)).toEqual([
      "ticket",
      "prepare",
      "execute",
      "commit",
      "submit",
    ])
    expect(updatedSteps.some((step) => step.agent === DOCUMENTATION_STEP_AGENT)).toBe(false)
    expect(updatedSteps.find((step) => step.name === "execute")?.condition).toBeUndefined()
    const expectedSteps = originalSteps
      .filter((step) => step.name !== "document")
      .map((step) => {
        if (step.name !== "execute") {
          return step
        }
        const { condition: _condition, ...rest } = step
        return rest
      })
    expect(updatedSteps).toEqual(expectedSteps)
    expect(Object.keys(updated)).toEqual(Object.keys(original))
  })

  test("preserves status: null steps and submit.manual_review: true", () => {
    const updated = toDocument(removeDocumentationStep(SETTINGS_WITH_DOCUMENTATION_STEP))
    const steps = (updated.workflow as {
      steps: Array<{ name: string; status?: string | null; manual_review?: boolean }>
    }).steps

    expect(steps.find((step) => step.name === "prepare")?.status).toBeNull()
    expect(steps.find((step) => step.name === "commit")?.status).toBeNull()
    expect(steps.find((step) => step.name === "submit")).toMatchObject({
      status: null,
      manual_review: true,
    })
  })

  test("removes the execute condition even when the documenter step is absent", () => {
    const withoutDocumenter = `project_management: github-issues
workflow:
  steps:
  - name: execute
    agent: executer
    condition: the issue requires code, configuration, workflow or script changes, not documentation only
    status: implemented
  - name: commit
    agent: committer
`
    const updated = toDocument(removeDocumentationStep(withoutDocumenter))
    const steps = (updated.workflow as {
      steps: Array<{ name: string; condition?: string; status?: string }>
    }).steps

    expect(steps.map((step) => step.name)).toEqual(["execute", "commit"])
    expect(steps[0].condition).toBeUndefined()
    expect(steps[0].status).toBe("implemented")
  })

  test("returns the input unchanged when the document has no workflow", () => {
    expect(removeDocumentationStep(EXISTING_SETTINGS)).toBe(EXISTING_SETTINGS)
  })

  test("keeps a different execute condition when removing the documenter step", () => {
    const template = `project_management: github-issues
workflow:
  steps:
  - name: execute
    agent: executer
    condition: only when complexity is high
    status: implemented
  - name: document
    agent: documenter
    status: documented
  - name: commit
    agent: committer
`
    const updated = toDocument(removeDocumentationStep(template))
    const steps = (updated.workflow as {
      steps: Array<{ name: string; condition?: string }>
    }).steps

    expect(steps.map((step) => step.name)).toEqual(["execute", "commit"])
    expect(steps[0].condition).toBe("only when complexity is high")
  })

  test("returns the input unchanged when the only execute condition is not ours", () => {
    const template = `project_management: github-issues
workflow:
  steps:
  - name: execute
    agent: executer
    condition: only when complexity is high
    status: implemented
  - name: commit
    agent: committer
`
    expect(removeDocumentationStep(template)).toBe(template)
  })

  test("returns the input unchanged when the workflow has no documenter step or execute condition", () => {
    const withoutDocumenter = `project_management: github-issues
workflow:
  max_review_rounds: 2
  steps:
  - name: ticket
    agent: ticketer
    status: open
`
    expect(removeDocumentationStep(withoutDocumenter)).toBe(withoutDocumenter)
  })

  test("returns the input unchanged when steps are absent or not a list", () => {
    const noSteps = "project_management: github-issues\nworkflow:\n  judge: none\n"
    const nonListSteps = "project_management: github-issues\nworkflow:\n  steps: none\n"

    expect(removeDocumentationStep(noSteps)).toBe(noSteps)
    expect(removeDocumentationStep(nonListSteps)).toBe(nonListSteps)
  })

  test("returns the input unchanged when the document is empty", () => {
    expect(removeDocumentationStep("")).toBe("")
    expect(removeDocumentationStep("  \n")).toBe("  \n")
  })

  test("throws on corrupt YAML", () => {
    expect(() => removeDocumentationStep("orchestrator: [unclosed")).toThrow()
  })

  test("throws on a non-mapping document", () => {
    expect(() => removeDocumentationStep("- linear")).toThrow("expected a YAML mapping")
  })
})

describe("settings template fixture", () => {
  test("rewrites the shipped template without touching other keys or their order", async () => {
    const { yaml, document: original } = await readTemplate()
    const updated = toDocument(serializeSettings(yaml, "linear"))

    expect(updated.project_management).toBe("linear")
    expect(updated.workflow).toEqual(original.workflow)
    expect(updated.orchestrator).toEqual(original.orchestrator)
    expect(updated.sync).toEqual(original.sync)
    expect(Object.keys(updated)).toEqual(Object.keys(original))
  })
})

describe("settings template canonical formatting", () => {
  test("committed bytes equal their own serialisation with the current backend", async () => {
    const { yaml, document } = await readTemplate()

    expect(serializeSettings(yaml, templateBackend(document))).toBe(yaml)
  })
})

describe("settings schema contract", () => {
  test("PM_BACKENDS matches the schema enum (order is not semantic)", async () => {
    const schema = await readSchema()

    expect([...PM_BACKENDS].sort()).toEqual([...schema.properties.project_management.enum].sort())
  })

  test("the serialized backend is a valid schema enum value", async () => {
    const schema = await readSchema()
    const settings = toDocument(serializeSettings(null, "github-issues"))

    expect(schema.properties.project_management.enum).toContain(settings.project_management)
  })

  test("every emitted top-level key exists in the schema properties", async () => {
    const schema = await readSchema()
    const { yaml } = await readTemplate()
    const emittedKeys = Object.keys(toDocument(serializeSettings(yaml, "linear")))

    expect(emittedKeys.filter((key) => !(key in schema.properties))).toEqual([])
  })

  test("schema sync path defaults exclude .mcp.json", async () => {
    const schema = await readSchema()

    expect(schema.properties.sync.properties.paths.default).not.toContain(".mcp.json")
    expect(schema.properties.sync.default.paths).not.toContain(".mcp.json")
  })

  test("the shipped settings sync.paths excludes .mcp.json", async () => {
    const { document } = await readTemplate()

    const paths = (document.sync as { paths: string[] }).paths
    expect(paths).not.toContain(".mcp.json")
    expect(paths).toEqual([
      ".opencode",
      ".claude",
      "CLAUDE.md",
      "AGENTS.md",
      ".workbench/schemas",
      "README.md",
      ".workbench/workflow",
    ])
  })
})
