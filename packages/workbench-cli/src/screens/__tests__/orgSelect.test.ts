import { describe, expect, test, mock, beforeEach } from "bun:test"
import { createTestRenderer, type TestRendererSetup } from "@opentui/core/testing"
import { InputRenderable } from "@opentui/core"
import type { GhOrg } from "../../utils/gh.ts"

const mockState: { orgs: GhOrg[] } = {
  orgs: [],
}

const actualGh = { ...(await import("../../utils/gh.ts")) }

mock.module("../../utils/gh.ts", () => ({
  ...actualGh,
  getOrgs: async () => mockState.orgs,
}))

const { showOrgSelect } = await import("../orgSelect.ts")
const { showInitOrgSelect } = await import("../initOrgSelect.ts")

const FIXTURE_ORGS: GhOrg[] = [
  { login: "aboo", description: "Personal account" },
  { login: "acme", description: "Acme organization" },
  { login: "buildhaus", description: "Buildhaus organization" },
]

function getFilter(test: TestRendererSetup, screenId: string, filterId: string): InputRenderable {
  const screen = test.renderer.root.getRenderable(screenId)
  return screen?.getRenderable(filterId) as InputRenderable
}

async function renderOrgSelect(): Promise<{
  test: TestRendererSetup
  getSelected: () => string | null
}> {
  const test = await createTestRenderer({ width: 80, height: 24 })
  let selected: string | null = null
  await showOrgSelect(test.renderer, (login) => {
    selected = login
  })
  await test.renderOnce()
  return { test, getSelected: () => selected }
}

async function renderInitOrgSelect(
  preselectedOrg?: string,
  title = "Create Remote Under"
): Promise<{
  test: TestRendererSetup
  getSelected: () => string | null
}> {
  const test = await createTestRenderer({ width: 80, height: 24 })
  let selected: string | null = null
  await showInitOrgSelect(test.renderer, preselectedOrg, title, (login) => {
    selected = login
  })
  await test.renderOnce()
  return { test, getSelected: () => selected }
}

