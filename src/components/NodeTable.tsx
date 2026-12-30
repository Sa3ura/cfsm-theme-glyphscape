import { memo, type ReactNode } from "react"

import { PingCell, type OpenNode } from "@/components/CardPing"
import { billingDay, Country } from "@/components/NodeCard"
import { NodeLink } from "@/components/NodeLink"
import { RouteStrip } from "@/components/RouteBadge"
import { Card } from "@/components/ui/card"
import type { Node } from "@/lib/api"
import { convert, type Rates } from "@/lib/cost"
import { canSort, HOT, TRAFFIC_WARN, type SortKey } from "@/lib/filter"
import { bytes, cycle, FOREVER, money, pct as formatPct, percent, rate, sinceSeen, trafficResetLabel, nextTrafficReset, uptime } from "@/lib/format"
import { t } from "@/lib/i18n"
import { getNodeHeight } from "@/lib/listPosition"
import { daysLeft, deployed, monthUsage, showsTraffic, visibleRemaining } from "@/lib/nodeStatus"
import { openInNewTab } from "@/lib/route"
import { trouble } from "@/lib/trouble"
import { cn } from "@/lib/utils"
import "./table.css"

const Bar = memo(function Bar({ pct, foot, warn }: { pct: number | null; foot?: string; warn?: number }) {
  if (pct === null) return <span className="tnum text-xs text-muted-foreground">—</span>
  const hot = pct >= HOT
  const warned = !hot && warn !== undefined && pct >= warn
  return (
    <div className="min-w-0">
      <div className={cn("tnum text-[13px] font-medium", hot && "text-hot", warned && "text-warn")}>
        {formatPct(pct < 10 ? pct.toFixed(1) : pct.toFixed(0))}
      </div>
      <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-muted">
        <div
          className={cn(
            "h-full w-full origin-left rounded-full transition-transform duration-500 motion-reduce:transition-none",
            hot ? "bg-hot" : warned ? "bg-warn" : "bg-foreground/80",
          )}
          style={{ transform: `scaleX(${Math.min(100, Math.max(0, pct)) / 100})` }}
        />
      </div>
      {foot && <div className="node-table-foot tnum mt-1 truncate text-[11px] text-muted-foreground" data-tip={foot} data-tip-overflow="">{foot}</div>}
    </div>
  )
})

type SortProps = {
  sort?: SortKey
  onSort?: (sort: SortKey) => void
}

function SortHeader({ label, sortKey, sort, onSort }: SortProps & { label: string; sortKey: SortKey }) {
  const active = sort === sortKey
  const ascending = sortKey === "name" || sortKey === "ping" || sortKey === "expiry"
  return (
    <span role="columnheader" className="min-w-0" aria-sort={active ? (ascending ? "ascending" : "descending") : undefined}>
      {onSort ? (
        <>
          <span className="node-table-narrow-label">{label}</span>
          <button
            type="button"
            onClick={() => onSort(active ? "default" : sortKey)}
            data-tip={active ? t("点击恢复默认排序") : t("按{label}排序", { label })}
            className={cn(
              "node-table-sort -mx-1.5 -my-1 max-w-full cursor-pointer items-center gap-1 rounded-md px-1.5 py-1 text-left outline-none transition-colors hover:bg-secondary/70 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
              active && "font-medium text-foreground",
            )}
          >
            <span className="truncate">{label}</span>
            {active && <span aria-hidden className="tnum shrink-0 text-[10px]">{ascending ? "↑" : "↓"}</span>}
          </button>
        </>
      ) : label}
    </span>
  )
}

function TableCell({ cell, label, className, children }: {
  cell: string
  label?: string
  className?: string
  children: ReactNode
}) {
  return (
    <div role="cell" data-cell={cell} className={cn("min-w-0", className)}>
      {label && <span aria-hidden className="node-table-narrow-label mb-0.5 text-[11px] text-muted-foreground">{label}</span>}
      {children}
    </div>
  )
}

