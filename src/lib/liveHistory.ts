import type { Node } from './api'
import { getCfsmCarriers, isProbeHiddenValue, type MappedHistory } from './cfsmAdapter'
import { normalizeTsMs } from './cfsmWs'

/**
 * The longest range the detail page's charts keep moving with the live push. Up
 * to an hour the hub keeps up to 160 rows, each a report as it came in, so a
 * point a report wide (a minute or so) lands among rows like it. Past an hour it
 * keeps one row in each of `long_history_points` slices -- 3 minutes wide at 6
 * hours, 84 at a week -- and a page would have to stay open that long for one
 * new point, so those ranges stay as they were read.
 */
export const LIVE_MAX_HOURS = 1

/** Whether `hours` is a range the live push carries on. */
export const isLiveRange = (hours: number) => hours <= LIVE_MAX_HOURS

/** The API encodes ten minutes as 0.167 hours. The plot still spans exactly 600 seconds. */
export const historySeconds = (hours: number) => hours === 0.167 ? 600 : hours * 3600

/**
 * Samples kept: the longest live range and a margin, for a history read a while
 * ago. About four thousand at one a second.
 */
const KEEP_MS = (LIVE_MAX_HOURS * 60 + 5) * 60_000

export type LiveProbe = { id: number; name: string; latency: number | null; loss: number }

/** One push's worth of what the charts draw, in the units `mapHistoryToGlyphscape` gives them. */
export type LiveSample = {
  /** The sample's own time (ms), on the clock the history's timestamps come from. */
  ts: number
  cpu: number
  mem_used: number
  swap_used: number
  disk_used: number
  net_rx?: number
  net_tx?: number
  tcp: number
  udp: number
  procs: number
  probes: LiveProbe[]
}

/**
 * What `node` holds now, as a chart sample, or null for a node with nothing
 * current to draw: offline (its figures are the last it sent), or never reported.
 *
 * Placed at the sample's own time rather than when it arrived: the history is
 * stamped by the agent's clock, and an agent running a minute fast would
 * otherwise draw its live points a minute behind its last stored one. Probes
 * follow `mapHistoryToGlyphscape`: a hidden one (`false`) is left out, a timeout
 * (`null`) kept with full loss, and 0 ms is a reading.
 */
export function liveSample(node: Node): LiveSample | null {
  const m = node.metrics
  if (!node.online || !m) return null
  const s = node.cfsmServer
  const ts = normalizeTsMs(s.timestamp) || normalizeTsMs(s.last_updated)
  if (!ts) return null
  const probes = getCfsmCarriers(node.siteConfig, s.ping_names).flatMap((c): LiveProbe[] => {
    const ping = s[c.pingField] as number | string | null | false | undefined
    if (isProbeHiddenValue(ping)) return []
    const latency = ping === null ? null : Math.max(0, Number(ping))
    if (latency !== null && !Number.isFinite(latency)) return []
    const loss = s[c.lossField]
    const lossNum = typeof loss === 'number' && Number.isFinite(loss) ? Math.max(0, loss) : latency === null ? 100 : 0
    return [{ id: c.id, name: c.name, latency, loss: lossNum }]
  })
  return {
    ts,
    cpu: m.cpu,
    mem_used: m.mem_used,
    swap_used: m.swap_used,
    disk_used: m.disk_used,
    net_rx: m.net_rx,
    net_tx: m.net_tx,
    tcp: m.tcp,
    udp: m.udp,
    procs: m.procs,
    probes,
  }
}

/**
 * How far behind the last sample a snapshot reload can hand one back: the hub
 * stamps a node with its last report, which the live samples may have passed
 * by a report or so (agents report every minute or two).
 */
const REPLAY_MS = 150_000

/**
 * `samples` with `next` added. A sample at the time of the last replaces it (the
 * same push, re-read: a report's fields landing on its last sample, or the node
 * aged offline). An older one at the time of one held, or less than
 * `REPLAY_MS` behind the last, is a snapshot reload handing back a report the
 * live samples have passed, and is dropped. One older still is the agent's
 * clock set back: the samples after it were on the wrong clock and go, or every
 * later sample would be dropped until the clock caught up again.
 */
