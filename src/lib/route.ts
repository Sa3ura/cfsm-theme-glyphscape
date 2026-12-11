import type { MouseEvent } from "react"

export type DetailTab = "resources" | "latency"

/** The hash route of a node's detail page (`#/` for the list). */
export function buildHashUrl(id: string | null, tab: DetailTab = "resources"): string {
  if (id === null) return "#/"
  const enc = encodeURIComponent(id)
  return tab === "latency" ? `#/server/${enc}?tab=latency` : `#/server/${enc}`
}

/** A click the browser would send to a new tab or window had it landed on a link. */
export function wantsNewTab(e: MouseEvent): boolean {
  // Only the primary button with a modifier: a Ctrl-press of the secondary one is
  // the macOS context menu, and its auxclick must not open anything.
  return e.button === 1 || (e.button === 0 && (e.ctrlKey || e.metaKey || e.shiftKey))
}

/**
 * Cards and table rows are buttons (a link cannot hold the latency button and
 * tips inside them), so a Ctrl/⌘/Shift-click or a middle click opens the node
 * the way it would on a link: in a new tab. Returns whether it did.
 */
export function openInNewTab(e: MouseEvent, id: string, tab: DetailTab = "resources"): boolean {
  if (!wantsNewTab(e)) return false
  e.preventDefault()
  window.open(buildHashUrl(id, tab), "_blank", "noopener")
  return true
}
