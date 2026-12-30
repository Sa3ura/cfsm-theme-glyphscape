import { useId } from "react"
import { grainDirection, SPEED_GAP, SPEED_WINDOW, type SpeedPoint as Sample } from "@/lib/api"
import { rate } from "@/lib/format"
import { t } from "@/lib/i18n"

type Point = [x: number, y: number]
const WATER = 50
const REACH = 46

function curve(points: Point[]) {
  let path = `M${points[0][0]},${points[0][1]}`
  for (let i = 0; i < points.length - 1; i++) {
    const [x, y] = points[i]
    const [nextX, nextY] = points[i + 1]
    const third = (nextX - x) / 3
    path += ` C${x + third},${y} ${nextX - third},${nextY} ${nextX},${nextY}`
  }
  return path
}

function drawWake(series: Sample[]) {
  const latest = series.at(-1)
  const first = series.find((s) => s.sampledBefore || s.rx !== null || s.tx !== null)
  if (!latest || !first) return null
  const span = Math.min(SPEED_WINDOW, latest.at - first.at)
  if (span <= 0) return null
  const from = latest.at - span
  const across = (at: number) => (at - from) * 100 / span
  const runs: Record<"rx" | "tx", Sample[][]> = { rx: [], tx: [] }
  const peak: Record<"rx" | "tx", number | null> = { rx: null, tx: null }
  const water = [0]
  let readings = 0
  let top = 1
  let prev: Sample | undefined
  for (const sample of series) {
    if (sample.at < from) continue
    if (sample.rx !== null || sample.tx !== null) readings++
    let connected = false
    for (const key of ["rx", "tx"] as const) {
      const value = sample[key]
      if (value === null) continue
      // An isolated report counts for the label, but cannot scale or join a line.
      peak[key] = Math.max(peak[key] ?? 0, value)
      if (!prev || prev[key] === null || sample.at - prev.at > SPEED_GAP) continue
      const last = runs[key].at(-1)
      if (last?.at(-1) === prev) last.push(sample)
      else runs[key].push([prev, sample])
      top = Math.max(top, prev[key], value)
      connected = true
    }
    if (connected && prev) {
      const left = across(prev.at)
      if (water.length > 1 && water.at(-1) === left) water.pop()
      else water.push(left)
      water.push(across(sample.at))
    }
    prev = sample
  }
  if (readings < 2) return null
  water.push(100)
  // Scale the averaging interval too: a fixed 10 s bin erases most of a short trace.
  const grain = span <= 60_000 ? 1_000 : span <= 120_000 ? 2_000 : span <= 300_000 ? 5_000 : 10_000
  const side = (key: "rx" | "tx", direction: 1 | -1) => {
    const height = (value: number) => WATER + direction * value / top * REACH
    const points = runs[key].map((run) => {
      const samples = grainDirection(run, (p) => p[key], grain)
      return samples.map((s): Point => [across(s.at), height(s.value)])
    })
    const lines = points.map(curve)
    return {
      line: lines.join(" "),
      area: points.map((line, i) => `${lines[i]} L${line[line.length - 1][0]},${WATER} L${line[0][0]},${WATER} Z`).join(" "),
      now: runs[key].at(-1)?.at(-1) === latest && latest[key] !== null ? height(latest[key]) : null,
    }
  }
  return { up: side("tx", -1), down: side("rx", 1), water, peak, span }
}

function startLabel(span: number) {
  if (span >= SPEED_WINDOW) return t("十分钟前")
  if (span < 60_000) return t("{n} 秒前", { n: Math.max(1, Math.floor(span / 1_000)) })
  const minutes = Math.floor(span / 60_000)
  const seconds = Math.floor(span / 1_000) % 60
  return seconds ? t("{m}分{s}秒前", { m: minutes, s: seconds }) : t("{n} 分钟前", { n: minutes })
}

/** Each pair is a separate subpath, even when the feed drops out every few seconds. */
function waterline(edges: number[], start: number) {
  let d = ""
  for (let i = start; i + 1 < edges.length; i += 2) {
    if (edges[i + 1] > edges[i]) d += `M${edges[i]},${WATER}H${edges[i + 1]}`
  }
  return d
}

export function HeroWake({ series }: { series: Sample[] }) {
  const ids = useId()
  const drawn = drawWake(series)
  const water = drawn?.water ?? [0, 100]
  const first = drawn?.water[1] ?? 0
  const firstEnd = drawn?.water[2] ?? 100
  const fade = Math.min(14, (firstEnd - first) / 2)
  return (
    <div className="mt-3 sm:mt-4">
      <div className="relative h-14 sm:h-20" aria-hidden>
        {water.length > 2 ? (
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full" fill="none">
            <path d={waterline(water, 0)} className="stroke-foreground/35" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />
            <path d={waterline(water, 1)} className="stroke-foreground/20" vectorEffect="non-scaling-stroke" />
          </svg>
        ) : <div className="absolute inset-x-0 top-1/2 border-t border-dashed border-foreground/35" />}
        {drawn && water.length > 2 && (
          <>
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full" style={{ maskImage: `linear-gradient(to right, transparent ${first}%, #000 ${first + fade}%)` }}>
              <defs>
                <linearGradient id={`${ids}-tx`} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2={WATER}>
                  <stop offset="0" stopColor="var(--tx)" stopOpacity="0.3" />
                  <stop offset="1" stopColor="var(--tx)" stopOpacity="0.03" />
                </linearGradient>
                <linearGradient id={`${ids}-rx`} gradientUnits="userSpaceOnUse" x1="0" y1="100" x2="0" y2={WATER}>
                  <stop offset="0" stopColor="var(--rx)" stopOpacity="0.3" />
                  <stop offset="1" stopColor="var(--rx)" stopOpacity="0.03" />
                </linearGradient>
              </defs>
              <path d={drawn.up.area} fill={`url(#${ids}-tx)`} />
              <path d={drawn.down.area} fill={`url(#${ids}-rx)`} />
              <path d={drawn.up.line} fill="none" stroke="var(--tx)" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
              <path d={drawn.down.line} fill="none" stroke="var(--rx)" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
            </svg>
            {drawn.up.now !== null && (
              <span className="absolute -right-0.75 size-1.5 -translate-y-1/2 rounded-full bg-tx" style={{ top: `min(${drawn.up.now}%, ${WATER}% - 3px)` }} />
            )}
            {drawn.down.now !== null && (
              <span className="absolute -right-0.75 size-1.5 -translate-y-1/2 rounded-full bg-rx" style={{ top: `max(${drawn.down.now}%, ${WATER}% + 3px)` }} />
            )}
          </>
        )}
      </div>
      <div className="mt-1.5 flex flex-wrap justify-between gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground">
        {drawn ? (
          <>
            <span>{startLabel(drawn.span)}</span>
            <span className="tnum">{t("最高 ↓ {rx} ↑ {tx}", { rx: rate(drawn.peak.rx), tx: rate(drawn.peak.tx) })}</span>
            <span>{t("现在")}</span>
          </>
        ) : series.at(-1)?.rx != null || series.at(-1)?.tx != null ? t("正在记录实时网速曲线…") : t("暂无实时网速数据")}
      </div>
    </div>
  )
}