export function NodeTable({ nodes, price, ping = true, rates, primary, onOpen, sort, onSort }: SortProps & {
  nodes: Node[]
  price: boolean
  ping?: boolean
  rates: Rates
  primary: "CNY" | "USD"
  onOpen: OpenNode
}) {
  // One column for every site: it stays while any of them shows traffic.
  const traffic = nodes.some(showsTraffic)
  const day = billingDay()
  const hasRemaining = price && nodes.some((n) => visibleRemaining(n) !== null)
  // Free and one-off plans have a price label but no monthly rate to rank.
  const hasPrice = price && nodes.some((n) => n.priced && n.sysConfig?.show_price !== false)
  const priceSort = canSort(nodes, "price", price, ping)
  const expirySort = canSort(nodes, "expiry", price, ping)
  const billingLabel = hasPrice ? (hasRemaining ? t("价格 · 剩余") : t("价格"))
    : hasRemaining ? t("剩余价值") : expirySort ? t("到期") : "—"
  const sorting = { sort, onSort }
  return (
    <Card className="node-table-container flex-col bg-card">
      <div role="table" aria-label={t("节点")} className="node-table" data-ping={ping || undefined} data-traffic={traffic || undefined}>
        <div role="row" className="node-table-header border-b px-4 py-2.5 text-xs text-muted-foreground">
          <SortHeader label={t("节点")} sortKey="name" {...sorting} />
          <span role="columnheader">{t("状态")}</span>
          <SortHeader label="CPU" sortKey="cpu" {...sorting} />
          <SortHeader label={t("内存")} sortKey="mem" {...sorting} />
          <SortHeader label={t("硬盘")} sortKey="disk" {...sorting} />
          <SortHeader label={t("网速")} sortKey="speed" {...sorting} />
          {ping && <SortHeader label={t("延迟")} sortKey="ping" {...sorting} />}
          {traffic && <SortHeader label={t("本期流量")} sortKey="traffic" {...sorting} />}
          {priceSort || (expirySort && !hasPrice && !hasRemaining)
            ? <SortHeader label={billingLabel} sortKey={priceSort ? "price" : "expiry"} {...sorting} />
            : <span role="columnheader">{billingLabel}</span>}
        </div>
        {nodes.map((n) => (
          <Row key={n.id} n={n} billingDay={day} price={price} ping={ping} traffic={traffic} rates={rates} primary={primary} onOpen={onOpen} />
        ))}
      </div>
    </Card>
  )
}

