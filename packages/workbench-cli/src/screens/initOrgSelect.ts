import {
  SelectRenderable,
  InputRenderable,
  TextRenderable,
  BoxRenderable,
  type CliRenderer,
  type KeyEvent,
} from "@opentui/core"
import { getOrgs, type GhOrg } from "../utils/gh.ts"
import { createSpinner } from "../utils/spinner.ts"
import { theme } from "../theme"
import { attachFilterableList } from "./filterableList.ts"

const SCREEN_ID = "init-org-select-screen"
const KEY_HINT_TEXT = "Type to filter | Up/Down to navigate | Enter to select"
const EMPTY_STATE_TEXT = "No organizations match"

export async function showInitOrgSelect(
  renderer: CliRenderer,
  preselectedOrg: string | undefined,
  title: string,
  onSelect: (orgLogin: string) => void
): Promise<void> {
  const existing = renderer.root.getRenderable(SCREEN_ID)
  if (existing) {
    renderer.root.remove(existing)
  }

  const container = new BoxRenderable(renderer, {
    id: SCREEN_ID,
    flexDirection: "column",
    padding: 1,
  })
  renderer.root.add(container)

  const spinner = createSpinner(renderer, "Loading organizations...")
  spinner.start()

  let orgs: GhOrg[]
  try {
    orgs = await getOrgs()
  } catch (err) {
    spinner.stop()
    const errText = new TextRenderable(renderer, {
      id: "init-org-error",
      content: `Error fetching orgs: ${err}`,
      fg: theme.tokens.error.fg,
    })
    container.add(errText)
    return
  }
  spinner.stop()

  const titleText = new TextRenderable(renderer, {
    id: "init-org-title",
    content: title,
    fg: theme.tokens.title.fg,
  })
  container.add(titleText)

  const hint = new TextRenderable(renderer, {
    id: "init-org-hint",
    content: KEY_HINT_TEXT,
    fg: theme.tokens.subtitle.fg,
  })
  container.add(hint)

  const filterInput = new InputRenderable(renderer, {
    id: "init-org-filter",
    width: 50,
    placeholder: "Type to filter...",
    backgroundColor: theme.tokens.input.background,
    textColor: theme.tokens.input.text.fg,
    focusedBackgroundColor: theme.tokens.input.focusedBackground,
  })

  const orgOptions = orgs.map((o) => ({
    name: o.login,
    description: o.description || "",
    value: o.login,
  }))

  const defaultIndex = preselectedOrg
    ? orgOptions.findIndex((o) => o.value === preselectedOrg)
    : 0

  const emptyState = new TextRenderable(renderer, {
    id: "init-org-empty",
    content: EMPTY_STATE_TEXT,
    fg: theme.tokens.subtitle.fg,
  })
  emptyState.visible = orgOptions.length === 0

  const selectList = new SelectRenderable(renderer, {
    id: "init-org-select-list",
    width: 50,
    height: 15,
    options: orgOptions,
    selectedIndex: defaultIndex >= 0 ? defaultIndex : 0,
  })

  attachFilterableList({
    filterInput,
    selectList,
    items: orgOptions,
    buildOptions: (filteredIndices) => filteredIndices.map((i) => orgOptions[i]),
    onFilterChange: (filteredIndices) => {
      emptyState.visible = filteredIndices.length === 0
    },
  })

  const keypressHandler = (key: KeyEvent) => {
    if (key.name === "up") {
      key.preventDefault()
      selectList.moveUp()
    } else if (key.name === "down") {
      key.preventDefault()
      selectList.moveDown()
    } else if (key.name === "return" || key.name === "enter") {
      key.preventDefault()
      const currentIdx = selectList.getSelectedIndex()
      const currentOpts = selectList.options
      if (currentIdx < 0 || currentIdx >= currentOpts.length) return
      const option = currentOpts[currentIdx]
      renderer.keyInput.off("keypress", keypressHandler)
      container.visible = false
      onSelect(option.value as string)
    }
  }

  container.add(filterInput)
  container.add(emptyState)
  container.add(selectList)

  renderer.keyInput.on("keypress", keypressHandler)

  filterInput.focus()
}
