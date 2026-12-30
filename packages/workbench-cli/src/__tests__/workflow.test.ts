import { describe, expect, test } from "bun:test"
import { existsSync } from "node:fs"
import { join } from "node:path"
import { load } from "js-yaml"
import { serializeSettings } from "../utils/config.ts"
import { schemaErrors, type SchemaNode } from "./helpers/schema.ts"

const REPO_ROOT = join(import.meta.dir, "../../../..")
const SETTINGS_FILE = join(REPO_ROOT, ".workbench/settings.yml")
const SETTINGS_SCHEMA = join(REPO_ROOT, ".workbench/schemas/settings.json")
const IMPLEMENT_SKILL = join(REPO_ROOT, ".workbench/workflow/skills/implement/SKILL.md")

const DEFAULT_FLOW_START = "<!-- workbench:default-workflow:start -->"
const DEFAULT_FLOW_END = "<!-- workbench:default-workflow:end -->"
const RESERVED_STATUSES = ["needs-revision", "decomposed"]

interface WorkflowStep {
  name: string
  agent: string
  enabled?: boolean
  manual_review?: boolean
  condition?: string
  instructions?: string
  status?: string | null
  review?: { agent?: string; status?: string; rubric?: string }
}

interface Workflow {
  steps: WorkflowStep[]
  [key: string]: unknown
}

async function readSchema(): Promise<SchemaNode> {
  return JSON.parse(await Bun.file(SETTINGS_SCHEMA).text()) as SchemaNode
}

function settingsWith(workflow: unknown): Record<string, unknown> {
  return { project_management: "github-issues", workflow }
}

async function readShippedWorkflow(): Promise<Workflow | undefined> {
  const settings = load(await Bun.file(SETTINGS_FILE).text()) as { workflow?: Workflow }
  return settings.workflow
}

function initDefaultWorkflow(): Workflow | undefined {
  const settings = load(serializeSettings(null, "github-issues")) as { workflow?: Workflow }
  return settings.workflow
}

async function readDefaultFlow(): Promise<Workflow> {
  const skill = await Bun.file(IMPLEMENT_SKILL).text()
  const start = skill.indexOf(DEFAULT_FLOW_START)
  const end = skill.indexOf(DEFAULT_FLOW_END)
  if (start < 0 || end < start) {
    throw new Error("default workflow markers not found in implement skill")
  }
  const block = skill.slice(start + DEFAULT_FLOW_START.length, end)
  const yaml = block.replace(/^\s*```yaml\s*\n/, "").replace(/```\s*$/, "")
  return load(yaml) as Workflow
}

function completionStatus(step: WorkflowStep): string | null | undefined {
  return step.review?.status ?? step.status
}

function configuredStatuses(workflow: Workflow): string[] {
  return workflow.steps.flatMap((step) =>
    [step.status, step.review?.status].filter((status): status is string => typeof status === "string")
  )
}

function declaresStatus(step: WorkflowStep): boolean {
  return step.status !== undefined || step.review?.status !== undefined
}

/** Mechanical echo of the implement skill's Flow Validation, used for regression only. */
function flowInvariantErrors(workflow: Workflow): string[] {
  const errors: string[] = []
  const names = workflow.steps.map((step) => step.name)
  const statuses = configuredStatuses(workflow)
  const enabled = workflow.steps.filter((step) => step.enabled !== false)

  if (new Set(names).size !== names.length) errors.push("step names are not unique")
  if (new Set(statuses).size !== statuses.length) errors.push("statuses are not unique")
  if (statuses.some((status) => RESERVED_STATUSES.includes(status))) errors.push("reserved status used")
  if (enabled.length === 0) errors.push("no step is enabled")
  if (enabled.some((step) => !declaresStatus(step))) {
    errors.push("an enabled step does not declare a status")
  }
  if (workflow.steps.some((step) => step.status === null && step.review !== undefined)) {
    errors.push("a status: null step declares review")
  }
  return errors
}

