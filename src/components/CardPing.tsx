import { createContext, memo, useContext, useMemo } from "react"

import type { Node } from "@/lib/api"
import { getCfsmCarriers, isProbeHiddenValue } from "@/lib/cfsmAdapter"
import { blockTier, MID_MS, SLOW_MS } from "@/lib/latency"
import { cn } from "@/lib/utils"

export type PingSettings = { show: boolean; probes: string; hours?: number }
export const PingConfig = createContext<PingSettings>({ show: true, probes: "", hours: 2 })

export type ProbeLine = {
  id: number
  key: string
  name: string
  /** Latest round trip in ms, null for a timeout, undefined when no samples exist. */
  latest: number | null | undefined
  /** Latest packet loss percentage, null for timeout, undefined if unavailable. */
  loss: number | null | undefined
  slots: (number | null | undefined)[]
  slotTimes: (number | undefined)[]
  typical: number | null
}

const median = (xs: number[]) => {
  if (!xs.length) return null
  const s = [...xs].sort((a, b) => a - b)
  return s.length % 2 ? s[s.length >> 1] : (s[(s.length >> 1) - 1] + s[s.length >> 1]) / 2
}

const toMetricNumber = (v: unknown): number | null | undefined => {
  if (v === null) return null
  if (isProbeHiddenValue(v as number | string | null | false | undefined)) return undefined
  const n = Number(v)
  return Number.isFinite(n) ? Math.max(0, n) : undefined
}

export function buildNodeProbeLines(node: Node, wanted: string): ProbeLine[] {
  const allowWindowBlocks = node.sysConfig?.show_three_net_details !== false
  const carriers = getCfsmCarriers(node.siteConfig)
  const server = node.cfsmServer
  const pingWindow = allowWindowBlocks && Array.isArray(node.cfsmPing) ? node.cfsmPing : []
  const lossWindow = allowWindowBlocks && Array.isArray(node.cfsmLoss) ? node.cfsmLoss : []

  const candidates = carriers.filter((c) => {
    const livePing = server[c.pingField] as number | null | false | undefined
    const liveLoss = server[c.lossField] as number | null | false | undefined
    const winHas =
      allowWindowBlocks &&
      c.windowKey !== undefined &&
      pingWindow.some((pt) => !isProbeHiddenValue(pt[c.windowKey!]))
    return !isProbeHiddenValue(livePing) || !isProbeHiddenValue(liveLoss) || winHas
  })

  if (!candidates.length) return []

  const names = wanted
    .split(/[,，\n]/)
    .map((s) => s.trim())
    .filter(Boolean)

  let selected = candidates
  if (names.length > 0) {
    const matched = names.flatMap((n) =>
      candidates.filter((c) => c.name === n || c.name.includes(n) || c.key.toUpperCase() === n.toUpperCase()).slice(0, 1)
    )
    selected = matched.length ? [...new Set(matched)] : candidates.slice(0, 3)
  } else {
    selected = candidates.slice(0, 4)
  }

  return selected.map((c) => {
    const livePing = server[c.pingField] as number | null | false | undefined
    const liveLoss = server[c.lossField] as number | null | false | undefined

    let slots: (number | null | undefined)[] = []
    let slotTimes: (number | undefined)[] = []

    if (allowWindowBlocks && c.windowKey && pingWindow.length > 0) {
      const slice = pingWindow.slice(-20)
      const pad = Math.max(0, 20 - slice.length)
      slots = [
        ...Array<undefined>(pad).fill(undefined),
        ...slice.map((pt) => toMetricNumber(pt[c.windowKey!])),
      ]
      slotTimes = [
        ...Array<undefined>(pad).fill(undefined),
        ...slice.map((pt) => (Number.isFinite(pt.ts) ? Number(pt.ts) : undefined)),
      ]
    }

    // Determine latest reading (prefer explicit livePing when not false/undefined, else last window point)
    let latest: number | null | undefined = toMetricNumber(livePing)
    if (latest === undefined && allowWindowBlocks && c.windowKey && pingWindow.length > 0) {
      latest = toMetricNumber(pingWindow[pingWindow.length - 1]?.[c.windowKey])
    }

    let loss: number | null | undefined = toMetricNumber(liveLoss)
    if (loss === undefined && allowWindowBlocks && c.windowKey && lossWindow.length > 0) {
      const vals = lossWindow
        .map((pt) => toMetricNumber(pt[c.windowKey!]))
        .filter((v): v is number => typeof v === "number")
      if (vals.length > 0) {
        loss = vals[vals.length - 1]
      }
    }

    const answered = slots.filter((v): v is number => typeof v === "number" && Number.isFinite(v))

    return {
      id: c.id,
      key: c.key,
      name: c.name,
      latest,
      loss,
      slots,
      slotTimes,
      typical: median(answered),
    }
  })
}

