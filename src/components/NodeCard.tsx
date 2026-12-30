import { Fragment, memo, useEffect, useMemo, useState } from "react"
import { BackIcon, InIcon, OutIcon } from "@/components/icons"

import { Badge } from "@/components/ui/badge"
import { Card } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { Flag, hasFlag } from "@/components/Flag"
import { CardPing, type OpenNode } from "@/components/CardPing"
import { LedgerLine, LedgerMeter } from "@/components/Ledger"
import { TrafficResetCompact } from "@/components/TrafficResetCompact"
import { NodeLink } from "@/components/NodeLink"
import { RouteStrip } from "@/components/RouteBadge"
import { UnlockStrip } from "@/components/UnlockBadges"
import type { Node } from "@/lib/api"
import { convert, type Rates } from "@/lib/cost"
import { bytes, cycle, money, nextTrafficReset, osName, rate, seenAt, sinceSeen, uptime } from "@/lib/format"
import { getPublicAssetUrl } from "@/lib/cfsmConfig"
import { t } from "@/lib/i18n"
import { readings } from "@/lib/ledger"
import { getNodeHeight } from "@/lib/listPosition"
import { daysLeft, deployed, showsTraffic, visibleRemaining } from "@/lib/nodeStatus"
import { osIconFile } from "@/lib/osIcon"
import { openInNewTab } from "@/lib/route"
import { trouble } from "@/lib/trouble"
import { cn } from "@/lib/utils"

export { daysLeft, deployed, monthUsage, showsTraffic } from "@/lib/nodeStatus"

export function Status({ node }: { node: Node }) {
  return <StatusBadge {...statusOf(node)} />
}

type Tone = "online" | "offline" | "fresh"

function statusOf(node: Node): { word: string; label: string; full: string | undefined; tone: Tone } {
  const down = sinceSeen(node)
  const short = (seconds: number) =>
    seconds >= 86400 ? t("{n} 天", { n: Math.floor(seconds / 86400) }) : seconds >= 3600 ? t("{n} 小时", { n: Math.floor(seconds / 3600) }) : uptime(seconds)
  const word = node.online ? t("在线") : deployed(node) ? t("离线") : t("未接入")
  const label = node.online ? (node.metrics?.uptime ? short(node.metrics.uptime) : "") : deployed(node) && down >= 60 ? short(down) : ""
  const full = node.online
    ? (node.metrics?.uptime ? t("已运行 {v}", { v: uptime(node.metrics.uptime) }) : t("在线"))
    : deployed(node) && down >= 60
      ? t("离线 {v}", { v: uptime(down) })
      : word
  return { word, label, full, tone: node.online ? "online" : deployed(node) ? "offline" : "fresh" }
}

/**
 * Online, the word gives way to the uptime on a narrow card; offline, the
 * duration gives way instead, so "离线" is never reduced to a bare "25 分".
 */
const StatusBadge = memo(function StatusBadge({ word, label, full, tone, bare = false }: ReturnType<typeof statusOf> & { bare?: boolean }) {
  const off = tone === "offline"
  return (
    <Badge
      data-tip={full}
      className={cn("tnum shrink-0 gap-1.5 font-normal", bare && "h-5.5 border-0! px-px!", tone === "online" ? "text-foreground" : "text-muted-foreground")}
    >
      <span
        className={cn(
          "size-1.5 rounded-full",
          tone === "online" ? "bg-online" : off ? "bg-offline" : "bg-muted-foreground/40",
        )}
      />
      <span className={cn(label && !off && "@max-[22rem]:sr-only")}>{word}</span>
      {label && <span className={cn(off && "@max-[22rem]:sr-only")}>{label}</span>}
    </Badge>
  )
})

function OfflineVeil({ node }: { node: Node }) {
  // `sinceSeen` is counted when the node is mapped, which happens only when some
  // server pushes an update: with every node down, nothing would. So count on
  // from when this node arrived, re-rendering as each minute turns over.
  const since = useMemo(() => ({ down: sinceSeen(node), at: Date.now() }), [node])
  const [now, setNow] = useState(since.at)
  const hasReport = node.last_seen > 0 || node.last_seen_ago != null
  const down = Math.max(0, since.down + Math.max(0, now - since.at) / 1000)
  useEffect(() => {
    if (!hasReport) return
    const timer = setTimeout(() => setNow(Date.now()), 60_000 - ((down * 1000) % 60_000) + 50)
    return () => clearTimeout(timer)
  }, [down, hasReport])
  return (
    <div className="absolute inset-0 grid place-items-center">
      <div className="tnum flex max-w-full flex-col items-center gap-1 rounded-full bg-(--offline-card)/85 px-4 py-2 text-center shadow-[0_0_16px_10px_var(--offline-card)]">
        <span className="inline-flex items-center gap-1.5 text-sm font-medium text-hot">
          <span className="size-1.5 shrink-0 rounded-full bg-offline" />
          {down >= 60 ? t("离线 {v}", { v: uptime(down) }) : t("离线")}
        </span>
        {node.last_seen > 0 && (
          <span className="text-xs text-muted-foreground">{t("最后上报 {v}", { v: seenAt(node.last_seen * 1000) })}</span>
        )}
      </div>
    </div>
  )
}