export function addSample(samples: LiveSample[], next: LiveSample | null): LiveSample[] {
  if (!next) return samples
  const last = samples[samples.length - 1]
  if (last && next.ts < last.ts) {
    if (next.ts >= last.ts - REPLAY_MS || samples.some((s) => s.ts === next.ts)) return samples
    return [...samples.filter((s) => s.ts < next.ts && s.ts >= next.ts - KEEP_MS), next]
  }
  const kept = last && next.ts === last.ts ? samples.slice(0, -1) : samples
  const from = next.ts - KEEP_MS
  let i = 0
  while (i < kept.length && kept[i].ts < from) i++
  return [...kept.slice(i), next]
}

/**
 * How stale the hub's answer for a range up to an hour can be: it caches one for
 * a minute, or two at the hour (`getCacheDuration`), so its last row can be that
 * much, and a report, older than the page.
 */
const HISTORY_CACHE_S = 120

/**
 * `MappedHistory` with, in `joined`, the last history row's time and the first
 * live point's (seconds) where the hole between them is the hub's cache rather
 * than the node going quiet: drawn on across, and counted as reporting.
 */
export type LiveHistory = MappedHistory & {
  joined?: [number, number]
  /** Raw report times (ms) for uptime and chart breaks, independent of bucket ends. */
  reports?: number[]
  reportJoinedAt?: number
}

export function reportingTimes(data: LiveHistory): number[] {
  return data.reports ?? data.metrics.map((row) => row.ts * 1000)
}

type Metric = MappedHistory['metrics'][number]
type Ping = MappedHistory['ping'][number]

function bucketRate(bucket: LiveSample[], key: 'net_rx' | 'net_tx') {
  let total = 0
  let count = 0
  let peak = 0
  for (const sample of bucket) {
    const rate = sample[key]
    if (rate === undefined) continue
    total += rate
    count++
    peak = Math.max(peak, rate)
  }
  return { mean: count ? total / count : undefined, peak: count ? peak : undefined }
}

/**
 * `history` carried on by the live samples taken since its last row, and cut to
 * the last `hours`, so the chart moves with the push instead of standing where
 * it was read.
 *
 * Samples arrive every second or two; the history's rows are `step` apart. Each
 * `step` after the last row is one point -- the means of the rates and CPU, the
 * last of the rest, at its last sample's time -- so the live end draws at the
 * history's density, and the point being filled moves with each push until the
 * next begins. A node whose history has no swap or counts gets none here either,
 * so a panel does not appear a minute after the page opened. With no history at
 * all the samples start it. Returns `history` itself when there is nothing to add.
 *
 * The samples begin when the page opened, and the history may end a cache's age
 * before that. A hole there no longer than the cache, which the page was not yet
 * listening through, is `joined`; one it heard as silence, or a longer one --
 * the node came back as the page opened -- stays a gap.
 */