const FULL_SAMPLE: Workflow = {
  max_review_rounds: 2,
  log_review_documents: true,
  steps: [
    {
      name: "ticket",
      agent: "ticketer",
      status: "open",
      manual_review: true,
      review: { rubric: "ticket" },
    },
    { name: "research", agent: "researcher", status: "researched", enabled: false, manual_review: false },
    {
      name: "plan",
      agent: "my-planner",
      status: "planned",
      manual_review: false,
      condition: "only when complexity is high",
    },
    { name: "prepare", agent: "preparer", status: null, manual_review: false },
    {
      name: "execute",
      agent: "executer",
      status: "implemented",
      manual_review: false,
      review: { agent: "reviewer", rubric: "code", status: "reviewed" },
    },
    { name: "commit", agent: "committer", status: null, manual_review: true },
  ],
}

function sampleWithStep(step: Record<string, unknown>): Workflow {
  return { steps: [...FULL_SAMPLE.steps, step as unknown as WorkflowStep] }
}

describe("settings schema: workflow", () => {
  test("the shipped settings file has no schema errors", async () => {
    const schema = await readSchema()
    const settings = load(await Bun.file(SETTINGS_FILE).text())

    expect(schemaErrors(settings, schema)).toEqual([])
  })

  test("the shipped settings workflow satisfies the flow invariants", async () => {
    const workflow = await readShippedWorkflow()

    expect(workflow).toBeDefined()
    expect(flowInvariantErrors(workflow as Workflow)).toEqual([])
  })

  test("a full workflow sample has no schema errors", async () => {
    const schema = await readSchema()

    expect(schemaErrors(settingsWith(FULL_SAMPLE), schema)).toEqual([])
    expect(flowInvariantErrors(FULL_SAMPLE)).toEqual([])
  })

  test("accepts judge: jev", async () => {
    const schema = await readSchema()

    expect(schemaErrors(settingsWith({ ...FULL_SAMPLE, judge: "jev" }), schema)).toEqual([])
  })

  test("accepts manual_review: true on a step without review and on the final commit step", async () => {
    const schema = await readSchema()
    const workflow: Workflow = {
      steps: [
        { name: "ticket", agent: "ticketer", manual_review: false, status: "open" },
        { name: "plan", agent: "planner", manual_review: true, status: "planned" },
        { name: "commit", agent: "committer", manual_review: true, status: null },
      ],
    }

    expect(schemaErrors(settingsWith(workflow), schema)).toEqual([])
    expect(flowInvariantErrors(workflow)).toEqual([])
  })

  test("accepts string conditions, including whitespace-only on enabled steps and a condition on a disabled step", async () => {
    const schema = await readSchema()
    const workflow: Workflow = {
      steps: [
        { name: "ticket", agent: "ticketer", status: "open", condition: "only if it is a bug" },
        {
          name: "research",
          agent: "researcher",
          enabled: false,
          status: "researched",
          condition: "only when complexity is high",
        },
        { name: "plan", agent: "planner", status: "planned", condition: "   " },
        { name: "commit", agent: "committer", status: null, condition: "only when research has been done" },
      ],
    }

    expect(schemaErrors(settingsWith(workflow), schema)).toEqual([])
    expect(flowInvariantErrors(workflow)).toEqual([])
  })

  test("accepts multiple status: null steps, including a middle statusless step", async () => {
    const schema = await readSchema()
    const workflow: Workflow = {
      steps: [
        { name: "ticket", agent: "ticketer", status: "open", manual_review: false },
        { name: "prepare", agent: "preparer", status: null, manual_review: false },
        {
          name: "execute",
          agent: "executer",
          status: "implemented",
          manual_review: false,
          review: { agent: "reviewer", rubric: "code", status: "reviewed" },
        },
        { name: "commit", agent: "committer", status: null, manual_review: false },
        { name: "submit", agent: "submitter", status: null, manual_review: true },
      ],
    }

    expect(schemaErrors(settingsWith(workflow), schema)).toEqual([])
    expect(flowInvariantErrors(workflow)).toEqual([])
  })

  test("accepts a disabled step omitting status", async () => {
    const schema = await readSchema()
    const workflow: Workflow = {
      steps: [
        { name: "ticket", agent: "ticketer", status: "open", manual_review: false },
        { name: "commit", agent: "committer", enabled: false, manual_review: false },
        { name: "submit", agent: "submitter", manual_review: false, status: null },
      ],
    }

    expect(schemaErrors(settingsWith(workflow), schema)).toEqual([])
    expect(flowInvariantErrors(workflow)).toEqual([])
  })

  test("accepts a step with an instructions path", async () => {
    const schema = await readSchema()
    const workflow: Workflow = {
      steps: [
        { name: "plan", agent: "planner", status: "planned", instructions: "docs/instructions.md" },
        { name: "commit", agent: "committer", status: null },
      ],
    }

    expect(schemaErrors(settingsWith(workflow), schema)).toEqual([])
    expect(flowInvariantErrors(workflow)).toEqual([])
  })

  const invalidSamples: Array<[string, unknown]> = [
    ["an unknown step key", sampleWithStep({ name: "x", agent: "x", colour: "red" })],
    ["a missing agent", sampleWithStep({ name: "x" })],
    ["a non-boolean enabled", sampleWithStep({ name: "x", agent: "x", enabled: "yes" })],
    ["a non-boolean manual_review", sampleWithStep({ name: "x", agent: "x", manual_review: "yes" })],
    ["a non-string condition", sampleWithStep({ name: "x", agent: "x", condition: true })],
    ["a non-string instructions", sampleWithStep({ name: "x", agent: "x", instructions: true })],
    ["empty instructions", sampleWithStep({ name: "x", agent: "x", instructions: "" })],
    ["empty steps", { steps: [] }],
    ["a bad status pattern", sampleWithStep({ name: "x", agent: "x", status: "Needs Work" })],
    ["a non-string non-null status", sampleWithStep({ name: "x", agent: "x", status: 5 })],
    ["a null review.status", sampleWithStep({ name: "x", agent: "x", review: { rubric: "code", status: null } })],
    ["an unknown workflow key", { ...FULL_SAMPLE, colour: "red" }],
    ["a negative max_review_rounds", { ...FULL_SAMPLE, max_review_rounds: -1 }],
    ["a non-boolean log_review_documents", { ...FULL_SAMPLE, log_review_documents: "yes" }],
    ["an unknown judge", { ...FULL_SAMPLE, judge: "maybe" }],
    ["a bad rubric name", sampleWithStep({ name: "x", agent: "x", review: { rubric: "Plan.yml" } })],
    ["a review without a rubric", sampleWithStep({ name: "x", agent: "x", review: { agent: "reviewer" } })],
  ]

  for (const [label, workflow] of invalidSamples) {
    test(`rejects ${label}`, async () => {
      const schema = await readSchema()

      expect(schemaErrors(settingsWith(workflow), schema).length).toBeGreaterThan(0)
    })
  }

  const invariantInvalidSamples: Array<[string, Workflow]> = [
    [
      "an enabled non-last step that omits status",
      {
        steps: [
          { name: "ticket", agent: "ticketer", status: "open" },
          { name: "commit", agent: "committer" },
          { name: "submit", agent: "submitter", status: null },
        ],
      },
    ],
    [
      "an enabled last step that omits status",
      {
        steps: [
          { name: "ticket", agent: "ticketer", status: "open" },
          { name: "commit", agent: "committer" },
        ],
      },
    ],
    [
      "a status: null step that declares review",
      {
        steps: [
          { name: "ticket", agent: "ticketer", status: "open" },
          { name: "prepare", agent: "preparer", status: null, review: { rubric: "code" } },
          { name: "submit", agent: "submitter", status: null },
        ],
      },
    ],
    [
      "a status: null step that declares review.status",
      {
        steps: [
          { name: "ticket", agent: "ticketer", status: "open" },
          {
            name: "prepare",
            agent: "preparer",
            status: null,
            review: { rubric: "code", status: "reviewed" },
          },
          { name: "submit", agent: "submitter", status: null },
        ],
      },
    ],
  ]

  for (const [label, workflow] of invariantInvalidSamples) {
    test(`flow invariants reject ${label}`, () => {
      expect(flowInvariantErrors(workflow).length).toBeGreaterThan(0)
    })
  }
})

