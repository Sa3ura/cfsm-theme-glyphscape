type View = "cards" | "table"
export type ListPosition = { top: number; anchor?: string; offset?: number }

// One measurement set per document. No names, metrics or identity are written
// to history or storage. The same server id at another hub has a different uid.
let sizes: { width: number; view: View; heights: Map<string, number> } | undefined

export function getNodeHeight(id: string, view: View) {
  if (sizes?.view === view && sizes.width === innerWidth) return sizes.heights.get(id)
}

export function clearListSizes() {
  sizes = undefined
}

export function captureList(opening: string | null): ListPosition {
  const position: ListPosition = { top: scrollY }
  const heights = new Map<string, number>()
  const rows = document.querySelectorAll<HTMLElement>("#nodes [data-node]")
  const view = rows[0]?.getAttribute("role") === "row" ? "table" : "cards"
  // Read only at navigation, never on scroll or a socket tick. The outer box
  // is available even when content-visibility has skipped its descendants.
  for (const row of rows) {
    const id = row.dataset.node!
    const { top, bottom, height } = row.getBoundingClientRect()
    if (height > 0) heights.set(id, height)
    if (scrollY > 0 && bottom > 0 && top < innerHeight && (!position.anchor || id === opening)) {
      position.anchor = id
      position.offset = top
    }
  }
  sizes = { width: innerWidth, view, heights }
  return position
}

function item(id?: string | null) {
  return id ? document.querySelector<HTMLElement>(`#nodes [data-node="${CSS.escape(id)}"]`) : null
}

export function restoreList(position: ListPosition, focus: string | null) {
  const anchor = item(position.anchor)
  // Keep the same row in view after a resize, reorder or a change above it.
  // A removed or filtered row leaves us with the old, browser-clamped offset.
  let target = position.top
  if (anchor && position.offset !== undefined) {
    const rect = anchor.getBoundingClientRect()
    const offset = Math.min(position.offset, innerHeight - 1)
    target = scrollY + rect.top - Math.max(offset, 1 - rect.height)
  }
  window.scrollTo({ top: Math.max(0, target), behavior: "instant" })
  if (focus) (item(focus) ?? anchor ?? document.getElementById("nodes"))?.focus({ preventScroll: true })
}
