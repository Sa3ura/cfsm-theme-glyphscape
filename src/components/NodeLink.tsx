import type { MouseEvent, ReactNode } from "react"
import { buildHashUrl, wantsNewTab } from "@/lib/route"

/**
 * A node's name on its card or table row, as a real link to its detail page:
 * the browser's own menu can open it in a new tab or copy its address. A plain
 * click is left to the card or row around it (which opens the page with its
 * scroll and focus handling). The browser handles opening a link in a new tab.
 * The name is the keyboard entry point for both cards and table rows.
 * A truncated name keeps its tip on the element that truncates it.
 */
export function NodeLink({ id, className, children }: {
  id: string
  className?: string
  children: ReactNode
}) {
  const own = (e: MouseEvent) => {
    if (wantsNewTab(e)) e.stopPropagation()
    else e.preventDefault()
  }
  return (
    <a
      href={buildHashUrl(id)}
      aria-keyshortcuts="Control+Enter Meta+Enter Shift+Enter"
      draggable={false}
      onClick={own}
      onAuxClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.button === 1 && e.stopPropagation()}
      className={className}
    >
      {children}
    </a>
  )
}
