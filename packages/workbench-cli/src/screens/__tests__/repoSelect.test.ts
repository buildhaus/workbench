import { describe, expect, test, vi, beforeEach, afterAll } from "bun:test"
import { createTestRenderer, type TestRendererSetup } from "@opentui/core/testing"
import { InputRenderable, parseColor, type TextRenderable } from "@opentui/core"
import type { GhRepo } from "../../utils/gh.ts"
import { theme } from "../../theme"

const mockState: { repos: GhRepo[] } = {
  repos: [],
}

vi.mock("../../utils/gh.ts", async () => {
  const actual = await vi.importActual("../../utils/gh.ts")
  return {
    ...actual,
    getRepos: async () => mockState.repos,
  }
})

const { showRepoSelect } = await import("../repoSelect.ts")
type Repo = import("../repoSelect.ts").Repo
type RepoSelectOptions = import("../repoSelect.ts").RepoSelectOptions

const FIXTURE_REPOS: GhRepo[] = [
  {
    name: "workbench",
    url: "https://github.com/acme/workbench",
    defaultBranch: "main",
  },
  {
    name: "api-service",
    url: "https://github.com/acme/api-service",
    defaultBranch: "main",
  },
  {
    name: "web-app",
    url: "https://github.com/acme/web-app",
    defaultBranch: "develop",
  },
]

function getSelectionHint(test: TestRendererSetup): TextRenderable {
  const screen = test.renderer.root.getRenderable("repo-select-screen")
  return screen?.getRenderable("repo-selection-hint") as TextRenderable
}

function expectHintColour(test: TestRendererSetup, token: string): void {
  expect(getSelectionHint(test).fg.equals(parseColor(token))).toBe(true)
}

async function renderScreen(
  options: RepoSelectOptions = {}
): Promise<{
  test: TestRendererSetup
  getConfirmed: () => Repo[] | null
}> {
  const test = await createTestRenderer({ width: 80, height: 24 })
  let confirmed: Repo[] | null = null
  await showRepoSelect(
    test.renderer,
    "acme",
    "Select Repositories",
    (repos) => {
      confirmed = repos
    },
    options
  )
  await test.renderOnce()
  return { test, getConfirmed: () => confirmed }
}