function asDefaultFlow(flow: Workflow): Workflow {
  return {
    ...flow,
    steps: flow.steps
      .filter((step) => step.agent !== "documenter")
      .map((step) => {
        if (step.agent !== "executer") {
          return step
        }
        const { condition: _condition, ...rest } = step
        return rest
      }),
  }
}

describe("default workflow parity", () => {
  test("the shipped settings workflow matches the implement skill default flow after removing the documentation additions", async () => {
    const shipped = await readShippedWorkflow()

    expect(shipped).toBeDefined()
    expect(asDefaultFlow(shipped as Workflow)).toEqual(await readDefaultFlow())
  })

  test("the init default workflow matches the implement skill default flow", async () => {
    expect(initDefaultWorkflow()).toEqual(await readDefaultFlow())
  })
})

describe("shipped documentation step", () => {
  test("enables exactly one documenter step between execute and commit", async () => {
    const workflow = await readShippedWorkflow()
    const steps = workflow?.steps ?? []
    const documents = steps.filter((step) => step.agent === "documenter")

    expect(documents).toHaveLength(1)
    const index = steps.findIndex((step) => step.agent === "documenter")
    expect(steps[index].name).toBe("document")
    expect(steps[index - 1]?.name).toBe("execute")
    expect(steps[index + 1]?.name).toBe("commit")
    expect(documents[0]).toEqual({
      name: "document",
      agent: "documenter",
      enabled: true,
      manual_review: false,
      instructions: "docs/documentation-instructions.md",
      status: "documented",
      review: { agent: "reviewer", rubric: "docs", status: "docs-reviewed" },
    })
  })

  test("references an instructions file that exists on disk", async () => {
    const workflow = await readShippedWorkflow()
    const documentStep = workflow?.steps.find((step) => step.agent === "documenter")

    expect(documentStep?.instructions).toBeTruthy()
    expect(existsSync(join(REPO_ROOT, documentStep!.instructions!))).toBe(true)
  })
})