export function usePingRanks(
  nodes: Node[],
  active: boolean,
  settings: PingSettings
): ReadonlyMap<string, number | null> {
  const { show, probes } = settings
  return useMemo(() => {
    const map = new Map<string, number | null>()
    if (!active || !show) return map
    for (const n of nodes) {
      const lines = buildNodeProbeLines(n, probes)
      if (!lines.length) continue
      const answered = lines.map((l) => l.latest).filter((v): v is number => typeof v === "number")
      const timeouts = lines.filter((l) => l.latest === null).length
      if (answered.length) {
        const mean = answered.reduce((sum, v) => sum + v, 0) / answered.length
        map.set(n.id, timeouts * 10_000 + mean)
      } else if (timeouts > 0) {
        map.set(n.id, Infinity)
      }
    }
    return map
  }, [nodes, active, show, probes])
}

const TONES = {
  ok: ["bg-online/60", "bg-online/85", "bg-online"],
  warn: ["bg-warn/60", "bg-warn/85", "bg-warn"],
  hot: ["bg-hot/65", "bg-hot/85", "bg-hot"],
  timeout: ["bg-hot", "bg-hot", "bg-hot"],
  none: ["bg-foreground/10", "bg-foreground/10", "bg-foreground/10"],
} as const

function shade(v: number | null | undefined, typical: number | null): string {
  const { tone, depth } = blockTier(v, typical)
  return TONES[tone][depth]
}

function latencyTone(v: number | null | undefined): string {
  if (v === undefined) return "text-muted-foreground"
  if (v === null || v >= SLOW_MS) return "text-hot"
  if (v >= MID_MS) return "text-warn"
  return "[color:color-mix(in_srgb,var(--online)_80%,var(--foreground))]"
}

function lossTone(loss: number): string {
  if (loss >= 10) return "text-hot"
  if (loss >= 3) return "text-warn"
  return "text-muted-foreground"
}

const ms = (v: number | null | undefined) =>
  v === undefined ? "—" : v === null ? "超时" : `${Math.round(v)} ms`

