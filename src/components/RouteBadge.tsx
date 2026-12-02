import { Fragment, memo, type Ref } from "react"

import { t } from "@/lib/i18n"
import { getRouteTier, shortRouteLabel, type RouteEntry, type RouteSide, type RouteTier } from "@/lib/routeType"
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

/** The tooltip line for one direction of a carrier's route. */
function sideTip(route: RouteEntry, side: RouteSide): string {
  if (side === "go") {
    if (!route.go) return ""
    return [t("{carrier}去程", { carrier: route.label }), route.go, route.probe].filter(Boolean).join(" · ")
  }
  return route.back ? `${t("{carrier}回程", { carrier: route.label })} · ${route.back}` : ""
}

/**
 * A carrier's route badge. As on the hub's dashboard: a route with only a return
 * leg looks as it always has; outbound and return that agree show once; when
 * they differ, or only the outbound is known, each leg is prefixed 去 / 回 and
 * the badge takes the weaker leg's colour. `side` draws one leg alone, unprefixed,
 * for a place already labelled with the direction. Where a two-leg badge does not
 * fit, `form` draws it shorter, the tooltip still naming each leg: "bare" as
 * "out/ret" with no marks, "back" as the return leg alone, as it looked before the
 * hub reported outbound routes.
 */
export const RouteBadge = memo(function RouteBadge({
  ref,
  route,
  side,
  showCarrier = false,
  compact = false,
  short = false,
  shortLegs = false,
  form,
  className,
}: {
  ref?: Ref<HTMLSpanElement>
  route: RouteEntry
  side?: RouteSide
  showCarrier?: boolean
  compact?: boolean
  /** Show `shortRouteLabel` (the tooltip keeps the full route). */
  short?: boolean
  /** Shorten only a two-leg badge, so a single route keeps its full name in a tight row. */
  shortLegs?: boolean
  form?: "bare" | "back"
  className?: string
}) {
  const split = !side && !!route.go && route.go !== route.back
  const legs: [prefix: string, value: string][] = side
    ? [["", side === "go" ? route.go : route.back]]
    : !split
      ? [["", route.back]]
      : form === "back" && route.back
        ? [["", route.back]]
        : form === "bare" && route.back
          ? [["", `${shortRouteLabel(route.go)}/${shortRouteLabel(route.back)}`]]
          : [[t("去"), route.go], ...(route.back ? [[t("回"), route.back] as [string, string]] : [])]
  if (!legs[0][1]) return null
  const tier = side ? getRouteTier(legs[0][1]) : split && form === "back" ? getRouteTier(route.back) : route.tier
  const tip = side ? sideTip(route, side) : [sideTip(route, "go"), sideTip(route, "back")].filter(Boolean).join("\n")
  return (
    <span
      ref={ref}
      data-tip={tip}
      className={cn(
        "inline-flex min-w-0 max-w-full items-center gap-1 rounded-[4px] border font-normal leading-none whitespace-nowrap",
        compact ? cn(short ? "px-1" : "px-1.5", "py-0.5 text-[10px]") : "px-2 py-0.5 text-[11px]",
        TIER_STYLES[tier],
        className,
      )}
    >
      {showCarrier && <span className="shrink-0 opacity-75">{route.label}</span>}
      <span className="truncate font-medium">
        {legs.map(([prefix, value], i) => (
          <Fragment key={i}>
            {/* The direction marks are set small and tight: in a card's latency row or 2 × 2 cell
                every pixel decides whether the badge fits whole. */}
            {prefix && <span className={cn("text-[0.85em] font-normal opacity-70", i > 0 && "ml-[0.35em]")}>{prefix}</span>}
            {short || (shortLegs && legs.length > 1) ? shortRouteLabel(value) : value}
          </Fragment>
        ))}
      </span>
    </span>
  )
})

export const RouteStrip = memo(function RouteStrip({
  routes,
  side,
  compact = false,
  className,
}: {
  routes: RouteEntry[]
  side?: RouteSide
  compact?: boolean
  className?: string
}) {
  const shown = side ? routes.filter((r) => (side === "go" ? r.go : r.back)) : routes
  if (!shown.length) return null
  return (
    <div className={cn("flex min-w-0 flex-wrap items-center gap-1", className)}>
      {shown.map((route) => (
        <RouteBadge key={route.key} route={route} side={side} showCarrier compact={compact} />
      ))}
    </div>
  )
})
