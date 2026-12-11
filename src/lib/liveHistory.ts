import type { Node } from './api'
import { getCfsmCarriers, isProbeHiddenValue, type MappedHistory } from './cfsmAdapter'
import { normalizeTsMs } from './cfsmWs'

/**
 * The one range the detail page's charts keep moving with the live push, as the
 * hub's own detail page does. Longer ranges are the hub's aggregates, which a
 * few minutes of live samples would not average the same way, so they stay as
 * they were read.
 */
export const LIVE_HOURS = 0.167

/** Samples kept: the live range and a margin, for a history read a little while ago. */
const KEEP_MS = 15 * 60_000

export type LiveProbe = { id: number; name: string; latency: number | null; loss: number }

/** One push's worth of what the charts draw, in the units `mapHistoryToGlyphscape` gives them. */
export type LiveSample = {
  /** The sample's own time (ms), on the clock the history's timestamps come from. */
  ts: number
  cpu: number
  mem_used: number
  swap_used: number
  disk_used: number
  net_rx: number
  net_tx: number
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
  const probes = getCfsmCarriers(node.siteConfig ?? null).flatMap((c): LiveProbe[] => {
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
 * `samples` with `next` added. A sample at the time of the last replaces it (the
 * same push, re-read: a report's fields landing on its last sample, or the node
 * aged offline); an older one is dropped, as a snapshot reload hands back the
 * last report, which the live samples have passed. One far older starts over:
 * the agent's clock was set back, and every later sample would be dropped.
 */
export function addSample(samples: LiveSample[], next: LiveSample | null): LiveSample[] {
  if (!next) return samples
  const last = samples[samples.length - 1]
  if (last && next.ts < last.ts) return next.ts < last.ts - KEEP_MS ? [next] : samples
  const kept = last && next.ts === last.ts ? samples.slice(0, -1) : samples
  const from = next.ts - KEEP_MS
  let i = 0
  while (i < kept.length && kept[i].ts < from) i++
  return [...kept.slice(i), next]
}

type Metric = MappedHistory['metrics'][number]
type Ping = MappedHistory['ping'][number]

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
 */
export function withLive(history: MappedHistory, samples: LiveSample[], hours: number): MappedHistory {
  const step = history.step ?? 60
  const anchor = history.metrics.length ? history.metrics[history.metrics.length - 1].ts : undefined
  const fresh = anchor === undefined ? samples : samples.filter((s) => Math.floor(s.ts / 1000) > anchor)
  if (!fresh.length) return history

  // On whole seconds, as the points are placed: a bucket edge within a second
  // would put two points at one time.
  const origin = anchor ?? Math.floor(fresh[0].ts / 1000) - step
  const buckets: LiveSample[][] = []
  let at = -1
  for (const s of fresh) {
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
  const mean = (b: LiveSample[], pick: (s: LiveSample) => number) => b.reduce((sum, s) => sum + pick(s), 0) / b.length

  const metrics: Metric[] = []
  const ping: Ping[] = []
  const probes = { ...history.probes }
  for (const b of buckets) {
    const last = b[b.length - 1]
    const ts = Math.floor(last.ts / 1000)
    metrics.push({
      ts,
      cpu: mean(b, (s) => s.cpu),
      mem_used: last.mem_used,
      disk_used: last.disk_used,
      net_rx: mean(b, (s) => s.net_rx),
      net_tx: mean(b, (s) => s.net_tx),
      ...(withSwap ? { swap_used: last.swap_used } : {}),
      ...(withCounts ? { tcp: last.tcp, udp: last.udp, procs: last.procs } : {}),
    })
    for (const p of last.probes) {
      probes[p.id] ??= p.name
      ping.push({ task_id: p.id, ts, latency: p.latency, loss: p.loss > 0 ? p.loss : undefined })
    }
  }

  const end = metrics[metrics.length - 1].ts
  // A row before the range as well, so the lines run on to the plot's left edge.
  const from = end - hours * 3600 - step
  return {
    ...history,
    metrics: [...known.filter((r) => r.ts >= from), ...metrics],
    ping: [...history.ping.filter((p) => p.ts >= from), ...ping],
    probes,
  }
}