export function withLive(history: MappedHistory, samples: LiveSample[], hours: number, includePing = true, offlineSeconds = 0): LiveHistory {
  const step = history.step ?? 60
  const anchor = history.metrics.length ? history.metrics[history.metrics.length - 1].ts : undefined
  const lastSample = samples[samples.length - 1]
  if (!lastSample) return history
  const end = Math.floor(lastSample.ts / 1000)
  if (anchor !== undefined && end <= anchor) return history
  // Move the boundary before averaging. An offline node's chart ends after its
  // last sample, so the first visible bucket may now include only its last row.
  const from = end + offlineSeconds - historySeconds(hours)

  // On whole seconds, as the points are placed: a bucket edge within a second
  // would put two points at one time.
  // Keep the original grid as the window slides. Only aggregate visible
  // samples, so a spike just before the boundary cannot enter the first mean.
  const origin = anchor ?? Math.floor(samples[0].ts / 1000) - step
  let start = samples.length - 1
  while (start > 0) {
    const ts = Math.floor(samples[start - 1].ts / 1000)
    if (ts < from || (anchor !== undefined && ts <= anchor)) break
    start--
  }
  const buckets: LiveSample[][] = []
  // At most one point before the window for drawing through the left edge.
  const previous = start > 0 ? samples[start - 1] : undefined
  const previousTs = previous && Math.floor(previous.ts / 1000)
  if (previous && previousTs !== undefined && previousTs >= from - step && previousTs > (anchor ?? -Infinity)) {
    buckets.push([previous])
  }
  let at = -1
  for (let i = start; i < samples.length; i++) {
    const s = samples[i]
    const k = Math.ceil((Math.floor(s.ts / 1000) - origin) / step)
    if (k !== at) {
      buckets.push([])
      at = k
    }
    buckets[buckets.length - 1].push(s)
  }

  const known = history.metrics
  const withSwap = !known.length || known.some((r) => r.swap_used !== undefined)
  const withCounts = !known.length || known.some((r) => r.tcp !== undefined || r.procs !== undefined)

  const metrics: Metric[] = []
  const ping: Ping[] = []
  const probes = { ...history.probes }
  for (const b of buckets) {
    const last = b[b.length - 1]
    const ts = Math.floor(last.ts / 1000)
    const rx = bucketRate(b, 'net_rx')
    const tx = bucketRate(b, 'net_tx')
    metrics.push({
      ts,
      cpu: b.reduce((sum, s) => sum + s.cpu, 0) / b.length,
      mem_used: last.mem_used,
      disk_used: last.disk_used,
      net_rx: rx.mean,
      net_tx: tx.mean,
      net_rx_max: rx.peak,
      net_tx_max: tx.peak,
      ...(withSwap ? { swap_used: last.swap_used } : {}),
      ...(withCounts ? { tcp: last.tcp, udp: last.udp, procs: last.procs } : {}),
    })
    if (!includePing) continue
    for (const p of last.probes) {
      probes[p.id] = p.name
      ping.push({ task_id: p.id, ts, latency: p.latency, loss: p.loss > 0 ? p.loss : undefined })
    }
  }

  const first = metrics[0].ts
  const joined: [number, number] | undefined =
    anchor !== undefined &&
    // The page heard nothing up to the last row: it was not yet listening.
    start === 0 &&
    first - anchor > step &&
    first - anchor <= HISTORY_CACHE_S + 2 * step
      ? [anchor, first]
      : undefined

  let edge = from
  let priorReport = previousTs !== undefined && previousTs > (anchor ?? -Infinity) ? previousTs : undefined
  if (first >= from) {
    for (const row of known) {
      if (row.ts >= from) break
      priorReport = Math.max(priorReport ?? -Infinity, row.ts)
      if (row.ts >= from - step) edge = row.ts
    }
  }
  // Keep one real predecessor across the left boundary, even across a long
  // outage. Within the window use the actual report times, not bucket ends.
  const reports: number[] = []
  if (priorReport !== undefined) reports.push(priorReport * 1000)
  for (const row of known) {
    if (row.ts >= from) reports.push(row.ts * 1000)
  }
  for (let i = start; i < samples.length; i++) {
    const ts = Math.floor(samples[i].ts / 1000) * 1000
    if (ts !== reports.at(-1)) reports.push(ts)
  }
  const kept = includePing ? [...history.ping.filter((p) => p.ts >= edge), ...ping] : []
  // Each probe's loss over the points drawn, as `mapHistoryToGlyphscape` takes it
  // over the rows read: a point without one lost nothing.
  const sums: Record<string, [number, number]> = {}
  for (const p of kept) {
    if (p.ts < from) continue
    const sum = (sums[p.task_id] ??= [0, 0])
    sum[0] += p.loss ?? 0
    sum[1]++
  }
  const loss: Record<string, number> = {}
  for (const [id, [total, n]] of Object.entries(sums)) loss[id] = total / n
  return {
    ...history,
    metrics: [...known.filter((r) => r.ts >= edge), ...metrics],
    ping: kept,
    loss,
    probes,
    reports,
    ...(joined ? { joined, reportJoinedAt: Math.floor(samples[start].ts / 1000) * 1000 } : {}),
  }
}