export const Country = memo(
  function Country({ node, className }: { node: Node; className?: string }) {
    if (!node.country) return null
    if (hasFlag(node.country)) return <Flag code={node.country} apiBase={node.apiBase} className={className} />
    return (
      <Badge className="shrink-0 font-normal text-muted-foreground">
        {node.country}
      </Badge>
    )
  },
  (a, b) => a.node.country === b.node.country && a.node.apiBase === b.node.apiBase && a.className === b.className,
)

/** The hub's own OS logo from `/os-icons/`, as its dashboard shows it; hidden if the file fails to load. */
const OsIcon = memo(function OsIcon({ os, apiBase }: { os: string; apiBase?: string }) {
  const src = getPublicAssetUrl(`os-icons/${osIconFile(os)}`, apiBase)
  const [failed, setFailed] = useState<string | null>(null)
  if (failed === src) return null
  return <img src={src} alt="" data-tip={os} onError={() => setFailed(src)} className="size-3 shrink-0 object-contain" />
})

function Expiry({ days }: { days: number | null }) {
  if (days === null) return <span className="text-xs text-muted-foreground" data-tip={t("没有到期日")}>{t("长期")}</span>
  const tone = days < 0 ? "text-hot" : days <= 7 ? "text-warn" : "text-muted-foreground"
  return (
    <span className={cn("tnum text-xs", tone)}>
      {days < 0 ? t("已过期 {n} 天", { n: -days }) : days === 0 ? t("今天到期") : t("{n} 天后到期", { n: days })}
    </span>
  )
}

const Price = memo(function Price({ price, currency, billing_cycle, days, left, showPrice, rates, primary }: {
  left: number | null
  showPrice: boolean
  price: number
  currency: string
  billing_cycle: string
  days: number | null
  rates: Rates
  primary: "CNY" | "USD"
}) {
  const node = { price, currency, billing_cycle }
  const code = currency.toUpperCase()
  const pick = (both: { cny: number; usd: number }) => (primary === "CNY" ? money(both.cny, "CNY") : money(both.usd, "USD"))
  const billed = node.price > 0 && code !== "CNY" && code !== "USD" ? convert(node.price, code, rates) : null
  const worth = left === null ? null : convert(left, code, rates)
  return (
    <LedgerLine label={t("费用")} className="ledger-price mt-1">
      <div className="ledger-flow flex-wrap">
        {showPrice && <span
          className="tnum min-w-0 wrap-anywhere"
          data-tip={node.price > 0 ? t("账单 {v}", { v: `${money(node.price, code)} / ${cycle(node.billing_cycle)}` }) : undefined}
        >
          {node.price > 0 ? (
            <>
              {billed ? `≈${pick(billed)}` : money(node.price, code)}
              <span className="text-muted-foreground"> / {cycle(node.billing_cycle)}</span>
            </>
          ) : (
            <span className="text-muted-foreground">{t("免费")}</span>
          )}
        </span>}
        {left !== null && (
          <span
            className="tnum ledger-end inline-flex min-w-0 items-baseline gap-1 wrap-anywhere"
            data-tip={days === null ? undefined : `${t("剩余 {n} 天按当前价格折算", { n: days })}${worth ? `${t("：")}${money(worth.cny, "CNY")} ≈ ${money(worth.usd, "USD")}` : ""}`}
          >
            <span className="shrink-0 text-muted-foreground">{t("剩余")}</span>
            <span className="font-medium">{worth ? pick(worth) : money(left, code)}</span>
          </span>
        )}
      </div>
    </LedgerLine>
  )
})

