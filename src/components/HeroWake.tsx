import { useId } from "react"
import { evenGrain, SPEED_GAP, SPEED_WINDOW, type throughput } from "@/lib/api"
import { rate } from "@/lib/format"
import { t } from "@/lib/i18n"
import { cn } from "@/lib/utils"

type Sample = ReturnType<typeof throughput>[number]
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
  if (!latest) return null
  const runs: Sample[][] = []
  for (const sample of series) {
    const run = runs.at(-1)
    if (run && sample.at - run[run.length - 1].at <= SPEED_GAP) run.push(sample)
    else runs.push([sample])
  }
  const continuous = runs.filter((run) => run.length > 1)
  if (!continuous.length) return null

  const live = continuous.at(-1)?.at(-1) === latest
  const measured = continuous.flat()
  const peak = {
    rx: Math.max(...measured.map((s) => s.rx)),
    tx: Math.max(...measured.map((s) => s.tx)),
  }
  const top = Math.max(peak.rx, peak.tx, 1)
  const across = (at: number) => Math.max(0, 100 - (latest.at - at) * 100 / SPEED_WINDOW)
  // Keep each run's endpoints so the smoothed line still reaches the latest rate.
  const samples = continuous.map((run) => [run[0], ...evenGrain(run.slice(1, -1)), run[run.length - 1]])
  const side = (key: "rx" | "tx", direction: 1 | -1) => {
    const height = (s: Sample) => WATER + direction * s[key] / top * REACH
    const points = samples.map((run) => run.map((s): Point => [across(s.at), height(s)]))
    const lines = points.map(curve)
    return {
      line: lines.join(" "),
      area: points.map((line, i) => `${lines[i]} L${line[line.length - 1][0]},${WATER} L${line[0][0]},${WATER} Z`).join(" "),
      now: height(latest),
    }
  }
  return {
    up: side("tx", -1),
    down: side("rx", 1),
    water: [0, ...continuous.flatMap((run) => [across(run[0].at), across(run[run.length - 1].at)]), 100],
    peak,
    live,
  }
}

export function HeroWake({ series }: { series: Sample[] }) {
  const ids = useId()
  const drawn = drawWake(series)
  const water = drawn?.water ?? [0, 100]
  const first = water[1]
  const fade = Math.min(14, (water[2] - first) / 2)
  return (
    <div className="mt-3 sm:mt-4">
      <div className="relative h-14 sm:h-20" aria-hidden>
        {water.slice(1).map((to, i) => to > water[i] && (
          <div
            key={i}
            className={cn("absolute inset-x-0 top-1/2 border-t", i % 2 ? "border-foreground/20" : "border-dashed border-foreground/35")}
            style={drawn ? { clipPath: `inset(-1px ${100 - to}% -1px ${water[i]}%)` } : undefined}
          />
        ))}
        {drawn && (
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
            {drawn.live && (
              <>
                <span className="absolute -right-0.75 size-1.5 -translate-y-1/2 rounded-full bg-tx" style={{ top: `min(${drawn.up.now}%, ${WATER}% - 3px)` }} />
                <span className="absolute -right-0.75 size-1.5 -translate-y-1/2 rounded-full bg-rx" style={{ top: `max(${drawn.down.now}%, ${WATER}% + 3px)` }} />
              </>
            )}
          </>
        )}
      </div>
      <div className="mt-1.5 flex flex-wrap justify-between gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground">
        {drawn ? (
          <>
            <span>{t("十分钟前")}</span>
            <span className="tnum">{t("最高 ↓ {rx} ↑ {tx}", { rx: rate(drawn.peak.rx), tx: rate(drawn.peak.tx) })}</span>
            <span>{t("现在")}</span>
          </>
        ) : t("正在记录实时网速曲线…")}
      </div>
    </div>
  )
}
