import { memo, type ReactNode } from "react"

import type { Reading } from "@/lib/ledger"
import { cn } from "@/lib/utils"
import "./ledger.css"

export function LedgerLine({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <div className={cn("ledger-row", className)}>
      <span className="ledger-label">{label}</span>
      <div className="ledger-content">{children}</div>
    </div>
  )
}

export const LedgerMeter = memo(function LedgerMeter({ label, value, total, pct, hint, subtitle, tone, detail, detailLabel }: Reading & {
  detail?: ReactNode
  detailLabel?: string
}) {
  const content = [hint ?? label, subtitle, value, detailLabel].filter(Boolean).join(" · ")
  const ink = tone === "hot" ? "text-hot" : tone === "warn" ? "text-warn" : ""
  return (
    <div className="ledger-row" data-tip={hint} role="img" aria-label={content}>
      <span className="ledger-label">
        <span className="min-w-0 truncate">{label}</span>
        {detail}
      </span>
      {total === undefined ? (
        <div className="ledger-content ledger-flow tnum">
          {subtitle && <span className="text-muted-foreground">{subtitle}</span>}
          <span className="ledger-end font-medium">{value}</span>
        </div>
      ) : (
        <>
          <span className="ledger-track overflow-hidden rounded-full bg-muted">
            <span
              className={cn("block size-full rounded-full transition-transform duration-500 motion-reduce:transition-none", tone === "hot" ? "bg-hot" : tone === "warn" ? "bg-warn" : "bg-ink")}
              style={{ transform: pct === null || pct < 0.05 ? "translateX(calc(-100% - 1px))" : `translateX(max(-100% + 4px, ${Math.min(100, pct) - 100}%))` }}
            />
          </span>
          <span className={cn("tnum ledger-value font-medium", ink)}>{value}</span>
          <span className="tnum ledger-value text-muted-foreground">{total}</span>
        </>
      )}
    </div>
  )
})
