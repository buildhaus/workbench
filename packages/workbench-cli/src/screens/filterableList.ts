import {
  InputRenderableEvents,
  type InputRenderable,
  type SelectOption,
  type SelectRenderable,
} from "@opentui/core"

export interface FilterableListItem {
  name: string
}

export interface FilterableListController {
  getFilteredIndices: () => number[]
  refreshOptions: () => void
}

export function filterItemIndices(
  items: readonly FilterableListItem[],
  value: string
): number[] {
  const needle = value.toLowerCase()
  return items.reduce<number[]>((acc, item, i) => {
    if (item.name.toLowerCase().includes(needle)) acc.push(i)
    return acc
  }, [])
}

export function attachFilterableList<TItem extends FilterableListItem>(params: {
  filterInput: InputRenderable
  selectList: SelectRenderable
  items: readonly TItem[]
  buildOptions: (filteredIndices: number[]) => SelectOption[]
  onFilterChange?: (filteredIndices: number[]) => void
}): FilterableListController {
  const { filterInput, selectList, items, buildOptions, onFilterChange } = params
  let filteredIndices = items.map((_, i) => i)

  function applyFilter(value: string): void {
    const currentIdx = selectList.getSelectedIndex()
    const previousItemIdx = filteredIndices[currentIdx]

    filteredIndices = filterItemIndices(items, value)
    selectList.options = buildOptions(filteredIndices)
    onFilterChange?.(filteredIndices)
    selectList.selectedIndex = Math.max(0, filteredIndices.indexOf(previousItemIdx))
  }

  filterInput.on(InputRenderableEvents.INPUT, applyFilter)

  return {
    getFilteredIndices: () => filteredIndices,
    refreshOptions: () => {
      const currentIdx = selectList.getSelectedIndex()
      selectList.options = buildOptions(filteredIndices)
      selectList.selectedIndex = currentIdx
    },
  }
}
