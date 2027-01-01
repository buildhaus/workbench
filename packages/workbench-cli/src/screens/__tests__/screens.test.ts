import { describe, expect, test } from "bun:test"
import { createTestRenderer } from "@opentui/core/testing"
import { showSourceInput } from "../initSourceInput.ts"
import { showInitNameInput } from "../initNameInput.ts"
import { showMainMenu } from "../mainMenu.ts"
import { showPmSelect } from "../pmSelect.ts"

describe("screen transitions", () => {
  test("re-rendering a screen replaces the existing node", async () => {
    const test = await createTestRenderer({ width: 80, height: 24 })
    try {
      showSourceInput(test.renderer, "buildhaus/workbench", () => {})
      const first = test.renderer.root.getRenderable("source-input-screen")
      expect(first).toBeDefined()

      showSourceInput(test.renderer, "myorg/custom-workbench", () => {})
      const second = test.renderer.root.getRenderable("source-input-screen")

      expect(second).toBeDefined()
      expect(second).not.toBe(first)
      expect(first?.parent).toBeNull()
      await test.renderOnce()
      expect(test.captureCharFrame()).toContain("Source Repository")
    } finally {
      await test.dispose()
    }
  })

  test("showMainMenu can be rendered again and handles input", async () => {
    const test = await createTestRenderer({ width: 80, height: 24 })
    try {
      let exits = 0
      showMainMenu(test.renderer, false, { onInit: () => {}, onExit: () => exits++ })
      const first = test.renderer.root.getRenderable("main-menu-screen")

      showMainMenu(test.renderer, true, { onInit: () => {}, onExit: () => exits++ })
      const second = test.renderer.root.getRenderable("main-menu-screen")

      expect(second).not.toBe(first)
      await test.renderOnce()
      expect(test.captureCharFrame()).toContain("init (already initialized)")

      test.mockInput.pressArrow("down")
      test.mockInput.pressEnter()
      await test.renderOnce()
      expect(exits).toBe(1)
    } finally {
      await test.dispose()
    }
  })

  test("showPmSelect renders ClickUp and selects it as the third option", async () => {
    const test = await createTestRenderer({ width: 80, height: 24 })
    try {
      let selected = ""
      showPmSelect(test.renderer, "github-issues", (pm) => {
        selected = pm
      })
      await test.renderOnce()
      expect(test.captureCharFrame()).toContain("ClickUp tasks")

      test.mockInput.pressArrow("down")
      test.mockInput.pressArrow("down")
      test.mockInput.pressEnter()
      await test.renderOnce()
      expect(selected).toBe("clickup")
    } finally {
      await test.dispose()
    }
  })

  test("showPmSelect renders Jira initially and selects it as the fourth option", async () => {
    const test = await createTestRenderer({ width: 80, height: 24 })
    try {
      let selected = ""
      showPmSelect(test.renderer, "github-issues", (pm) => {
        selected = pm
      })
      await test.renderOnce()
      expect(test.captureCharFrame()).toContain("Jira issues")

      test.mockInput.pressArrow("down")
      test.mockInput.pressArrow("down")
      test.mockInput.pressArrow("down")
      test.mockInput.pressEnter()
      await test.renderOnce()
      expect(selected).toBe("jira")
    } finally {
      await test.dispose()
    }
  })

  test("completing a screen transitions to the next screen", async () => {
    const test = await createTestRenderer({ width: 80, height: 24 })
    try {
      let source = ""
      showSourceInput(test.renderer, "buildhaus/workbench", (value) => {
        source = value
        showInitNameInput(test.renderer, "workbench", () => {})
      })

      test.mockInput.pressEnter()
      await test.renderOnce()

      expect(source).toBe("buildhaus/workbench")
      expect(test.captureCharFrame()).toContain("Name Your Workbench")
      expect(test.renderer.root.getRenderable("source-input-screen")?.visible).toBe(false)
    } finally {
      await test.dispose()
    }
  })
})
