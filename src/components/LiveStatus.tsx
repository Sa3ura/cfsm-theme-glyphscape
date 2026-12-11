import { useEffect, useState } from "react"
import { t } from "@/lib/i18n"
import { cn } from "@/lib/utils"

/** A socket down this long is worth saying so: reconnecting, a tab coming back, a route change take less. */
const DOWN_GRACE_MS = 5000

/**
 * A pill at the foot of the page while the figures are not live: the socket
 * dropped (or never opened) and the page is retrying, or the visitor kept the
 * static snapshot when the session limit ran out. Without it a dead socket left
 * every number frozen with nothing to tell it from a quiet fleet.
 */
export function LiveStatus({ down, paused, onRetry, onResume }: {
  down: boolean
  paused: boolean
  onRetry: () => void
  onResume: () => void
}) {
  const [lasting, setLasting] = useState(false)
  useEffect(() => {
    if (!down) return
    const timer = setTimeout(() => setLasting(true), DOWN_GRACE_MS)
    return () => {
      clearTimeout(timer)
      setLasting(false)
    }
  }, [down])

  const state = paused ? "paused" : down && lasting ? "down" : null
  return (
    // Under the header (z-20), so its settings panel and menus, which can reach
    // the foot of a phone screen, cover the pill rather than the other way round.
    <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-4 z-[15] flex justify-center px-4">
      {state && (
        <div className="pointer-events-auto flex max-w-full items-center gap-3 rounded-full border bg-popover py-1.5 pr-1.5 pl-3.5 text-xs shadow-lg">
          <span
            aria-hidden
            className={cn("size-2 shrink-0 rounded-full", state === "down" ? "animate-pulse bg-hot" : "bg-warn")}
          />
          <span className="min-w-0 text-muted-foreground">
            {state === "down" ? t("实时连接已断开，数据可能已过时") : t("实时连接已暂停")}
          </span>
          <button
            type="button"
            onClick={state === "down" ? onRetry : onResume}
            className="inline-flex h-7 shrink-0 items-center rounded-full bg-secondary px-3 font-medium whitespace-nowrap transition-colors hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 outline-none"
          >
            {state === "down" ? t("立即重连") : t("恢复实时推送")}
          </button>
        </div>
      )}
    </div>
  )
}
