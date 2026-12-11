import type { MouseEvent, ReactNode } from "react"
import { buildHashUrl, wantsNewTab } from "@/lib/route"

/**
 * A node's name on its card or table row, as a real link to its detail page:
 * the browser's own menu can open it in a new tab or copy its address. A plain
 * click is left to the card around it (which opens the page with its scroll and
 * focus handling); a new-tab click is the browser's alone. Out of the tab order,
 * as the card itself takes the focus (and, a button's content, hidden from screen
 * readers): from the keyboard, Ctrl/⌘/Shift+Enter on the card opens the new tab
 * (`wantsNewTab`). A truncated name keeps its tip on the
 * element that truncates it (tips look up to the nearest `data-tip`).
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
      tabIndex={-1}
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
