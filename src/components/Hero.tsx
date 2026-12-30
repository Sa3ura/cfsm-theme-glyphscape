import { memo, useEffect, useRef, useState } from "react"
import { InIcon, OutIcon } from "@/components/icons"
import { HeroWake } from "@/components/HeroWake"

import { Regions } from "@/components/Regions"
import { throughput, type Node } from "@/lib/api"
import { monthly, sum, type Rates } from "@/lib/cost"
import { bytes, money, pair, pct, percent, rate } from "@/lib/format"
import { t, tk } from "@/lib/i18n"
import { daysLeft, deployed, showsTraffic, visibleRemaining } from "@/lib/nodeStatus"
import { headlines } from "@/lib/trouble"
import { cn } from "@/lib/utils"

const STILL = matchMedia("(prefers-reduced-motion: reduce)")
function useRoll(target: number, ms = 550): number {
  const [shown, setShown] = useState(target)
  const now = useRef(target)
  const still = STILL.matches || document.hidden
  useEffect(() => {
    if (still || target === now.current) {
      now.current = target
      setShown(target)
      return
    }
    const from = now.current
    const start = performance.now()
    let frame = 0
    const step = (t: number) => {
      if (document.hidden) {
        now.current = target
        setShown(target)
        return
      }
      const k = Math.min(1, Math.max(0, (t - start) / ms))
      const value = from + (target - from) * (1 - (1 - k) ** 3)
      now.current = value
      setShown(value)
      if (k < 1) frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [target, ms, still])
  return still ? target : shown
}

function RollingFigure({ value, format, className }: { value: number; format: (n: number) => string; className?: string }) {
  return <Figure text={format(useRoll(value))} className={className} />
}

function Figure({ text, className }: { text: string; className?: string }) {
  const at = text.lastIndexOf(" ")
  const figure = at < 0 ? text : text.slice(0, at)
  const point = figure.indexOf(".")
  return (
    <span data-roll="" className={cn("tnum whitespace-nowrap", className)}>
      {point < 0 ? figure : <>{figure.slice(0, point)}<span className="-mx-[0.13em]">.</span>{figure.slice(point + 1)}</>}
      {at >= 0 && <span className="ml-1 text-[0.5em] font-normal text-muted-foreground">{text.slice(at + 1)}</span>}
    </span>
  )
}

const COLUMN = "min-w-0 sm:not-first:pl-5 lg:max-xl:not-first:pl-0"

function columns(count: number, traffic: boolean) {
  return cn(
    "grid grid-cols-2 gap-x-4 sm:gap-x-0 sm:max-md:gap-x-3 lg:max-xl:grid-cols-2 lg:max-xl:gap-x-8",
    count === 4 ? "sm:grid-cols-[minmax(10.75rem,1.5fr)_1.3fr_1fr_1fr]"
      : count === 3 ? traffic ? "sm:grid-cols-[minmax(10.75rem,1.5fr)_1.3fr_1fr]" : "sm:grid-cols-3"
      : "sm:grid-cols-[1.5fr_1.3fr]",
  )
}

function Stat({ label, children, foot }: {
  label: string
  children: React.ReactNode
  foot?: React.ReactNode
}) {
  return (
    <div className={cn(COLUMN, "sm:not-first:-ml-px sm:not-first:border-l lg:max-xl:not-first:ml-0 lg:max-xl:not-first:border-l-0")}>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-lg/tight font-medium sm:mt-1.5 [&_.tnum]:leading-none">{children}</dd>
      {foot && <dd className={cn("tnum mt-1 text-xs text-muted-foreground", typeof foot === "string" && "truncate")}>{foot}</dd>}
    </div>
  )
}

function InOut({ rx, tx, quiet }: { rx: number; tx: number; quiet?: string }) {
  return (
    <>
      <span className="whitespace-nowrap">↓ <span>{bytes(rx)}</span></span>{" "}
      <span className={cn("whitespace-nowrap max-[24rem]:block lg:max-xl:block md:ml-1.5", quiet)}>↑ <span>{bytes(tx)}</span></span>
    </>
  )
}

const NAMED = 3
const NAME_CONTROL = "cursor-pointer rounded-xs text-left underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"

type NodeLink = { onOpen?: (id: string) => void; onPrefetch?: () => void }

function NodeName({ node, onOpen, onPrefetch, block = false }: NodeLink & { node: Node; block?: boolean }) {
  const { id, name } = node
  const words = (
    <span
      className={cn("block", block ? "max-sm:line-clamp-2 max-sm:wrap-anywhere sm:truncate" : "truncate")}
      data-tip={onOpen ? undefined : name}
      data-tip-overflow={onOpen ? undefined : ""}
    >
      {name}
    </span>
  )
  const shape = block ? "block max-w-full" : "block min-w-0 max-w-[16rem] text-foreground"
  if (!onOpen) return <span className={shape}>{words}</span>
  return (
    <button
      type="button"
      onPointerEnter={onPrefetch}
      onPointerDown={onPrefetch}
      onFocus={onPrefetch}
      onClick={() => onOpen(id)}
      className={cn(shape, NAME_CONTROL, block ? "pointer-coarse:-my-2 pointer-coarse:py-2" : "pointer-coarse:-my-1.5 pointer-coarse:py-1.5")}
      data-tip={t("查看 {name} 详情", { name })}
    >
      {words}
    </button>
  )
}

function showNodeList() {
  const list = document.getElementById("nodes")
  list?.focus({ preventScroll: true })
  list?.scrollIntoView({ block: "start" })
}

function inOrder({ cny, usd, primary }: { cny: number; usd: number; primary: "CNY" | "USD" }) {
  const [first, second] = primary === "CNY" ? [money(cny, "CNY"), money(usd, "USD")] : [money(usd, "USD"), money(cny, "CNY")]
  return { first, second }
}

export type HeroPeak = "cpu" | "mem" | "net"

type HeroPeakInfo = {
  node: Node
  value: number
  label: string
  text: string
  hot: boolean
  tip: string
  rx?: number
  tx?: number
}

function pickHeroPeak(online: Node[], metric: HeroPeak): HeroPeakInfo | null {
  let best: HeroPeakInfo | null = null
  for (const n of online) {
    const m = n.metrics
    if (!m) continue
    if (metric === "mem") {
      if (m.mem_total <= 0) continue
      const memPct = percent(m.mem_used, m.mem_total)
      if (!best || memPct > best.value) {
        best = {
          node: n,
          value: memPct,
          label: t("内存最高"),
          text: pct(memPct.toFixed(1)),
          hot: memPct >= 90,
          tip: `${t("内存")} ${pair(m.mem_used, m.mem_total)}`,
        }
      }
    } else if (metric === "net") {
      if (m.net_rx == null && m.net_tx == null) continue
      const bw = (m.net_rx ?? 0) + (m.net_tx ?? 0)
      if (!best || bw > best.value) {
        best = {
          node: n,
          value: bw,
          label: t("带宽最高"),
          text: rate(bw),
          hot: false,
          tip: t("总带宽 {v}", { v: rate(bw) }),
          rx: m.net_rx,
          tx: m.net_tx,
        }
      }
    } else if (!best || m.cpu > best.value) {
      best = {
        node: n,
        value: m.cpu,
        label: t("CPU 最高"),
        text: pct(m.cpu.toFixed(1)),
        hot: m.cpu >= 90,
        tip: t("负载 {v}", { v: m.load.map((v) => v.toFixed(2)).join(" ") }),
      }
    }
  }
  return best
}

function Overview({ nodes, cost, rates, primary, peak, onOpen, onPrefetch }: NodeLink & {
  nodes: Node[]
  cost: boolean
  rates: Rates
  primary: "CNY" | "USD"
  peak: HeroPeak
}) {
  const online = nodes.filter((n) => n.online)
  const offline = nodes.filter((n) => !n.online && deployed(n))
  // Traffic adds up only the sites that show it, as their cards do.
  const metered = nodes.filter(showsTraffic)
  const priced = nodes.filter((n) => n.sysConfig?.show_price !== false)
  const expiring = nodes.filter((n) => n.sysConfig?.show_expire !== false)
  const add = (pick: (n: Node) => number) => metered.reduce((total, n) => total + pick(n), 0)
  // Hidden only when every node's site hides it, so it does not blink out while nodes load.
  const showTraffic = nodes.length === 0 || metered.length > 0
  const showExpiry = nodes.length === 0 || expiring.length > 0
  const showCost = cost && (nodes.length === 0 || priced.length > 0)
  const history = throughput(nodes.map((n) => n.id))
  const now = history.at(-1)
  const wrong = headlines(nodes)
  const busiest = wrong.length ? null : pickHeroPeak(online, peak)
  const link = { onOpen, onPrefetch }

  const spend = sum((showCost ? priced : []).flatMap((n) => {
    const amount = monthly(n)
    return amount === null ? [] : [{ amount, currency: n.currency }]
  }), rates)
  const left = sum((cost ? nodes : []).flatMap((n) => {
    const amount = visibleRemaining(n)
    return amount === null ? [] : [{ amount, currency: n.currency }]
  }), rates)
  const showRemaining = left.count > 0
  const grid = columns(Number(showTraffic) + Number(showExpiry) + Number(showCost) + Number(showRemaining), showTraffic)
  const next = expiring
    .flatMap((n) => {
      const days = daysLeft(n)
      return days === null ? [] : [{ node: n, days }]
    })
    .sort((a, b) => a.days - b.days)[0]

  const spent = inOrder({ cny: spend.cny, usd: spend.usd, primary })
  const kept = inOrder({ cny: left.cny, usd: left.usd, primary })
  const usd = rates.cny.USD

  return (
    <div data-pond-avoid="" data-pond-dim="box" data-sky-dim="" className="min-w-0">
      <div className={cn(
        "flex items-center gap-x-3 gap-y-2 text-sm text-muted-foreground sm:gap-x-4 pointer-coarse:gap-y-3",
        busiest ? "max-[25rem]:flex-wrap" : "flex-wrap",
      )}>
        <span className="inline-flex h-7 shrink-0 items-center gap-2 rounded-full border bg-card/80 px-3 shadow-xs">
          <span className={cn("size-2 rounded-full", offline.length ? "bg-hot" : "bg-online")} />
          <span>
            <span className="tnum text-foreground">{online.length}</span>
            <span className="tnum"> / {nodes.length}</span> {t("台在线")}
            {offline.length > 0 && <span className="text-hot"> · {t("{n} 台离线", { n: offline.length })}</span>}
          </span>
        </span>
        {wrong.slice(0, NAMED).map(({ node, found }) => (
          <span key={node.id} className="flex min-w-0 max-w-full flex-wrap items-baseline gap-x-2">
            <NodeName node={node} {...link} />
            <span className="tnum min-w-0">
              {found.map(({ text, tone }, i) => (
                <span key={text} className={tone === "hot" ? "text-hot" : "text-warn"}>{i > 0 && " · "}{text}</span>
              ))}
            </span>
          </span>
        ))}
        {wrong.length > NAMED && (
          <button type="button" onClick={showNodeList} className={cn(NAME_CONTROL, "tnum pointer-coarse:-my-1.5 pointer-coarse:py-1.5")}>
            {t("另有 {n} 台有问题", { n: wrong.length - NAMED })}
          </button>
        )}
        {busiest && (
          <span className="flex min-w-0 max-w-full flex-wrap items-baseline gap-x-1.5 gap-y-1 max-[25rem]:w-full">
            <span className="shrink-0">{busiest.label}</span>
            <NodeName node={busiest.node} {...link} />
            {busiest.rx !== undefined || busiest.tx !== undefined ? (
              <span
                className="tnum inline-flex shrink-0 items-center gap-2 self-center whitespace-nowrap text-foreground"
                data-tip={busiest.tip}
              >
                <span className="inline-flex items-center gap-0.5">
                  <InIcon className="size-3 text-rx" />
                  {rate(busiest.rx)}
                </span>
                <span className="inline-flex items-center gap-0.5">
                  <OutIcon className="size-3 text-tx" />
                  {rate(busiest.tx)}
                </span>
              </span>
            ) : (
              <span className={cn("tnum shrink-0", busiest.hot && "text-hot")} data-tip={busiest.tip}>
                {busiest.text}
              </span>
            )}
          </span>
        )}
      </div>

      <div className={cn(grid, "mt-4 gap-y-4 sm:mt-7")}>
        {[
          { label: tk("实时下行"), value: now?.rx ?? null, Icon: InIcon, tone: "text-rx" },
          { label: tk("实时上行"), value: now?.tx ?? null, Icon: OutIcon, tone: "text-tx" },
        ].map(({ label, value, Icon, tone }) => (
          <div key={label} className={COLUMN}>
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Icon className={cn("size-3.5", tone)} />
              {t(label)}
            </div>
            <div className="mt-1.5 text-[clamp(1.375rem,7vw,1.875rem)]/none font-medium tracking-tight sm:text-4xl/none md:text-5xl/none">
              {value === null ? <Figure text="—" /> : <RollingFigure value={value} format={rate} />}
            </div>
          </div>
        ))}
      </div>
      <HeroWake series={history} />

      <dl className={cn(grid, "mt-5 gap-y-3 sm:mt-8 sm:gap-y-6")}>
        {showTraffic && (
          <Stat label={t("本月流量")} foot={<>{t("累计")} <InOut rx={add((n) => n.total_rx)} tx={add((n) => n.total_tx)} /></>}>
            <span className="tnum max-sm:text-base/none">
              <InOut rx={add((n) => n.month_rx)} tx={add((n) => n.month_tx)} quiet="text-muted-foreground" />
            </span>
          </Stat>
        )}
        {showExpiry && <Stat
          label={t("最近到期")}
          foot={next ? (
            <span className="block font-sans">
              <NodeName node={next.node} {...link} block />
            </span>
          ) : t("都没有到期日")}
        >
          {next ? (
            <span className={cn("tnum", next.days < 0 ? "text-hot" : next.days <= 7 && "text-warn")}>
              {next.days < 0 ? t("已过期 {n} 天", { n: -next.days }) : next.days === 0 ? t("今天到期") : t("{n} 天后", { n: next.days })}
            </span>
          ) : "—"}
        </Stat>}
        {showCost && (
          <Stat label={t("月均支出")} foot={spend.count ? spent.second : t("还没有填写价格")}>
            <span className="tnum">{spend.count ? spent.first : "—"}</span>
          </Stat>
        )}
        {showRemaining && (
          <Stat label={t("剩余价值")} foot={kept.second}>
            <span className="tnum">{kept.first}</span>
          </Stat>
        )}
      </dl>

      {(spend.count > 0 || showRemaining) && (
        <p className="tnum mt-5 max-sm:mt-2 text-[11px] text-muted-foreground">
          {t("汇率")} 1 USD = ¥{(usd ?? 0).toFixed(4)} · {rates.live ? t("{date} 更新", { date: rates.date.slice(5) }) : t("参考值，未取到当日汇率")}
          {[...new Set([...spend.missing, ...left.missing])].length > 0 &&
            ` · ${t("{list} 无汇率，未计入", { list: [...new Set([...spend.missing, ...left.missing])].join(t("、")) })}`}
        </p>
      )}
    </div>
  )
}

export const Hero = memo(function Hero({ nodes, scope, region, onRegion, onOpen, onPrefetch, summary, globe, cost, rates, primary, peak = "cpu" }: NodeLink & {
  nodes: Node[]
  scope: Node[]
  region: string | null
  onRegion: (code: string | null) => void
  summary: boolean
  globe: boolean
  cost: boolean
  rates: Rates
  primary: "CNY" | "USD"
  peak?: HeroPeak
}) {
  const showGlobe = globe && scope.some((n) => n.country)
  if (!summary && !showGlobe) return <div className="h-24" />
  return (
    <section
      aria-label={t("概览")}
      data-scene-overview=""
      data-no-globe={showGlobe ? undefined : ""}
      className={cn(
        "relative mx-auto grid w-full max-w-[1320px] items-center gap-x-10 gap-y-3 px-4 pt-4 pb-8 max-sm:pt-2 max-sm:pb-4 sm:gap-y-10 sm:px-6 sm:pb-12 lg:pt-6 lg:pb-14 xl:gap-x-16 [.tall-scene_&]:pb-16 [.tall-scene_&]:min-[30rem]:pb-20 [.tall-scene_&]:sm:pb-28 [.tall-scene_&]:lg:pb-36 [.tall-scene_&]:xl:pb-32",
        summary && showGlobe && "lg:grid-cols-[minmax(0,1fr)_auto]",
      )}
    >
      {summary && <Overview nodes={nodes} cost={cost} rates={rates} primary={primary} peak={peak} onOpen={onOpen} onPrefetch={onPrefetch} />}
      {showGlobe && <Regions nodes={scope} selected={region} onPick={onRegion} />}
    </section>
  )
})
