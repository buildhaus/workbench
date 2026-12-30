import {
  SelectRenderable,
  SelectRenderableEvents,
  InputRenderable,
  InputRenderableEvents,
  TextRenderable,
  BoxRenderable,
  type CliRenderer,
  type KeyEvent,
} from "@opentui/core"
import { getRepos, type GhRepo } from "../utils/gh.ts"
import { createSpinner } from "../utils/spinner.ts"
import { theme } from "../theme"

const SCREEN_ID = "repo-select-screen"
const KEY_HINT_TEXT = "Type to filter | Up/Down to navigate | Space to toggle | Enter to confirm"
const EMPTY_STATE_TEXT = "No repositories match"
const REQUIRED_SELECTION_HINT = "Select at least one repository (required)"
const OPTIONAL_SELECTION_HINT = "Selection is optional"

export interface Repo {
  name: string
  url: string
  defaultBranch: string
}

export interface RepoSelectOptions {
  requireSelection?: boolean
}

export async function showRepoSelect(
  renderer: CliRenderer,
  orgLogin: string,
  stepTitle: string,
  onConfirm: (repos: Repo[]) => void,
  options: RepoSelectOptions = {}
): Promise<void> {
  const requireSelection = options.requireSelection ?? false
  // Remove any existing screen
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

  // Spinner replaces loadingText — added AFTER container so it renders below
  const spinner = createSpinner(renderer, `Loading repositories...`)
  spinner.start()

  // Fetch repos
  let repos: GhRepo[]
  try {
    repos = await getRepos(orgLogin)
  } catch (err) {
    spinner.stop()
    const errText = new TextRenderable(renderer, {
      id: "repo-error",
      content: `Error fetching repos: ${err}`,
      fg: theme.tokens.error.fg,
    })
    container.add(errText)
    return
  }
  spinner.stop()

  // Title
  const title = new TextRenderable(renderer, {
    id: "repo-title",
    content: stepTitle,
    fg: theme.tokens.title.fg,
  })
  container.add(title)

  const hint = new TextRenderable(renderer, {
    id: "repo-hint",
    content: KEY_HINT_TEXT,
    fg: theme.tokens.subtitle.fg,
  })
  container.add(hint)

  const selectionHint = new TextRenderable(renderer, {
    id: "repo-selection-hint",
    content: requireSelection ? REQUIRED_SELECTION_HINT : OPTIONAL_SELECTION_HINT,
    fg: theme.tokens.subtitle.fg,
  })
  container.add(selectionHint)

  // Filter input
  const filterInput = new InputRenderable(renderer, {
    id: "repo-filter",
    width: 60,
    placeholder: "Type to filter...",
    backgroundColor: theme.tokens.input.background,
    textColor: theme.tokens.input.text.fg,
    focusedBackgroundColor: theme.tokens.input.focusedBackground,
  })

  const selected = new Set<number>() // indices into repos array
  let selectionWarning = false

  function updateSelectionHint(): void {
    selectionHint.fg = selectionWarning ? theme.tokens.error.fg : theme.tokens.subtitle.fg
  }

  // Current filtered repo indices
  let filteredIndices: number[] = repos.map((_, i) => i)

  function buildOptions(): { name: string; description: string; value: number }[] {
    return filteredIndices.map((repoIdx) => ({
      name: `${selected.has(repoIdx) ? "[x]" : "[ ]"} ${repos[repoIdx].name}`,
      description: repos[repoIdx].url,
      value: repoIdx,
    }))
  }

  const emptyState = new TextRenderable(renderer, {
    id: "repo-empty",
    content: EMPTY_STATE_TEXT,
    fg: theme.tokens.subtitle.fg,
  })
  emptyState.visible = filteredIndices.length === 0
  container.add(emptyState)

  const selectList = new SelectRenderable(renderer, {
    id: "repo-select-list",
    width: 60,
    height: 15,
    options: buildOptions(),
    selectedIndex: 0,
  })

  function applyFilter(value: string): void {
    const currentIdx = selectList.getSelectedIndex()
    const previousRepoIdx = filteredIndices[currentIdx]

    filteredIndices = repos.reduce<number[]>((acc, r, i) => {
      if (r.name.toLowerCase().includes(value.toLowerCase())) acc.push(i)
      return acc
    }, [])

    selectList.options = buildOptions()
    emptyState.visible = filteredIndices.length === 0

    if (filteredIndices.length === 0) {
      selectList.selectedIndex = 0
    } else if (previousRepoIdx !== undefined) {
      const preservedIdx = filteredIndices.indexOf(previousRepoIdx)
      selectList.selectedIndex = preservedIdx >= 0 ? preservedIdx : 0
    } else {
      selectList.selectedIndex = 0
    }
  }

  filterInput.on(InputRenderableEvents.INPUT, applyFilter)

  function confirm(): void {
    renderer.keyInput.off("keypress", keypressHandler)
    const chosenRepos = repos
      .filter((_, i) => selected.has(i))
      .map((r) => ({
        name: r.name,
        url: r.url,
        defaultBranch: r.defaultBranch,
      }))
    container.visible = false
    onConfirm(chosenRepos)
  }

  const keypressHandler = (key: KeyEvent) => {
    if (key.name === "space") {
      key.preventDefault()
      const currentIdx = selectList.getSelectedIndex()
      const currentOpts = selectList.options as Array<{ value: number }>
      if (currentIdx >= 0 && currentIdx < currentOpts.length) {
        const repoIdx = currentOpts[currentIdx].value
        if (selected.has(repoIdx)) {
          selected.delete(repoIdx)
        } else {
          selected.add(repoIdx)
        }
        selectList.options = buildOptions()
        selectList.selectedIndex = currentIdx
        if (selected.size > 0) {
          selectionWarning = false
        }
        updateSelectionHint()
      }
    } else if (key.name === "up") {
      key.preventDefault()
      selectList.moveUp()
    } else if (key.name === "down") {
      key.preventDefault()
      selectList.moveDown()
    } else if (key.name === "return" || key.name === "enter") {
      key.preventDefault()
      if (requireSelection && selected.size === 0) {
        selectionWarning = true
        updateSelectionHint()
        return
      }
      confirm()
    }
  }

  renderer.keyInput.on("keypress", keypressHandler)

  container.add(filterInput)
  container.add(selectList)

  filterInput.focus()
}