const Row = memo(function Row({ n, price, ping, traffic, rates, primary, onOpen }: {
  billingDay: string
  n: Node
  price: boolean
  ping: boolean
  traffic: boolean
  rates: Rates
  primary: "CNY" | "USD"
  onOpen: OpenNode
}) {
  const pick = (both: { cny: number; usd: number }) => (primary === "CNY" ? money(both.cny, "CNY") : money(both.usd, "USD"))
  const m = n.online ? n.metrics : null
  const used = monthUsage(n)
  const reset = nextTrafficReset(n.traffic_reset_day)
  const resetLabel = trafficResetLabel(n.traffic_reset_day)
  const days = daysLeft(n)
  const left = price ? visibleRemaining(n, days) : null
  const worth = left === null ? null : convert(left, n.currency, rates)
  const code = n.currency.toUpperCase()
  const billed = n.price > 0 && code !== "CNY" && code !== "USD" ? convert(n.price, code, rates) : null
  const showPrice = price && n.priced && n.sysConfig?.show_price !== false
  const showExpire = n.sysConfig?.show_expire !== false
  const showTraffic = showsTraffic(n)
  const expiry = showExpire ? trouble(n).find(({ kind }) => kind === "expiring") : undefined
  const height = getNodeHeight(n.id, "table")
  return (
    <div
      role="row"
      data-node={n.id}
      style={height ? { containIntrinsicBlockSize: `auto calc(${height}px - 1.5rem - var(--row-border, 1px))` } : undefined}
      tabIndex={-1}
      onClick={(e) => openInNewTab(e, n.id) || onOpen(n.id)}
      onAuxClick={(e) => openInNewTab(e, n.id)}
      onMouseDown={(e) => e.button === 1 && e.preventDefault()}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget && !(e.target instanceof HTMLAnchorElement)) return
        if (openInNewTab(e, n.id)) return
        if (e.key === " " || (e.key === "Enter" && e.target === e.currentTarget)) {
          e.preventDefault()
          onOpen(n.id)
        }
      }}
      className={cn(
        "node-table-row cursor-pointer border-b px-4 py-3 transition-colors last:border-b-0 hover:bg-secondary/50",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
        "has-[a:focus-visible]:bg-secondary/50 has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-ring has-[a:focus-visible]:ring-inset",
        "[content-visibility:auto] last:[--row-border:0px]",
        !n.online && "text-muted-foreground",
      )}
    >
      <TableCell cell="node">
        <div className="flex min-w-0 items-center gap-2">
          <Country node={n} />
          <span className="node-table-name truncate text-sm font-medium" data-tip={n.name} data-tip-overflow="">
            <NodeLink id={n.id}>{n.name}</NodeLink>
          </span>
        </div>
        <div className="mt-0.5 truncate text-[11px] text-muted-foreground" data-tip={n.public_remark || undefined} data-tip-overflow="">
          {n.public_remark || [n.virt !== "none" && n.virt, n.arch, n.cpu_cores ? t("{n} 核", { n: n.cpu_cores }) : ""].filter(Boolean).join(" · ") || t("等待首次上报")}
        </div>
        {n.routes.length > 0 && <RouteStrip routes={n.routes} compact className="mt-1.5" />}
      </TableCell>
      <TableCell cell="status" className="tnum text-xs">
        <div className="flex items-center gap-1.5">
          <span className={cn("size-1.5 shrink-0 rounded-full", n.online ? "bg-online" : deployed(n) ? "bg-offline" : "bg-muted-foreground/40")} />
          {n.online ? t("在线") : deployed(n) ? t("离线") : t("未接入")}
        </div>
        <div className="mt-0.5 truncate text-[11px] text-muted-foreground">
          {n.online ? (m ? uptime(m.uptime) : "") : deployed(n) && sinceSeen(n) >= 60 ? uptime(sinceSeen(n)) : ""}
        </div>
      </TableCell>
      <TableCell cell="cpu" label="CPU">
        <Bar pct={m ? m.cpu : null} foot={m ? m.load.map((x) => x.toFixed(2)).join(" ") : undefined} />
      </TableCell>
      <TableCell cell="mem" label={t("内存")}>
        <Bar pct={m ? percent(m.mem_used, m.mem_total) : null} foot={m ? bytes(m.mem_total) : undefined} />
      </TableCell>
      <TableCell cell="disk" label={t("硬盘")}>
        <Bar pct={m ? percent(m.disk_used, m.disk_total) : null} foot={m ? bytes(m.disk_total) : undefined} />
      </TableCell>
      <TableCell cell="speed" label={t("网速")} className="tnum text-xs">
        <div className="node-table-rates">
          <div className="truncate"><span className="text-[color-mix(in_srgb,var(--rx)_80%,var(--foreground))]">↓</span> {m ? rate(m.net_rx) : "—"}</div>
          <div className="truncate"><span className="text-[color-mix(in_srgb,var(--tx)_80%,var(--foreground))]">↑</span> {m ? rate(m.net_tx) : "—"}</div>
        </div>
      </TableCell>
      {ping && (
        <TableCell cell="ping" label={t("延迟")}>
          {n.online ? <PingCell node={n} onOpen={onOpen} /> : <span className="tnum text-xs text-muted-foreground">—</span>}
        </TableCell>
      )}
      {traffic && (
        <TableCell cell="traffic" label={showTraffic ? t("本期流量") : undefined}>
          {!showTraffic ? (
            <span className="text-muted-foreground">—</span>
          ) : (
            <>
              {n.traffic_limit > 0 ? (
                <Bar pct={percent(used, n.traffic_limit)} warn={TRAFFIC_WARN} foot={`${bytes(used)} / ${bytes(n.traffic_limit)}`} />
              ) : (
                <div className="tnum text-xs">
                  {bytes(used)} <span className="text-muted-foreground">· {t(FOREVER)}</span>
                </div>
              )}
              {resetLabel && (
                <div className="tnum mt-1 truncate text-[11px] text-muted-foreground" data-tip={reset ? `${reset.date} (UTC)` : undefined}>
                  {resetLabel}
                </div>
              )}
            </>
          )}
        </TableCell>
      )}
      <TableCell
        cell="billing"
        label={showPrice ? (left !== null ? t("价格 · 剩余") : t("价格")) : left !== null ? t("剩余价值") : showExpire ? t("到期") : undefined}
        className="tnum text-xs"
      >
        {showPrice && (
          <div className="truncate" data-tip={billed ? t("账单 {v}", { v: money(n.price, code) }) : undefined}>
            {n.price > 0 ? (
              <>
                {billed ? `≈${pick(billed)}` : money(n.price, code)}
                <span className="text-muted-foreground"> / {cycle(n.billing_cycle)}</span>
              </>
            ) : (
              <span className="text-muted-foreground">{t("免费")}</span>
            )}
          </div>
        )}
        {(showExpire || left !== null) && (
          <div className="mt-0.5 flex flex-wrap gap-x-2 text-[11px] text-muted-foreground">
            {left !== null && <span>{t("剩余")} {worth ? pick(worth) : money(left, code)}</span>}
            {showExpire && <span className={cn("text-pretty", expiry?.tone === "hot" ? "text-hot" : expiry?.tone === "warn" ? "text-warn" : undefined)}>
              {days === null ? t("长期") : days < 0 ? t("已过期 {n} 天", { n: -days }) : days === 0 ? t("今天到期") : t("{n} 天到期", { n: days })}
            </span>}
          </div>
        )}
        {!showPrice && !showExpire && left === null && <span className="text-muted-foreground">—</span>}
      </TableCell>
    </div>
  )
})
