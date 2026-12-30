import { memo } from "react"

import { t } from "@/lib/i18n"
import { shortRouteLabel, type RouteEntry, type RouteTier } from "@/lib/routeType"
import { cn } from "@/lib/utils"

const TIER_STYLES: Record<RouteTier, string> = {
  premium:
    "[border-color:color-mix(in_srgb,var(--online)_42%,transparent)] bg-[color-mix(in_srgb,var(--online)_14%,transparent)] [color:color-mix(in_srgb,var(--online)_82%,var(--foreground))]",
  optimized:
    "[border-color:color-mix(in_srgb,var(--rx)_42%,transparent)] bg-[color-mix(in_srgb,var(--rx)_14%,transparent)] [color:color-mix(in_srgb,var(--rx)_82%,var(--foreground))]",
  standard:
    "[border-color:color-mix(in_srgb,var(--warn)_42%,transparent)] bg-[color-mix(in_srgb,var(--warn)_14%,transparent)] [color:color-mix(in_srgb,var(--warn)_84%,var(--foreground))]",
  default: "border-border bg-secondary/70 text-muted-foreground",
}

export const RouteBadge = memo(function RouteBadge({
  route,
  showCarrier = false,
  compact = false,
  short = false,
  className,
}: {
  route: RouteEntry
  showCarrier?: boolean
  compact?: boolean
  /** Show `shortRouteLabel` (the tooltip keeps the full route). */
  short?: boolean
  className?: string
}) {
  const tip = `${t("{carrier}回程", { carrier: route.label })} · ${route.value}`
  return (
    <span
      data-tip={tip}
      className={cn(
        "inline-flex min-w-0 max-w-full items-center gap-1 rounded-[4px] border font-normal leading-none whitespace-nowrap",
        compact ? cn(short ? "px-1" : "px-1.5", "py-0.5 text-[10px]") : "px-2 py-0.5 text-[11px]",
        TIER_STYLES[route.tier],
        className,
      )}
    >
      {showCarrier && <span className="max-w-[10rem] truncate opacity-75">{route.label}</span>}
      <span className={cn("truncate font-medium", showCarrier && "max-w-[65%] shrink-0")}>
        {short ? shortRouteLabel(route.value) : route.value}
      </span>
    </span>
  )
})

export const RouteStrip = memo(function RouteStrip({
  routes,
  compact = false,
  className,
}: {
  routes: RouteEntry[]
  compact?: boolean
  className?: string
}) {
  if (!routes.length) return null
  return (
    <div className={cn("flex min-w-0 flex-wrap items-center gap-1", className)}>
      {routes.map((route) => (
        <RouteBadge key={route.key} route={route} showCarrier compact={compact} />
      ))}
    </div>
  )
})