describe("implement skill default flow", () => {
  test("parses and has no schema errors", async () => {
    const schema = await readSchema()
    const flow = await readDefaultFlow()

    expect(schemaErrors(settingsWith(flow), schema)).toEqual([])
  })

  test("satisfies the flow invariants", async () => {
    expect(flowInvariantErrors(await readDefaultFlow())).toEqual([])
  })

  test("every default step sets manual_review explicitly, with true only on submit", async () => {
    const flows = [await readDefaultFlow(), await readShippedWorkflow(), initDefaultWorkflow()]

    for (const flow of flows) {
      expect(flow).toBeDefined()
      for (const step of flow!.steps) {
        expect(typeof step.manual_review).toBe("boolean")
        expect(step.manual_review).toBe(step.name === "submit")
      }
    }
  })

  test("the implement skill default flow and init default declare no conditions", async () => {
    const flows = [await readDefaultFlow(), initDefaultWorkflow()]

    for (const flow of flows) {
      expect(flow).toBeDefined()
      for (const step of flow!.steps) {
        expect(step.condition).toBeUndefined()
      }
    }
  })

  test("only the shipped settings declare the execute condition, on the execute step alone", async () => {
    const flow = await readShippedWorkflow()

    expect(flow).toBeDefined()
    for (const step of flow!.steps) {
      if (step.name === "execute") {
        expect(step.condition?.trim()).toBeTruthy()
      } else {
        expect(step.condition).toBeUndefined()
      }
    }
  })

  test("pins today's agents and statuses", async () => {
    const flow = await readDefaultFlow()
    const execute = flow.steps.find((step) => step.name === "execute")

    expect(flow.steps.map((step) => step.agent)).toEqual([
      "ticketer",
      "researcher",
      "planner",
      "preparer",
      "executer",
      "committer",
      "submitter",
    ])
    expect(execute?.review?.agent).toBe("reviewer")
    expect(execute?.review?.rubric).toBe("code")
    expect(execute?.status).toBe("implemented")
    expect(flow.steps.map(completionStatus)).toEqual([
      "open",
      "researched",
      "planned",
      null,
      "reviewed",
      null,
      null,
    ])
  })
})