const CardHead = memo(function CardHead({ node, name, os, virt, arch, remark, days, showExpire, status }: {
  node: Node
  name: string
  os: string
  virt: string
  arch: string
  remark: string | undefined
  days: number | null
  showExpire: boolean
  status: ReturnType<typeof statusOf>
}) {
  const kind = os ? [osName(os), virt !== "none" && virt, arch].filter(Boolean).join(" · ") : t("等待首次上报")
  const full = os ? [os, virt !== "none" && virt, arch].filter(Boolean).join(" · ") : kind
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <div className="flex h-5.5 min-w-0 items-center gap-1.5">
          <Country node={node} />
          <h3 className="truncate font-medium @max-[20rem]:text-[14px] @max-[20rem]:tracking-tight" data-tip={name} data-tip-overflow="">
            <NodeLink id={node.id} className="outline-none">{name}</NodeLink>
          </h3>
        </div>
        <p className="mt-1 flex min-w-0 items-center gap-1 text-xs text-muted-foreground" data-tip={remark ? `${remark}\n${full}` : full}>
          {os && <OsIcon os={os} apiBase={node.apiBase} />}
          <span className="flex h-[1lh] min-w-0 flex-wrap overflow-clip">
            {remark && <span className="max-w-full truncate">{remark}</span>}
            <span className="max-w-full truncate">{remark ? ` · ${kind}` : kind}</span>
          </span>
        </p>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1">
        <StatusBadge {...status} bare />
        {showExpire && <Expiry days={days} />}
      </div>
    </div>
  )
}, (a, b) =>
  a.node.id === b.node.id && a.node.country === b.node.country && a.node.apiBase === b.node.apiBase && a.name === b.name && a.os === b.os &&
  a.virt === b.virt && a.arch === b.arch && a.remark === b.remark && a.days === b.days && a.showExpire === b.showExpire &&
  a.status.word === b.status.word && a.status.label === b.status.label && a.status.full === b.status.full && a.status.tone === b.status.tone)

function InOut({ label, rx, tx, className }: { label: string; rx: string; tx: string; className?: string }) {
  return (
    <LedgerLine label={label} className={cn("ledger-transfer", className)}>
      <div className="tnum ledger-flow whitespace-nowrap">
        <span className="inline-flex items-center gap-1" aria-label={`${t("下行")} ${rx}`}>
          <InIcon className="size-3 text-muted-foreground" aria-hidden="true" />{rx}
        </span>
        <span className="ledger-end inline-flex items-center gap-1" aria-label={`${t("上行")} ${tx}`}>
          <OutIcon className="size-3 text-muted-foreground" aria-hidden="true" />{tx}
        </span>
      </div>
    </LedgerLine>
  )
}

// Expiry uses local midnight, traffic resets use UTC. Let either boundary
// invalidate memoized cards and rows on the next list update, without remounting.
export function billingDay(now = new Date()) {
  return `${now.getDate()}/${Math.floor(now.getTime() / 86_400_000)}`
}

export const NodeCard = memo(function NodeCard({ node, price, rates, primary, onOpen }: {
  billingDay?: string
  node: Node
  price: boolean
  rates: Rates
  primary: "CNY" | "USD"
  onOpen: OpenNode
}) {
  const m = node.online ? node.metrics : null
  const days = daysLeft(node)
  const left = price ? visibleRemaining(node, days) : null
  const showPrice = price && node.priced && node.sysConfig?.show_price !== false
  const showExpire = node.sysConfig?.show_expire !== false
  const showTf = showsTraffic(node)
  // Made from the two figures alone, so the traffic meter's memo holds between pushes.
  const reset = showTf ? nextTrafficReset(node.traffic_reset_day) : null
  const resetDays = reset?.days
  const resetDate = reset?.date
  const resetDetail = useMemo(
    () => (resetDays !== undefined && resetDate ? <TrafficResetCompact days={resetDays} date={resetDate} /> : undefined),
    [resetDays, resetDate],
  )
  const ready = deployed(node)
  const height = getNodeHeight(node.id, "cards")
  const offline = !node.online && ready
  const status = statusOf(node)

  return (
    <Card
      onClick={(e) => openInNewTab(e, node.id) || onOpen(node.id)}
      onAuxClick={(e) => openInNewTab(e, node.id)}
      // A middle press would otherwise start the browser's autoscroll.
      onMouseDown={(e) => e.button === 1 && e.preventDefault()}
      data-node={node.id}
      // Intrinsic sizes describe the content box. The measured card includes
      // p-4 above and below, plus its two one-pixel borders.
      style={height ? { containIntrinsicBlockSize: `auto calc(${height}px - 2rem - 2px)` } : undefined}
      className={cn(
        "@container min-w-0 cursor-pointer flex-col p-4 max-[350px]:px-2.5 transition-colors outline-none hover:border-ring",
        "focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50",
        "has-[a:focus-visible]:border-ring has-[a:focus-visible]:ring-[3px] has-[a:focus-visible]:ring-ring/50",
        "[content-visibility:auto]",
        ready ? "[contain-intrinsic-block-size:auto_245px]" : "[contain-intrinsic-block-size:auto_70px]",
        offline ? "border-hot/40 bg-(--offline-card) [--offline-card:color-mix(in_srgb,var(--hot)_5%,var(--card))]" : "bg-card",
      )}
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget && !(e.target instanceof HTMLAnchorElement)) return
        if (openInNewTab(e, node.id)) return
        if (e.key === " " || (e.key === "Enter" && e.target === e.currentTarget)) {
          e.preventDefault()
          onOpen(node.id)
        }
      }}
    >
      <CardHead
        node={node}
        name={node.name}
        os={node.os}
        virt={node.virt}
        arch={node.arch}
        remark={node.public_remark}
        days={days}
        showExpire={showExpire}
        // The veil shows the full duration in the card.
        status={offline ? { ...status, label: "" } : status}
      />

      {ready ? (
        <div className="relative mt-3.5">
          <div inert={offline} className={cn("ledger", offline && "opacity-45 blur-[4px] grayscale select-none")}>
            {readings(node).map((reading) => (
              <LedgerMeter
                key={reading.metric}
                {...reading}
                detail={reading.metric === "traffic" ? resetDetail : undefined}
                detailLabel={reading.metric === "traffic" && reset ? `${t("{n} 天后重置", { n: reset.days })} · ${reset.date} (UTC)` : undefined}
              />
            ))}
            <InOut label={t("网速")} className="mt-0.5" rx={m ? rate(m.net_rx) : "—"} tx={m ? rate(m.net_tx) : "—"} />
            {showTf && <InOut label={t("累计")} className="text-muted-foreground" rx={bytes(node.total_rx)} tx={bytes(node.total_tx)} />}
            {node.unlock && <UnlockStrip info={node.unlock} className="mt-1" />}
            {offline && node.routes.length > 0 && <RouteStrip routes={node.routes} compact className="mt-2 border-t pt-2" />}
            {!offline && <CardPing node={node} onOpen={onOpen} />}
            {(showPrice || left !== null) && (
              <Price
                left={left}
                showPrice={showPrice}
                price={node.price}
                currency={node.currency}
                billing_cycle={node.billing_cycle}
                days={showExpire ? days : null}
                rates={rates}
                primary={primary}
              />
            )}
          </div>
          {offline && <OfflineVeil node={node} />}
        </div>
      ) : (
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
          {t("还没有接入。在管理后台安装并启动探针。")}
        </p>
      )}
    </Card>
  )
})