describe("repo select screen", () => {
  beforeEach(() => {
    mockState.repos = FIXTURE_REPOS
  })

  afterAll(() => {
    vi.restoreAllMocks()
  })

  describe("keyboard model and live filtering", () => {
    test("typing filters immediately and Backspace updates the list", async () => {
      const { test } = await renderScreen()
      try {
        await test.mockInput.typeText("web")
        await test.renderOnce()
        let frame = test.captureCharFrame()
        expect(frame).toContain("web-app")
        expect(frame).not.toContain("workbench")
        expect(frame).not.toContain("api-service")

        const filter = test.renderer.root.getRenderable("repo-select-screen")?.getRenderable("repo-filter") as InputRenderable
        expect(filter.value).toBe("web")

        test.mockInput.pressBackspace()
        test.mockInput.pressBackspace()
        await test.renderOnce()
        frame = test.captureCharFrame()
        expect(frame).toContain("web-app")
        expect(frame).toContain("workbench")
        expect(filter.value).toBe("w")
      } finally {
        await test.dispose()
      }
    })

    test("Up/Down navigate while filtered and stop at the edges", async () => {
      const { test, getConfirmed } = await renderScreen()
      try {
        await test.mockInput.typeText("a")
        await test.renderOnce()
        expect(test.captureCharFrame()).toContain("api-service")

        // Up at the top stays on the first match
        test.mockInput.pressArrow("up")
        test.mockInput.pressKey(" ")
        await test.renderOnce()
        expect(test.captureCharFrame()).toContain("[x] api-service")

        // Down moves to web-app; another Down stays at the bottom
        test.mockInput.pressArrow("down")
        test.mockInput.pressArrow("down")
        test.mockInput.pressKey(" ")
        await test.renderOnce()
        expect(test.captureCharFrame()).toContain("[x] web-app")

        test.mockInput.pressEnter()
        await test.renderOnce()
        const confirmed = getConfirmed()
        expect(confirmed).not.toBeNull()
        expect(confirmed?.map((r) => r.name)).toEqual(["api-service", "web-app"])
      } finally {
        await test.dispose()
      }
    })

    test("Space toggles the highlighted repo without entering the filter", async () => {
      const { test } = await renderScreen()
      try {
        test.mockInput.pressKey(" ")
        await test.renderOnce()
        const filter = test.renderer.root.getRenderable("repo-select-screen")?.getRenderable("repo-filter") as InputRenderable
        expect(filter.value).toBe("")
        expect(test.captureCharFrame()).toContain("[x] workbench")

        await test.mockInput.typeText("work")
        test.mockInput.pressKey(" ")
        await test.renderOnce()
        expect(filter.value).toBe("work")
        expect(test.captureCharFrame()).toContain("[ ] workbench")
      } finally {
        await test.dispose()
      }
    })

    test("selections persist while hidden by the filter", async () => {
      const { test, getConfirmed } = await renderScreen()
      try {
        test.mockInput.pressKey(" ")
        await test.renderOnce()
        expect(test.captureCharFrame()).toContain("[x] workbench")

        await test.mockInput.typeText("api")
        await test.renderOnce()
        expect(test.captureCharFrame()).not.toContain("workbench")

        test.mockInput.pressBackspace()
        test.mockInput.pressBackspace()
        test.mockInput.pressBackspace()
        await test.renderOnce()
        expect(test.captureCharFrame()).toContain("[x] workbench")

        test.mockInput.pressEnter()
        await test.renderOnce()
        const confirmed = getConfirmed()
        expect(confirmed).not.toBeNull()
        expect(confirmed?.length).toBe(1)
        expect(confirmed?.[0]).toEqual({
          name: "workbench",
          url: "https://github.com/acme/workbench",
          defaultBranch: "main",
        })
      } finally {
        await test.dispose()
      }
    })

    test("highlight stays on a still-visible repo, otherwise moves to the first match", async () => {
      mockState.repos = [
        ...FIXTURE_REPOS,
        {
          name: "data-sync",
          url: "https://github.com/acme/data-sync",
          defaultBranch: "main",
        },
      ]
      const { test, getConfirmed } = await renderScreen()
      try {
        // Highlight web-app (index 2 of 4)
        test.mockInput.pressArrow("down")
        test.mockInput.pressArrow("down")
        await test.renderOnce()

        // "a" matches api-service, web-app and data-sync; web-app moves from row 2 to row 1
        await test.mockInput.typeText("a")
        await test.renderOnce()
        test.mockInput.pressKey(" ")
        await test.renderOnce()

        test.mockInput.pressEnter()
        await test.renderOnce()
        expect(getConfirmed()?.map((r) => r.name)).toEqual(["web-app"])
      } finally {
        await test.dispose()
      }
    })

    test("highlight moves to the first match when the previous repo is filtered out", async () => {
      const { test, getConfirmed } = await renderScreen()
      try {
        // Highlight api-service (index 1 of 3)
        test.mockInput.pressArrow("down")
        await test.renderOnce()

        // "w" excludes api-service; first match is workbench
        await test.mockInput.typeText("w")
        await test.renderOnce()
        test.mockInput.pressKey(" ")
        await test.renderOnce()

        test.mockInput.pressEnter()
        await test.renderOnce()
        expect(getConfirmed()?.map((r) => r.name)).toEqual(["workbench"])
      } finally {
        await test.dispose()
      }
    })

    test("shows empty state when no repositories match", async () => {
      const { test } = await renderScreen()
      try {
        await test.mockInput.typeText("zzz")
        await test.renderOnce()
        const frame = test.captureCharFrame()
        expect(frame).toContain("No repositories match")
        expect(frame).not.toContain("workbench")
        expect(frame).not.toContain("api-service")
        expect(frame).not.toContain("web-app")

        test.mockInput.pressKey(" ")
        test.mockInput.pressArrow("up")
        test.mockInput.pressArrow("down")
        await test.renderOnce()
        const filter = test.renderer.root.getRenderable("repo-select-screen")?.getRenderable("repo-filter") as InputRenderable
        expect(filter.value).toBe("zzz")
      } finally {
        await test.dispose()
      }
    })

    test("Enter confirms without Tab and preserves original repo order", async () => {
      const { test, getConfirmed } = await renderScreen()
      try {
        // Select web-app (third) then workbench (first)
        test.mockInput.pressArrow("down")
        test.mockInput.pressArrow("down")
        test.mockInput.pressKey(" ")
        test.mockInput.pressArrow("up")
        test.mockInput.pressArrow("up")
        test.mockInput.pressKey(" ")
        await test.renderOnce()

        test.mockInput.pressEnter()
        await test.renderOnce()

        const confirmed = getConfirmed()
        expect(confirmed).not.toBeNull()
        expect(confirmed?.map((r) => r.name)).toEqual(["workbench", "web-app"])
        expect(test.renderer.root.getRenderable("repo-select-screen")?.visible).toBe(false)
      } finally {
        await test.dispose()
      }
    })

    test("hint describes the new keys and does not mention Tab", async () => {
      const { test } = await renderScreen()
      try {
        const frame = test.captureCharFrame()
        expect(frame).toContain(
          "Type to filter | Up/Down to navigate | Space to toggle | Enter to confirm"
        )
        expect(frame).not.toContain("Tab")
      } finally {
        await test.dispose()
      }
    })
  })

  describe("minimum selection", () => {
    test("required screen blocks Enter with nothing selected and emphasises the hint", async () => {
      const { test, getConfirmed } = await renderScreen({ requireSelection: true })
      try {
        test.mockInput.pressEnter()
        await test.renderOnce()

        expect(getConfirmed()).toBeNull()
        expect(test.renderer.root.getRenderable("repo-select-screen")?.visible).toBe(true)
        expectHintColour(test, theme.tokens.error.fg)
      } finally {
        await test.dispose()
      }
    })

    test("warning clears on selection and Enter then advances", async () => {
      const { test, getConfirmed } = await renderScreen({ requireSelection: true })
      try {
        test.mockInput.pressEnter()
        await test.renderOnce()
        expectHintColour(test, theme.tokens.error.fg)

        test.mockInput.pressKey(" ")
        await test.renderOnce()
        expectHintColour(test, theme.tokens.subtitle.fg)

        test.mockInput.pressEnter()
        await test.renderOnce()
        expect(getConfirmed()?.map((r) => r.name)).toEqual(["workbench"])
        expect(test.renderer.root.getRenderable("repo-select-screen")?.visible).toBe(false)
      } finally {
        await test.dispose()
      }
    })

    test("deselecting after a warning keeps normal colour until Enter is pressed again", async () => {
      const { test, getConfirmed } = await renderScreen({ requireSelection: true })
      try {
        test.mockInput.pressKey(" ")
        test.mockInput.pressKey(" ")
        await test.renderOnce()
        expectHintColour(test, theme.tokens.subtitle.fg)

        test.mockInput.pressEnter()
        await test.renderOnce()
        expect(getConfirmed()).toBeNull()
        expectHintColour(test, theme.tokens.error.fg)
      } finally {
        await test.dispose()
      }
    })

    test("required screen explains when the account has no repositories", async () => {
      mockState.repos = []
      const { test, getConfirmed } = await renderScreen({ requireSelection: true })
      try {
        const frame = test.captureCharFrame()
        expect(frame).toContain("no repositories")
        expect(frame).toContain("Ctrl+C")
        expect(frame).toContain("another account")

        test.mockInput.pressEnter()
        await test.renderOnce()
        expect(getConfirmed()).toBeNull()
        expect(test.renderer.root.getRenderable("repo-select-screen")?.visible).toBe(true)
        expectHintColour(test, theme.tokens.error.fg)
      } finally {
        await test.dispose()
      }
    })

    test("optional screen confirms empty with nothing selected", async () => {
      const { test, getConfirmed } = await renderScreen()
      try {
        expect(test.captureCharFrame()).toContain("Selection is optional")
        test.mockInput.pressEnter()
        await test.renderOnce()
        expect(getConfirmed()).toEqual([])
        expect(test.renderer.root.getRenderable("repo-select-screen")?.visible).toBe(false)
      } finally {
        await test.dispose()
      }
    })

    test("optional screen confirms empty when the filter has no matches", async () => {
      const { test, getConfirmed } = await renderScreen({ requireSelection: false })
      try {
        await test.mockInput.typeText("zzz")
        await test.renderOnce()
        expect(test.captureCharFrame()).toContain("No repositories match")

        test.mockInput.pressEnter()
        await test.renderOnce()
        expect(getConfirmed()).toEqual([])
        expect(test.renderer.root.getRenderable("repo-select-screen")?.visible).toBe(false)
      } finally {
        await test.dispose()
      }
    })

    test("selection hint text differs by mode and never mentions Tab", async () => {
      const required = await renderScreen({ requireSelection: true })
      try {
        const frame = required.test.captureCharFrame()
        expect(frame).toContain("Select at least one repository (required)")
        expect(frame).not.toContain("Tab")
      } finally {
        await required.test.dispose()
      }

      const optional = await renderScreen({ requireSelection: false })
      try {
        const frame = optional.test.captureCharFrame()
        expect(frame).toContain("Selection is optional")
        expect(frame).not.toContain("Tab")
      } finally {
        await optional.test.dispose()
      }
    })
  })
})
