import { useContext } from "react"

import { PingConfig, maxProbeLines } from "@/components/CardPing"
import { Skeleton } from "@/components/ui/skeleton"
import type { Node } from "@/lib/api"
import { cfsmWindows, rate } from "@/lib/format"
import { t, tk } from "@/lib/i18n"
import { readings } from "@/lib/ledger"
import type { DetailTab } from "@/lib/route"

// Shared with NodeDetail, without pulling the plot engines into the homepage.
export const LATENCY_HEIGHT = "h-[clamp(18rem,45svh,28rem)]"
export const TABS = [
  { key: "resources", label: tk("资源") },
  { key: "latency", label: tk("网络延迟") },
] as const

export function LiveOverview({ node, metrics }: { node: Node; metrics: NonNullable<Node["metrics"]> }) {
  return (
    <dl aria-label={t("概览")} className="tnum grid grid-cols-2 gap-x-5 gap-y-4 pb-1 sm:grid-cols-4 sm:gap-x-8">
      {readings(node).slice(0, 3).map((r) => (
        <div key={r.metric} className="min-w-0" data-tip={r.hint}>
          <dt className="text-xs text-muted-foreground">{r.label}</dt>
          <dd className="mt-1 flex flex-wrap items-baseline gap-x-2">
            <span className="text-lg font-medium tracking-tight sm:text-xl">{r.value}</span>
            <span className="text-xs text-muted-foreground">{r.total}</span>
          </dd>
          <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-muted">
            <div className={`h-full w-full origin-left rounded-full transition-transform duration-500 motion-reduce:transition-none ${r.tone === "hot" ? "bg-hot" : "bg-foreground/70"}`}
              style={{ transform: `scaleX(${Math.min(100, Math.max(0, r.pct ?? 0)) / 100})` }} />
          </div>
        </div>
      ))}
      <div className="min-w-0">
        <dt className="text-xs text-muted-foreground">{t("实时速率")}</dt>
        <dd className="mt-1 flex flex-wrap gap-x-4 text-xs font-medium sm:text-sm">
          <span className="whitespace-nowrap"><span className="text-rx">↓</span> {rate(metrics.net_rx)}</span>
          <span className="whitespace-nowrap"><span className="text-tx">↑</span> {rate(metrics.net_tx)}</span>
        </dd>
      </div>
    </dl>
  )
}

// The resource panels' grid, so the placeholder can take its shape.
export const RESOURCE_GRID = "grid gap-x-10 gap-y-7 lg:grid-cols-2 lg:[&>*:last-child:nth-child(even)]:col-span-2"

/**
 * What stands in for the resource panels on the first load, at their height: an
 * `h-40` bar in place of five panels moved the page by 530px when they arrived.
 * The strip and five panels, each a 20px title row over a 160px chart.
 */
export function ResourceSkeleton() {
  return (
    <div className={RESOURCE_GRID} aria-busy>
      <Skeleton className="h-[52px] lg:col-span-2" />
      {Array.from({ length: 5 }, (_, i) => (
        <PanelSkeleton key={i} />
      ))}
    </div>
  )
}

export function PanelSkeleton() {
  return (
    <div className="min-w-0" aria-hidden>
      <div className="mb-2 flex h-5 items-center">
        <Skeleton className="h-3 w-16" />
      </div>
      <Skeleton className="h-40" />
    </div>
  )
}

export function LatencyFrame({ node }: { node?: Node }) {
  const { probes, ghostLines } = useContext(PingConfig)
  const count = (node && maxProbeLines([node], probes)) || ghostLines || 4
  return (
    <div className="space-y-3" aria-busy>
      <Skeleton className={LATENCY_HEIGHT} />
      <div className={`flex flex-wrap justify-center gap-1.5 ${count >= 4 ? "max-sm:grid max-sm:grid-cols-2" : ""}`}>
        {Array.from({ length: count }, (_, i) => (
          <Skeleton key={i} className="h-9 w-24 max-w-full sm:h-7" />
        ))}
      </div>
    </div>
  )
}

export function DetailFrame({ tab, node, allowLongHistory = false }: {
  tab?: DetailTab
  node?: Node
  allowLongHistory?: boolean
}) {
  const { show } = useContext(PingConfig)
  const latency = show && tab === "latency"
  const overview = !node || (node.online && node.metrics)
  return (
    <div className="space-y-4" aria-busy aria-hidden>
      {overview && (node?.metrics ? (
        <LiveOverview node={node} metrics={node.metrics} />
      ) : (
        <div className="grid grid-cols-2 gap-x-5 gap-y-4 pb-1 sm:grid-cols-4 sm:gap-x-8">
          {Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-[58px]" />)}
        </div>
      ))}
      <div className={`space-y-3${overview ? " border-t pt-3" : ""}`}>
        <div className="flex gap-5 border-b text-sm text-muted-foreground">
          {TABS.map(({ key, label }) => (show || key === "resources") && (
            <span key={key} className="-mb-px inline-flex min-h-9 items-center px-0.5 sm:min-h-8">{t(label)}</span>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground">
          <div className="flex flex-wrap gap-1 max-sm:grid max-sm:w-full max-sm:grid-cols-3">
            {cfsmWindows(allowLongHistory).map((r) => (
              <span key={r.hours} className="inline-flex min-h-8 items-center justify-center px-2.5 whitespace-nowrap sm:min-h-6">{r.label}</span>
            ))}
          </div>
          {latency && <Skeleton className="h-8 w-16 sm:h-6" />}
        </div>
      </div>
      {latency ? <LatencyFrame node={node} /> : <ResourceSkeleton />}
    </div>
  )
}