describe("org select screen", () => {
  beforeEach(() => {
    mockState.orgs = FIXTURE_ORGS
  })

  describe("showOrgSelect", () => {
    test("typing filters immediately and Backspace restores matches", async () => {
      const { test } = await renderOrgSelect()
      try {
        await test.mockInput.typeText("ac")
        await test.renderOnce()
        let frame = test.captureCharFrame()
        expect(frame).toContain("acme")
        expect(frame).not.toContain("aboo")
        expect(frame).not.toContain("buildhaus")

        const filter = getFilter(test, "org-select-screen", "org-filter")
        expect(filter.value).toBe("ac")

        test.mockInput.pressBackspace()
        test.mockInput.pressBackspace()
        await test.renderOnce()
        frame = test.captureCharFrame()
        expect(frame).toContain("aboo")
        expect(frame).toContain("acme")
        expect(frame).toContain("buildhaus")
      } finally {
        await test.dispose()
      }
    })

    test("Up/Down navigate while filtered and Enter selects the highlighted organisation", async () => {
      const { test, getSelected } = await renderOrgSelect()
      try {
        await test.mockInput.typeText("a")
        await test.renderOnce()

        // Up at the top stays on the first organisation
        test.mockInput.pressArrow("up")
        test.mockInput.pressArrow("down")
        test.mockInput.pressArrow("down")
        // Down at the bottom stays on the last organisation
        test.mockInput.pressArrow("down")
        await test.renderOnce()

        test.mockInput.pressEnter()
        await test.renderOnce()
        expect(getSelected()).toBe("buildhaus")
        expect(test.renderer.root.getRenderable("org-select-screen")?.visible).toBe(false)
      } finally {
        await test.dispose()
      }
    })

    test("keeps the highlighted organisation when filtering moves it to another row", async () => {
      const { test, getSelected } = await renderOrgSelect()
      try {
        // Highlight buildhaus (row 2)
        test.mockInput.pressArrow("down")
        test.mockInput.pressArrow("down")
        await test.renderOnce()

        // "b" matches aboo and buildhaus; buildhaus moves from row 2 to row 1
        await test.mockInput.typeText("b")
        await test.renderOnce()
        test.mockInput.pressEnter()
        await test.renderOnce()
        expect(getSelected()).toBe("buildhaus")
      } finally {
        await test.dispose()
      }
    })

    test("shows empty state when nothing matches and Enter does nothing", async () => {
      const { test, getSelected } = await renderOrgSelect()
      try {
        await test.mockInput.typeText("zzz")
        await test.renderOnce()
        const frame = test.captureCharFrame()
        expect(frame).toContain("No organizations match")
        expect(frame).not.toContain("aboo")
        expect(frame).not.toContain("acme")
        expect(frame).not.toContain("buildhaus")

        test.mockInput.pressArrow("up")
        test.mockInput.pressArrow("down")
        test.mockInput.pressEnter()
        await test.renderOnce()
        expect(getSelected()).toBeNull()
        expect(test.renderer.root.getRenderable("org-select-screen")?.visible).toBe(true)
        expect(getFilter(test, "org-select-screen", "org-filter").value).toBe("zzz")
      } finally {
        await test.dispose()
      }
    })

    test("Space is typed into the filter", async () => {
      const { test } = await renderOrgSelect()
      try {
        await test.mockInput.typeText("ac")
        test.mockInput.pressKey(" ")
        await test.renderOnce()
        const filter = getFilter(test, "org-select-screen", "org-filter")
        expect(filter.value).toBe("ac ")
        expect(test.captureCharFrame()).toContain("No organizations match")

        test.mockInput.pressBackspace()
        await test.renderOnce()
        expect(test.captureCharFrame()).toContain("acme")
      } finally {
        await test.dispose()
      }
    })

    test("hint describes the new keys and does not mention Tab", async () => {
      const { test } = await renderOrgSelect()
      try {
        const frame = test.captureCharFrame()
        expect(frame).toContain("Type to filter | Up/Down to navigate | Enter to select")
        expect(frame).not.toContain("Tab")
      } finally {
        await test.dispose()
      }
    })
  })

  describe("showInitOrgSelect", () => {
    test("keeps the preselected organisation highlighted when the screen opens", async () => {
      const { test, getSelected } = await renderInitOrgSelect("buildhaus", "Create Remote Under")
      try {
        expect(test.captureCharFrame()).toContain("Create Remote Under")
        test.mockInput.pressEnter()
        await test.renderOnce()
        expect(getSelected()).toBe("buildhaus")
        expect(test.renderer.root.getRenderable("init-org-select-screen")?.visible).toBe(false)
      } finally {
        await test.dispose()
      }
    })

    test("keeps the preselected organisation highlighted when filtering moves it", async () => {
      const { test, getSelected } = await renderInitOrgSelect("buildhaus")
      try {
        // "b" matches aboo and buildhaus; preselected buildhaus moves from row 2 to row 1
        await test.mockInput.typeText("b")
        await test.renderOnce()
        test.mockInput.pressEnter()
        await test.renderOnce()
        expect(getSelected()).toBe("buildhaus")
      } finally {
        await test.dispose()
      }
    })

    test("filters as you type, shows empty state and ignores Enter when nothing matches", async () => {
      const { test, getSelected } = await renderInitOrgSelect("acme")
      try {
        await test.mockInput.typeText("ac")
        await test.renderOnce()
        expect(test.captureCharFrame()).toContain("acme")
        expect(test.captureCharFrame()).not.toContain("aboo")

        test.mockInput.pressBackspace()
        test.mockInput.pressBackspace()
        await test.mockInput.typeText("zzz")
        await test.renderOnce()
        expect(test.captureCharFrame()).toContain("No organizations match")

        test.mockInput.pressEnter()
        await test.renderOnce()
        expect(getSelected()).toBeNull()
        expect(test.renderer.root.getRenderable("init-org-select-screen")?.visible).toBe(true)
      } finally {
        await test.dispose()
      }
    })

    test("navigates with Up/Down and Enter without Tab", async () => {
      const { test, getSelected } = await renderInitOrgSelect("aboo")
      try {
        const frame = test.captureCharFrame()
        expect(frame).toContain("Type to filter | Up/Down to navigate | Enter to select")
        expect(frame).not.toContain("Tab")

        test.mockInput.pressArrow("down")
        await test.renderOnce()
        test.mockInput.pressEnter()
        await test.renderOnce()
        expect(getSelected()).toBe("acme")
      } finally {
        await test.dispose()
      }
    })
  })
})
