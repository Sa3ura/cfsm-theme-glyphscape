import { nextTrafficReset } from "@/lib/format"
import { t } from "@/lib/i18n"

/** Keep the reset date discoverable without adding a permanent row to each card. */
export function TrafficResetCompact({ day }: { day: number }) {
  const reset = nextTrafficReset(day)
  if (!reset && day !== 0) return null
  const title = reset ? `${t("{n} 天后重置", { n: reset.days })} · ${reset.date} (UTC)` : t("不重置")
  return (
    <span className="tnum inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap text-[10px] leading-none text-muted-foreground/80" title={title} aria-label={title}>
      <svg viewBox="0 0 24 24" width="10" height="10" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M20 10a8 8 0 1 0-2 8M20 4v6h-6" />
      </svg>
      {reset ? t("{n}天", { n: reset.days }) : "∞"}
    </span>
  )
}