export function NodeHead({ node, onBack }: { node?: Node; onBack: () => void }) {
  return (
    <section data-frame="node" data-pond-avoid="" data-pond-dim="box" data-sky-dim="" className="relative mx-auto w-full max-w-[1320px] px-4 pt-2 pb-8 sm:px-6 sm:pb-10 lg:pt-4 lg:pb-12 [.tall-scene_&]:pb-15 [.tall-scene_&]:sm:pb-16 [.tall-scene_&]:lg:pb-20">
      <button type="button" onClick={onBack} className="mb-3 inline-flex min-h-10 items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground sm:mb-5 sm:min-h-0">
        <BackIcon className="size-4" /> {t("全部节点")}
      </button>
      {node ? <NodeHeading node={node} /> : (
        <div aria-busy="true">
          <Skeleton className="h-8 w-2/3 sm:h-10 sm:w-80" />
          <Skeleton className="mt-3 h-5 w-36" />
        </div>
      )}
    </section>
  )
}

function NodeHeading({ node }: { node: Node }) {
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="flex min-w-0 items-start gap-3">
          {node.country && (
            <span className="mt-1.5 flex shrink-0 sm:mt-2">
              <Country node={node} className="h-5 w-7.5 rounded-[3px] sm:h-6 sm:w-9" />
            </span>
          )}
          <h1 className="min-w-0 text-2xl font-medium tracking-tight text-balance [overflow-wrap:anywhere] sm:text-4xl">
            {node.name.split(/(?<=[._])/).map((part, i) => (
              <Fragment key={i}>{i > 0 && <wbr />}{part}</Fragment>
            ))}
          </h1>
        </div>
        <Status node={node} />
        {trouble(node).filter(({ kind }) => kind !== "offline").map(({ kind, text, tone }) => (
          <Badge key={kind} className={cn("tnum font-normal", tone === "hot" ? "text-hot" : "text-warn")}>{text}</Badge>
        ))}
        {node.agent_version && <Badge className="tnum font-normal text-muted-foreground">agent {node.agent_version}</Badge>}
        {node.group && <Badge className="font-normal text-muted-foreground">{node.group}</Badge>}
        {node.ipv4Ok && <Badge className="font-normal text-muted-foreground">IPv4</Badge>}
        {node.ipv6Ok && <Badge className="font-normal text-muted-foreground">IPv6</Badge>}
      </div>
      <p className="mt-3 text-sm text-muted-foreground">
        {[osName(node.os), node.virt !== "none" ? node.virt : "", node.arch].filter(Boolean).join(" · ") || t("等待首次上报")}
      </p>
      {node.tagsList.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {node.tagsList.map((tag) => (
            <Badge key={tag} className="font-normal text-muted-foreground">
              {tag}
            </Badge>
          ))}
        </div>
      )}
    </>
  )
}