function hhmm(tsMs: number | undefined): string {
  if (!tsMs) return "近期"
  const normalized = tsMs < 1e12 ? tsMs * 1000 : tsMs
  const d = new Date(normalized)
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`
}

function ProbeRow({ line, hours }: { line: ProbeLine; hours: number }) {
  const lossNum = typeof line.loss === "number" ? line.loss : 0
  const lossSuffix =
    line.loss === null ? " · 丢包 超时" : lossNum > 0 ? ` · 丢包 ${lossNum.toFixed(1)} %` : ""
  const summary = `近 ${hours} 小时窗口 · 常态 ${line.typical === null ? "—" : ms(line.typical)}${lossSuffix}\n绿 <${MID_MS} ms · 黄 ${MID_MS}–${SLOW_MS} ms · 红 ≥${SLOW_MS} ms / 超时`

  return (
    <div className="grid grid-cols-[4.25rem_minmax(0,1fr)_5.25rem] items-center gap-2 text-xs">
      <span
        className="truncate text-muted-foreground transition-colors group-hover/ping:text-foreground"
        data-tip={`${line.name} · ${summary}`}
      >
        {line.name}
      </span>
      <span
        className="-mr-px flex h-2.5 min-w-0"
        role="img"
        aria-label={`${line.name} 延迟色块，绿顺畅、黄偏高、红较慢或超时`}
      >
        {line.slots.map((v, i) => (
          <span
            key={i}
            className="h-full min-w-0 flex-1 pr-px"
            data-tip={`${hhmm(line.slotTimes[i])} · ${v === undefined ? "无数据" : ms(v)}`}
          >
            <span className={cn("block h-full w-full rounded-[1px]", shade(v, line.typical))} />
          </span>
        ))}
      </span>
      <span className={cn("tnum text-right whitespace-nowrap", latencyTone(line.latest))} data-tip={summary}>
        {ms(line.latest)}
        {line.loss === null ? (
          <span className="ml-1 text-[10px] text-hot">丢</span>
        ) : lossNum >= 1 ? (
          <span className={cn("ml-1 text-[10px]", lossTone(lossNum))}>{Math.round(lossNum)}%</span>
        ) : null}
      </span>
    </div>
  )
}

function CompactPingGrid({ lines, hours }: { lines: ProbeLine[]; hours: number }) {
  return (
    <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
      {lines.map((line) => {
        const lossNum = typeof line.loss === "number" ? line.loss : 0
        const lossSuffix =
          line.loss === null ? " · 丢包 超时" : lossNum > 0 ? ` · 丢包 ${lossNum.toFixed(1)} %` : ""
        const summary = `${line.name} · 实时延迟（近 ${hours} 小时详细曲线请点击查看）${lossSuffix}\n绿 <${MID_MS} ms · 黄 ${MID_MS}–${SLOW_MS} ms · 红 ≥${SLOW_MS} ms / 超时`
        return (
          <div key={line.key} className="flex min-w-0 items-center justify-between gap-2" data-tip={summary}>
            <span className="truncate text-muted-foreground transition-colors group-hover/ping:text-foreground">
              {line.name}
            </span>
            <span className={cn("tnum shrink-0 whitespace-nowrap", latencyTone(line.latest))}>
              {ms(line.latest)}
              {line.loss === null ? (
                <span className="ml-1 text-[10px] text-hot">丢</span>
              ) : lossNum >= 1 ? (
                <span className={cn("ml-1 text-[10px]", lossTone(lossNum))}>{Math.round(lossNum)}%</span>
              ) : null}
            </span>
          </div>
        )
      })}
    </div>
  )
}

export type OpenNode = (id: string, tab?: "resources" | "latency") => void

/**
 * Node card latency block: strictly computed synchronously from /api/servers 20-point
 * sliding window & latest ping/loss fields. Never polls history API from cards.
 * When `show_three_net_details` is off or `ping[]` is empty, renders compact live
 * scalar readings without drawing fabricated history blocks.
 */
export const CardPing = memo(function CardPing({ node, onOpen }: { node: Node; onOpen?: OpenNode }) {
  const { show, probes, hours = 2 } = useContext(PingConfig)
  if (!show) return null
  const lines = buildNodeProbeLines(node, probes)
  if (!lines.length) return null
  const clickable = !!onOpen
  const hasWindowBlocks = lines.some((l) => l.slots.length > 0)

  return (
    <div className="mt-3 border-t pt-2">
      <div
        role={clickable ? "button" : undefined}
        tabIndex={clickable ? 0 : undefined}
        aria-label={clickable ? "查看网络延迟图表" : undefined}
        onClick={clickable ? (e) => { e.stopPropagation(); onOpen(node.id, "latency") } : undefined}
        onKeyDown={clickable ? (e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault()
            e.stopPropagation()
            onOpen(node.id, "latency")
          }
        } : undefined}
        className={cn(
          "space-y-1.5 rounded-md pt-1",
          clickable && "group/ping -mx-1.5 -mb-1 cursor-pointer px-1.5 pb-1 transition-colors outline-none hover:bg-secondary/50 focus-visible:ring-[3px] focus-visible:ring-ring/50",
        )}
      >
        {hasWindowBlocks ? (
          lines.map((l) => {
            const aligned =
              l.slots.length > 0
                ? l
                : {
                    ...l,
                    slots: [...Array<undefined>(19).fill(undefined), l.latest],
                    slotTimes: [...Array<undefined>(19).fill(undefined), node.last_seen > 0 ? node.last_seen * 1000 : undefined],
                  }
            return <ProbeRow key={l.key} line={aligned} hours={hours} />
          })
        ) : (
          <CompactPingGrid lines={lines} hours={hours} />
        )}
      </div>
    </div>
  )
})

export const PingCell = memo(function PingCell({ node, onOpen }: { node: Node; onOpen?: OpenNode }) {
  const { show, probes } = useContext(PingConfig)
  const lines = show ? buildNodeProbeLines(node, probes) : []
  const clickable = !!onOpen && lines.length > 0
  const cellTip = lines.length
    ? `${lines
        .map((l) => {
          const lossStr =
            l.loss === null ? " · 丢包 超时" : typeof l.loss === "number" && l.loss >= 1 ? ` · 丢包 ${l.loss.toFixed(1)} %` : ""
          return `${l.name} ${ms(l.latest)}${lossStr}`
        })
        .join("\n")}${clickable ? "\n点击查看延迟图表" : ""}`
    : undefined

  return (
    <div
      role={clickable ? "button" : undefined}
      tabIndex={clickable ? 0 : undefined}
      aria-label={clickable ? "查看网络延迟图表" : undefined}
      data-tip={cellTip}
      onClick={clickable ? (e) => { e.stopPropagation(); onOpen(node.id, "latency") } : undefined}
      onKeyDown={clickable ? (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault()
          e.stopPropagation()
          onOpen(node.id, "latency")
        }
      } : undefined}
      className={cn(
        "tnum min-w-0 text-xs",
        clickable && "group/ping -mx-1.5 cursor-pointer rounded-md px-1.5 py-1 transition-colors outline-none hover:bg-secondary focus-visible:ring-[3px] focus-visible:ring-ring/50",
      )}
    >
      {!show ? null : lines.length ? (
        <>
          <div className="truncate">
            {lines.map((l, i) => (
              <span key={l.key} className={latencyTone(l.latest)}>
                {i > 0 && <span className="text-muted-foreground"> · </span>}
                {l.latest === undefined ? "—" : l.latest === null ? "超时" : Math.round(l.latest)}
              </span>
            ))}
            {lines.some((l) => typeof l.latest === "number") && <span className="text-muted-foreground"> ms</span>}
          </div>
          <div className="mt-0.5 truncate text-[11px] text-muted-foreground transition-colors group-hover/ping:text-foreground">
            {lines.map((l) => l.name).join(" · ")}
          </div>
        </>
      ) : (
        <span className="text-muted-foreground">—</span>
      )}
    </div>
  )
})

export function PingSummaryLines({ lines, onClick }: { lines: ProbeLine[]; onClick?: () => void }) {
  if (!lines.length) return null
  const content = lines.map((l, i) => (
    <span key={l.key}>
      {i > 0 && <span className="text-muted-foreground"> · </span>}
      <span className="whitespace-nowrap">
        <span className="text-muted-foreground">{l.name} </span>
        <span className={latencyTone(l.latest)}>{ms(l.latest)}</span>
        {l.loss === null ? (
          <span className="ml-1 text-[11px] text-hot">(丢包超时)</span>
        ) : typeof l.loss === "number" && l.loss > 0 ? (
          <span className={cn("ml-1 text-[11px]", lossTone(l.loss))}>({l.loss.toFixed(1)}%)</span>
        ) : null}
      </span>
    </span>
  ))
  if (!onClick) return <span>{content}</span>
  return (
    <button
      type="button"
      onClick={onClick}
      data-tip="查看网络延迟图表"
      className="cursor-pointer rounded-sm text-right outline-none hover:underline hover:decoration-border hover:underline-offset-4 focus-visible:ring-[3px] focus-visible:ring-ring/50"
    >
      {content}
    </button>
  )
}

export function PingSummary({ node, onClick }: { node: Node; onClick?: () => void }) {
  const { show, probes } = useContext(PingConfig)
  const lines = useMemo(() => (show ? buildNodeProbeLines(node, probes) : []), [show, node, probes])
  if (!show || !lines.length) return null
  return <PingSummaryLines lines={lines} onClick={onClick} />
}
