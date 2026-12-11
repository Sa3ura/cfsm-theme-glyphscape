import type { KeyboardEvent, MouseEvent } from "react"

export type DetailTab = "resources" | "latency"

/** The hash route of a node's detail page (`#/` for the list). */
export function buildHashUrl(id: string | null, tab: DetailTab = "resources"): string {
  if (id === null) return "#/"
  const enc = encodeURIComponent(id)
  return tab === "latency" ? `#/server/${enc}?tab=latency` : `#/server/${enc}`
}

/**
 * A click the browser would send to a new tab or window had it landed on a link,
 * or Ctrl/⌘/Shift+Enter, the same from the keyboard: the name link inside a card
 * or row is out of the tab order (the card takes the focus), so this is how a
 * keyboard or screen-reader user opens a node in a new tab.
 */
export function wantsNewTab(e: MouseEvent | KeyboardEvent): boolean {
  const modified = e.ctrlKey || e.metaKey || e.shiftKey
  if ("key" in e) return e.key === "Enter" && modified
  // Only the primary button with a modifier: a Ctrl-press of the secondary one is
  // the macOS context menu, and its auxclick must not open anything.
  return e.button === 1 || (e.button === 0 && modified)
}

/**
 * Cards and table rows are buttons (a link cannot hold the latency button and
 * tips inside them), so a Ctrl/⌘/Shift-click or a middle click opens the node
 * the way it would on a link: in a new tab. Returns whether it did.
 */
export function openInNewTab(e: MouseEvent | KeyboardEvent, id: string, tab: DetailTab = "resources"): boolean {
  if (!wantsNewTab(e)) return false
  e.preventDefault()
  window.open(buildHashUrl(id, tab), "_blank", "noopener")
  return true
}
