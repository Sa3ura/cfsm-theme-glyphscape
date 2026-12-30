import { useCallback, useEffect, useRef, useState } from 'react'

import type {
  DiskIoMetrics,
  GpuItem,
  LatencyWindowPoint,
  Server,
  SiteConfig,
  SysConfig
} from '@/types/cfsm'
import type { SiteConfigEntry } from './cfsmApi'
import { fetchAllServers, fetchServerDetail } from './cfsmApi'
import { CfsmWsManager, LIVE_WINDOW_LIMIT, mergeServerMetrics, preserveLiveLatencyWindow, replayProbePoints } from './cfsmWs'
import { computeUptimeSeconds, isServerOnline, serverToNode } from './cfsmAdapter'
import { tk } from './i18n'
import type { RouteEntry } from './routeType'
import type { UnlockInfo } from './unlock'

export type Metrics = {
  uptime: number
  cpu: number
  load: [number, number, number]
  mem_total: number
  mem_used: number
  swap_total: number
  swap_used: number
  disk_total: number
  disk_used: number
  net_rx?: number
  net_tx?: number
  total_rx: number
  total_tx: number
  month_rx: number
  month_tx: number
  tcp: number
  udp: number
  procs: number
}

export type Node = {
  id: string
  rawId: string
  apiBase: string
  siteName?: string
  name: string
  sort: number
  public: boolean
  online: boolean
  /** ISO 3166-1 alpha-2 upper-case, or empty. */
  country: string
  group?: string
  public_remark?: string
  tagsList: string[]
  last_seen: number
  last_seen_ago?: number | null
  metrics: Metrics | null
  os: string
  kernel: string
  arch: string
  virt: string
  cpu_name: string
  cpu_cores: number
  mem_total: number
  swap_total: number
  disk_total: number
  agent_version: string
  price: number
  /** A price was set: free (`price` 0) when the hub stores `-1` or `0`, false when it stores none and shows no price. */
  priced: boolean
  currency: string
  billing_cycle: string
  expires_at: string | null
  expires_in?: number | null
  traffic_limit: number
  traffic_mode: string
  traffic_reset_day: number
  total_rx: number
  total_tx: number
  month_rx: number
  month_tx: number
  month_used?: number
  month_start: string
  day_rx: number
  day_tx: number
  ipv4Ok: boolean
  ipv6Ok: boolean
  diskIo?: DiskIoMetrics
  gpuItems: GpuItem[]
  cfsmServer: Server
  cfsmPing?: LatencyWindowPoint[]
  cfsmLoss?: LatencyWindowPoint[]
  routes: RouteEntry[]
  /** Streaming / AI unlock checks (Sa3ura hub fork); null when the hub sent none. */
  unlock: UnlockInfo | null
  siteConfig?: Partial<SiteConfig> | null
  sysConfig?: SysConfig
  hostname?: string
  ip?: string
  remark?: string
}

/** Every group in use, in the order of the first node carrying it. */
export function groupsOf(nodes: Pick<Node, 'group'>[]): string[] {
  return [...new Set(nodes.map((n) => n.group ?? '').filter(Boolean))]
}

export const SPEED_WINDOW = 10 * 60_000
export type SpeedPoint = { at: number; rx: number | null; tx: number | null; sampledBefore?: boolean; breakBefore?: boolean }
type Speeds = Map<string, Pick<SpeedPoint, 'rx' | 'tx'>>
// Keep the distinction between startup and an outage crossing the left edge
// without keeping rates older than the window.
export const speedHistory: { at: number; speeds: Speeds; seenBefore?: Set<string> }[] = []

function trimSpeeds(now: number, nodes: Node[]) {
  let shifted = false
  // Keep one boundary sample so irregular pushes cannot shrink a full ten-minute axis.
  while (speedHistory.length > 1 && speedHistory[1].at <= now - SPEED_WINDOW) {
    const oldest = speedHistory.shift()!
    const seen = oldest.seenBefore ?? new Set<string>()
    for (const [id, speed] of oldest.speeds) {
      if (speed.rx !== null || speed.tx !== null) seen.add(id)
    }
    speedHistory[0].seenBefore = seen
    shifted = true
  }
  // An offline node is still part of the site. Only retire IDs that have left
  // the roster entirely, including those just evicted from old speed frames.
  const seen = speedHistory[0]?.seenBefore
  if (shifted && seen?.size) {
    const active = new Set(nodes.map((n) => n.id))
    for (const id of seen) if (!active.has(id)) seen.delete(id)
  }
}

type WaitingRates = { rx: Set<string>; tx: Set<string> }

export function sample(nodes: Node[], at = Date.now()) {
  const speeds: Speeds = new Map()
  for (const n of nodes) {
    if (n.online && n.metrics) speeds.set(n.id, {
      rx: n.metrics.net_rx ?? null,
      tx: n.metrics.net_tx ?? null,
    })
  }
  speedHistory.push({ at, speeds })
  trimSpeeds(at, nodes)
}

/** Each direction stays null until at least one selected node reports it. */
export function throughput(ids: Iterable<string>): SpeedPoint[] {
  const wanted = [...ids]
  return speedHistory.map(({ at, speeds, seenBefore }) => {
    let rx: number | null = null
    let tx: number | null = null
    for (const id of wanted) {
      const speed = speeds.get(id)
      if (speed?.rx != null) rx = (rx ?? 0) + speed.rx
      if (speed?.tx != null) tx = (tx ?? 0) + speed.tx
    }
    if (seenBefore && wanted.some((id) => seenBefore.has(id))) return { at, rx, tx, sampledBefore: true }
    return { at, rx, tx }
  })
}

/**
 * One node's own throughput line: only the entries that sampled it (online with
 * metrics), so an offline stretch reads as a gap rather than a drop to zero.
 */
export function nodeThroughput(id: string): SpeedPoint[] {
  const out: SpeedPoint[] = []
  const from = (speedHistory.at(-1)?.at ?? 0) - SPEED_WINDOW
  let gap = false
  for (const { at, speeds } of speedHistory) {
    if (at < from) continue
    const speed = speeds.get(id)
    if (!speed) {
      gap = out.length > 0
      continue
    }
    out.push(gap ? { at, ...speed, breakBefore: true } : { at, ...speed })
    gap = false
  }
  return out
}

/** Gap (ms) between two samples past which a throughput line breaks instead of bridging. */
export const SPEED_GAP = 30_000
const GRAIN = 10_000

/** Thin an already continuous run, never using averaged times to detect gaps.
 * Project to a single channel so the opposite direction cannot split its bins. */
export function grainDirection(run: SpeedPoint[], pick: (p: SpeedPoint) => number | null, grain = GRAIN) {
  const project = (p: SpeedPoint) => ({ at: p.at, value: pick(p)! })
  if (run.length <= 2) return run.map(project)
  const out = [project(run[0])]
  for (let i = 1; i < run.length - 1;) {
    const bin = Math.floor(run[i].at / grain)
    const start = i
    let time = 0
    let total = 0
    do {
      time += run[i].at
      total += pick(run[i])!
      i++
    } while (i < run.length - 1 && Math.floor(run[i].at / grain) === bin)
    out.push({ at: time / (i - start), value: total / (i - start) })
  }
  out.push(project(run[run.length - 1]))
  return out
}

type CompleteSpeed = { at: number; rx: number; tx: number }
/**
 * Averages a throughput line into 10 s bins, so a 1 s WS feed and a slow agent
 * draw at the same density. Isolated samples (a gap on both sides) pass through.
 */
export function evenGrain(history: CompleteSpeed[], grain?: number): CompleteSpeed[]
export function evenGrain(history: SpeedPoint[], grain?: number): SpeedPoint[]
export function evenGrain(history: SpeedPoint[], grain = GRAIN) {
  const out: SpeedPoint[] = []
  let bin: (SpeedPoint & { key: number; n: number }) | null = null
  const flush = () => {
    if (bin) out.push({
      at: bin.at / bin.n,
      rx: bin.rx === null ? null : bin.rx / bin.n,
      tx: bin.tx === null ? null : bin.tx / bin.n,
    })
    bin = null
  }
  for (let i = 0; i < history.length; i++) {
    const s = history[i]
    const next = history[i + 1]
    const prev = history[i - 1]
    const coarse = (!prev || s.at - prev.at > SPEED_GAP) && (!next || next.at - s.at > SPEED_GAP)
    if (coarse) {
      flush()
      out.push(s)
      continue
    }
    const key = Math.floor(s.at / grain)
    // A missing reading inside a bin must still break its direction's curve.
    if (bin && (bin.key !== key || (s.rx === null) !== (bin.rx === null) || (s.tx === null) !== (bin.tx === null))) flush()
    if (!bin) {
      bin = { key, at: s.at, rx: s.rx, tx: s.tx, n: 1 }
      continue
    }
    bin.at += s.at
    if (bin.rx !== null && s.rx !== null) bin.rx += s.rx
    if (bin.tx !== null && s.tx !== null) bin.tx += s.tx
    bin.n++
  }
  flush()
  return out
}

function same(a: unknown, b: unknown, depth: number): boolean {
  if (Object.is(a, b)) return true
  if (!depth || typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false
  if (Array.isArray(a) !== Array.isArray(b)) return false
  const keys = Object.keys(a)
  if (keys.length !== Object.keys(b).length) return false
  return keys.every((k) => same((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], depth - 1))
}

// Online badges display whole minutes, including the transition from no uptime.
function sameUptime(a: number, b: number) {
  return !!a === !!b && Math.floor(a / 60) === Math.floor(b / 60)
}

export function reuseNodes(previous: Map<string, Node>, next: Node[]): Node[] {
  return next.map((node) => {
    const old = previous.get(node.id)
    if (!old || old === node) return node
    // Only derived arrays of records and the load tuple need another level.
    // Never walk raw latency windows: a replacement is a new reading.
    const keys = Object.keys(node) as (keyof Node)[]
    if (keys.length !== Object.keys(old).length) return node
    for (const key of keys) {
      if (Object.is(old[key], node[key])) continue
      if (key === 'cfsmPing' || key === 'cfsmLoss') return node
      if (key === 'last_seen_ago' && node.online && old.cfsmServer === node.cfsmServer) continue
      if (key === 'metrics' && node.metrics && old.metrics && node.online && old.cfsmServer === node.cfsmServer) {
        const a = old.metrics.uptime
        const b = node.metrics.uptime
        if (!sameUptime(a, b)) return node
        if (!same(old.metrics, a === b ? node.metrics : { ...node.metrics, uptime: a }, 2)) return node
        continue
      }
      const depth = key === 'metrics' || key === 'routes' || key === 'gpuItems' ? 2 : 1
      if (!same(old[key], node[key], depth)) return node
    }
    return old
  })
}

export interface UseCfsmNodesParams {
  ready: boolean
  sites: SiteConfigEntry[]
  primaryConfig: SiteConfig | null
  openNodeId: string | null
  wsPausedByTimeout: boolean
  onAuthError: (baseUrl: string) => void
  onTurnstileError: (baseUrl: string) => void
  onWsTimeout: () => void
  /** The UI language: nodes carry carrier names in it (route labels), so a switch re-maps them. */
  lang?: string
}

/** Back on the homepage after a detail page open this long, the snapshot is fetched again. */
const DETAIL_STAY_RELOAD_MS = 60_000
/** Give staggered site flushes time to catch up without waiting on silent agents. */
const RESUME_GRACE_MS = 3_000

// Track fields, not whole payloads: an equal reading (including zero) is still
// fresher than an in-flight REST response. Keep REST-only metadata intact.
type Writes = Map<keyof Server, true | Set<string> | LatencyWindowPoint[]>
type LiveFields = Map<string, Writes>
type DetailRead = { id: string; live: LiveFields; newerList: 'none' | 'fallback' | 'explicit' }

function recordWrites(id: string, ...reads: (LiveFields | null | undefined)[]) {
  return (key: keyof Server, children?: string[] | LatencyWindowPoint) => {
    for (const read of reads) {
      if (!read) continue
      let fields = read.get(id)
      if (!fields) read.set(id, fields = new Map())
      const previous = fields.get(key)
      if (!children) fields.set(key, true)
      else if (previous !== true && !Array.isArray(children)) {
        const points = Array.isArray(previous) ? previous : []
        points.push(children)
        if (points.length > LIVE_WINDOW_LIMIT) {
          // Expire the timestamp, not the last explicit write of a sparse peer.
          const oldest = points.shift()
          points[0] = { ...oldest, ...points[0] }
        }
        fields.set(key, points)
      } else if (previous !== true && Array.isArray(children)) {
        const names = previous instanceof Set ? previous : new Set<string>()
        for (const child of children) names.add(child)
        fields.set(key, names)
      }
    }
  }
}

function keepLiveFields(fresh: Server, current: Server | undefined, fields: Writes | undefined, raw: Server) {
  if (!current) return fresh
  if (!fields && !fresh.ping?.length && !fresh.loss?.length) return fresh
  const result = { ...fresh }
  for (const [key, children] of fields ?? []) {
    if (Array.isArray(children)) continue
    if (children instanceof Set && (key === 'ping_names' || key === 'sysConfig')) {
      const changed = Object.entries(current[key] ?? {}).filter(([name]) => children.has(name))
      result[key] = { ...fresh[key], ...Object.fromEntries(changed) }
    } else if (key in current) Object.assign(result, { [key]: current[key] })
    else delete result[key]
  }
  // Resolve each window once, independently of patch arrival/key order.
  for (const kind of ['ping', 'loss'] as const) {
    const writes = fields?.get(kind)
    if (writes === true) continue
    if (Array.isArray(writes) || fresh[kind]?.length) {
      replayProbePoints(result, raw, current, kind, Array.isArray(writes) ? writes : [])
    }
  }
  return result
}

export function useCfsmNodes({
  ready,
  sites,
  primaryConfig,
  openNodeId,
  wsPausedByTimeout,
  onAuthError,
  onTurnstileError,
  onWsTimeout,
  lang
}: UseCfsmNodesParams) {
  const [nodes, setNodes] = useState<Node[] | null>(null)
  // After access is revoked the old roster can no longer identify a detail's
  // site. Resume that read only after a successful snapshot for the new viewer.
  const [awaitingRoster, setAwaitingRoster] = useState(false)
  /** A message key or the server's own text: render it through `t`. */
  const [error, setError] = useState<string | null>(null)
  /** A live socket the page wants is down (dropped, retrying, refused): what is shown may be stale. */
  const [wsDown, setWsDown] = useState(false)

  const serversRef = useRef<Server[]>([])
  const previousNodesRef = useRef<Map<string, Node>>(new Map())
  const wsManagerRef = useRef<CfsmWsManager | null>(null)
  const configByBaseRef = useRef<Map<string, SiteConfig | null>>(new Map())
  // Detail charts have their own live samples. A single-node subscription
  // cannot supply a fleet total, even when other nodes still look online.
  const singleSubscription = useRef(false)
  const gapStart = useRef<number | null>(null)
  const resumeAt = useRef(0)
  const waiting = useRef<WaitingRates>({ rx: new Set(), tx: new Set() })
  const snapshotRead = useRef<LiveFields | null>(null)
  const detailRead = useRef<DetailRead | null>(null)

  useEffect(() => {
    const m = new Map<string, SiteConfig | null>()
    for (const s of sites) m.set(s.baseUrl, s.config)
    configByBaseRef.current = m
  }, [sites])

  const commitServers = useCallback((rawList: Server[], mode: 'refresh' | 'batch' | 'remap' = 'refresh') => {
    serversRef.current = rawList
    const previous = previousNodesRef.current
    const { rx, tx } = waiting.current
    let pendingOnline = false
    const mapped = rawList.map((s) => {
      // A site with no config must not inherit a different site's probe names.
      const cfg = s._apiBase ? configByBaseRef.current.get(s._apiBase) : primaryConfig
      // Only WS batches preserve the exact raw object for untouched servers.
      // Keep aging, translation, snapshot and masked-rate paths authoritative.
      if (mode === 'batch') {
        const old = previous.get(s._uid || s.id)
        if (old?.cfsmServer === s && old.siteConfig === cfg && old.online &&
            !rx.has(old.id) && !tx.has(old.id) && isServerOnline(s) &&
            (!old.metrics || sameUptime(old.metrics.uptime, computeUptimeSeconds(s.boot_time)))) return old
      }
      const node = serverToNode(s, cfg, cfg?.site_title)
      // Mask only the display model. CPU-only patches must preserve the raw
      // cache without reviving pre-visit rates, even after an offline stretch.
      if (node.metrics) {
        if (!node.online) {
          if (node.metrics.net_rx != null) rx.add(node.id)
          if (node.metrics.net_tx != null) tx.add(node.id)
        }
        const missingRx = rx.has(node.id)
        const missingTx = tx.has(node.id)
        if (missingRx) node.metrics.net_rx = undefined
        if (missingTx) node.metrics.net_tx = undefined
        if (node.online && (missingRx || missingTx)) pendingOnline = true
      }
      return node
    })
    const reused = reuseNodes(previous, mapped)
    previousNodesRef.current = new Map(reused.map((n) => [n.id, n]))
    // A translation-only remap can cross the offline threshold before the next
    // socket tick. Record that transition now, or the tick will see no change.
    if (mode !== 'remap' || reused.some((n) => previous.get(n.id)?.online !== n.online)) {
      if (singleSubscription.current && reused.length > 1) {
        gapStart.current ??= Date.now()
      } else {
        const now = Date.now()
        if (gapStart.current === null || !pendingOnline || now - resumeAt.current >= RESUME_GRACE_MS) {
          // Keep the last complete reading until the fleet is reporting again.
          // Break the curve across the detail visit, even on a short round trip.
          if (gapStart.current !== null && speedHistory.length) {
            speedHistory.push({ at: gapStart.current, speeds: new Map() })
          }
          gapStart.current = null
          sample(reused, now)
        }
      }
    }
    setNodes(reused)
  }, [primaryConfig])

  // Online status is worked out as servers are mapped, and mapping waits for a
  // push: with every agent silent none comes, and the page would read all online
  // forever. Called each second while a socket is open, it maps again only once
  // some node an open socket speaks for (`live`) has crossed the threshold; the
  // speed sample that logs drops the lapsed nodes, so the live figures stop
  // counting them. A node no open socket covers (its site's socket down, or not
  // the one a node page subscribes to) does not set it off, as its silence is the
  // page's; and one site's socket being down no longer holds back the others.
  const ageServers = useCallback((live: (baseUrl: string, serverId: string) => boolean) => {
    const list = serversRef.current
    const held = previousNodesRef.current
    if (!list.length || !held.size) return
    const lapsed = list.some((s) => {
      const node = held.get(s._uid || s.id)
      return node !== undefined && node.online !== isServerOnline(s) && live(s._apiBase || '', s.id)
    })
    // A single partial flush can be followed by silence. Release the grace
    // period on the existing socket clock rather than waiting for another push.
    const resuming = !singleSubscription.current && gapStart.current !== null &&
      Date.now() - resumeAt.current >= RESUME_GRACE_MS
    if (lapsed || resuming) commitServers(list)
  }, [commitServers])

  // Route labels are translated as servers are mapped (`extractServerRoutes`), and
  // mapping otherwise waits for the next WS push, which may never come with every
  // node down or the socket paused: map the servers already held again.
  const mappedLang = useRef(lang)
  useEffect(() => {
    if (mappedLang.current === lang) return
    mappedLang.current = lang
    if (serversRef.current.length) commitServers(serversRef.current, 'remap')
  }, [lang, commitServers])

  const loadSnapshot = useCallback(async () => {
    if (!ready) return null
    const live: LiveFields = new Map()
    snapshotRead.current = live
    const earlierDetail = detailRead.current
    const turnstileEnabled = Boolean(primaryConfig?.turnstile_enabled)
    const { perBase, servers } = await fetchAllServers(turnstileEnabled, {
      onUnauthorized: onAuthError,
      onForbidden: onTurnstileError
    })
    if (snapshotRead.current !== live) return null
    snapshotRead.current = null
    const firstErr = perBase.find((r) => !r.data && r.error)
    if (servers.length === 0 && firstErr) {
      if (firstErr.status !== 401 && firstErr.status !== 403) {
        setError(firstErr.corsError ? tk('跨域请求被拒绝，请在 Worker 配置 CORS_ALLOWED_ORIGINS') : firstErr.error || tk('加载节点列表失败'))
      }
      return null
    }
    setError(null)
    const prevByKey = new Map(serversRef.current.map((s) => [`${s._apiBase || ''}\0${s.id}`, s]))
    const nextServers = servers.map((s) => {
      const prev = prevByKey.get(`${s._apiBase || ''}\0${s.id}`)
      const id = s._uid || s.id
      const fields = live.get(id)
      if (!fields) {
        waiting.current.rx.delete(id)
        waiting.current.tx.delete(id)
      }
      const next = keepLiveFields(preserveLiveLatencyWindow(prev, s), prev, fields, s)
      if (earlierDetail?.id === id) {
        // Only a successful newer list row supersedes the outstanding detail.
        // The detail endpoint can additionally supply the history resolution.
        if (s.sysConfig?.long_history_points != null) earlierDetail.newerList = 'explicit'
        else if (earlierDetail.newerList === 'none') earlierDetail.newerList = 'fallback'
      }
      // Omission never revokes an explicit resolution, even after detail
      // completes. Visibility flags belong exclusively to the new snapshot.
      const points = prev?.sysConfig?.long_history_points
      if (points != null && next.sysConfig?.long_history_points == null) {
        return { ...next, sysConfig: { ...next.sysConfig, long_history_points: points } }
      }
      return next
    })
    const roster = new Set(nextServers.map(s => s._uid || s.id))
    for (const pending of [waiting.current.rx, waiting.current.tx]) {
      for (const id of pending) if (!roster.has(id)) pending.delete(id)
    }
    commitServers(nextServers)
    setAwaitingRoster(false)
    return nextServers
  }, [ready, primaryConfig, onAuthError, onTurnstileError, commitServers])

  // The manager is built once and keeps its callbacks, so they read the latest
  // versions from here rather than the ones in scope when it was built.
  const latest = useRef({ commitServers, loadSnapshot, onWsTimeout, ageServers })
  latest.current = { commitServers, loadSnapshot, onWsTimeout, ageServers }

  const startWsForServers = useCallback((list: Server[], singleNodeId: string | null) => {
    if (!ready || wsPausedByTimeout) return
    if (!wsManagerRef.current) {
      wsManagerRef.current = new CfsmWsManager({
        onBatchFlush: (bySite) => {
          // Pushes are live (the hub sends no backlog over the socket), so a flush
          // marks its servers as heard from now, within the 1 s throttle.
          const receivedAt = Date.now()
          let changed = false
          const updated = serversRef.current.map((s) => {
            const patch = bySite.get(s._apiBase || '')?.get(s.id)
            if (!patch) return s
            if (patch.net_in_speed !== undefined) waiting.current.rx.delete(s._uid || s.id)
            if (patch.net_out_speed !== undefined) waiting.current.tx.delete(s._uid || s.id)
            changed = true
            const id = s._uid || s.id
            const detail = detailRead.current?.id === id ? detailRead.current.live : undefined
            const track = snapshotRead.current || detail ? recordWrites(id, snapshotRead.current, detail) : undefined
            return mergeServerMetrics(s, patch, receivedAt, track)
          })
          if (changed) latest.current.commitServers(updated, 'batch')
        },
        onTimeoutReached: () => {
          latest.current.onWsTimeout()
        },
        onVisibilityRestored: async () => {
          await latest.current.loadSnapshot()
        },
        onStatusChange: setWsDown,
        onLiveTick: (live) => latest.current.ageServers(live),
        onReconnected: () => {
          void latest.current.loadSnapshot()
        }
      })
    }

    const timeoutMinutes = Number(primaryConfig?.frontend_ws_timeout_minutes ?? 0)
    singleSubscription.current = false
    if (singleNodeId) {
      const targetServer = list.find((s) => (s._uid || s.id) === singleNodeId || s.id === singleNodeId)
      if (targetServer) {
        singleSubscription.current = true
        if (list.length > 1) gapStart.current ??= Date.now()
        wsManagerRef.current.start(
          [
            {
              baseUrl: targetServer._apiBase || '',
              scope: 'single',
              ids: [targetServer.id],
              serverId: targetServer.id
            }
          ],
          timeoutMinutes
        )
        return
      }
    }

    // On a short visit we reuse the snapshot. After a brief grace period,
    // aggregate only refreshed directions, preserving the raw WS patch cache.
    if (gapStart.current !== null) {
      resumeAt.current = Date.now()
      for (const s of list) {
        if (s.net_in_speed != null) waiting.current.rx.add(s._uid || s.id)
        if (s.net_out_speed != null) waiting.current.tx.add(s._uid || s.id)
      }
      latest.current.commitServers(list, 'remap')
    }
    const grouped = new Map<string, string[]>()
    for (const s of list) {
      const base = s._apiBase || ''
      const arr = grouped.get(base) || []
      arr.push(s.id)
      grouped.set(base, arr)
    }
    const targets = Array.from(grouped.entries()).map(([baseUrl, ids]) => ({
      baseUrl,
      scope: 'all' as const,
      ids
    }))
    if (targets.length > 0) {
      wsManagerRef.current.start(targets, timeoutMinutes)
    }
  }, [ready, wsPausedByTimeout, primaryConfig])

  // A route change only moves the WS subscription between the homepage (`all`)
  // and one node: the servers held stay, and the detail page fetches its own
  // `/api/server`. Coming home after a long stay on a detail page, during which
  // the other nodes got no pushes, reloads the snapshot as any other change does.
  const lastRun = useRef<{ load: typeof loadSnapshot; start: typeof startWsForServers; at: number } | null>(null)
  useEffect(() => {
    const stop = () => {
      snapshotRead.current = null
      wsManagerRef.current?.stop()
    }
    singleSubscription.current = false
    if (!ready) {
      if (!lastRun.current) return
      // Access was revoked. The next snapshot may be for a different viewer,
      // even if the site URL and every server id still match.
      lastRun.current = null
      stop()
      wsManagerRef.current = null
      detailRead.current = null
      serversRef.current = []
      previousNodesRef.current.clear()
      waiting.current.rx.clear()
      waiting.current.tx.clear()
      gapStart.current = null
      resumeAt.current = 0
      speedHistory.length = 0
      setAwaitingRoster(true)
      setNodes(null)
      setError(null)
      setWsDown(false)
      return
    }
    const prev = lastRun.current
    const now = Date.now()
    lastRun.current = { load: loadSnapshot, start: startWsForServers, at: now }
    const routeOnly = prev !== null && prev.load === loadSnapshot && prev.start === startWsForServers
    if (routeOnly && serversRef.current.length > 0 && (openNodeId !== null || now - prev.at < DETAIL_STAY_RELOAD_MS)) {
      startWsForServers(serversRef.current, openNodeId)
      return stop
    }
    let cancelled = false
    void (async () => {
      const loaded = await loadSnapshot()
      if (!cancelled && loaded) {
        startWsForServers(loaded, openNodeId)
      }
    })()
    return () => {
      cancelled = true
      stop()
    }
  }, [ready, openNodeId, loadSnapshot, startWsForServers])

  // One detail read per route or restored access, independent of WS renders.
  useEffect(() => {
    if (!ready || !openNodeId || awaitingRoster) return
    const existing = serversRef.current.find((s) => (s._uid || s.id) === openNodeId || s.id === openNodeId)
    if (!existing) return
    const id = existing._uid || existing.id
    const live: LiveFields = new Map()
    const request: DetailRead = { id, live, newerList: 'none' }
    const earlierSnapshot = snapshotRead.current
    detailRead.current = request
    let cancelled = false
    const turnstileEnabled = Boolean(primaryConfig?.turnstile_enabled)
    void fetchServerDetail(existing.id, existing._apiBase || '', turnstileEnabled, {
      onUnauthorized: onAuthError,
      onForbidden: onTurnstileError
    }).then((res) => {
      if (detailRead.current === request) detailRead.current = null
      if (cancelled || !res.data) return
      const fresh = res.data
      if (request.newerList !== 'none') {
        const points = fresh.sysConfig?.long_history_points
        const configWrites = live.get(id)?.get('sysConfig')
        if (points == null || request.newerList === 'explicit' || configWrites === true ||
            (configWrites instanceof Set && configWrites.has('long_history_points'))) return
        const current = serversRef.current.find(s => (s._uid || s.id) === id)
        if (!current || current.sysConfig?.long_history_points === points) return
        commitServers(serversRef.current.map(s => s === current
          ? { ...s, sysConfig: { ...s.sysConfig, long_history_points: points } }
          : s), 'remap')
        return
      }
      const fields = live.get(id)
      if (!fields && fresh.net_in_speed !== undefined) waiting.current.rx.delete(id)
      if (!fields && fresh.net_out_speed !== undefined) waiting.current.tx.delete(id)
      const updated = serversRef.current.map((s) => {
        if ((s._uid || s.id) !== id) return s
        const track = earlierSnapshot && snapshotRead.current === earlierSnapshot
          ? recordWrites(id, earlierSnapshot) : undefined
        return keepLiveFields(mergeServerMetrics(s, fresh, undefined, track), s, fields, fresh)
      })
      commitServers(updated)
    })
    return () => {
      cancelled = true
      if (detailRead.current === request) detailRead.current = null
    }
  }, [ready, openNodeId, awaitingRoster, primaryConfig, onAuthError, onTurnstileError, commitServers])

  const resumeWs = useCallback(() => {
    wsManagerRef.current?.resumeAfterTimeout()
  }, [])

  const retryWs = useCallback(() => {
    wsManagerRef.current?.reconnectNow()
  }, [])

  const reloadNow = useCallback(async () => {
    const loaded = await loadSnapshot()
    if (loaded) startWsForServers(loaded, openNodeId)
  }, [loadSnapshot, startWsForServers, openNodeId])

  // The first snapshot failing leaves nothing to retry it (the socket, and its
  // visibility and reconnect reloads, start only once one has loaded). The error
  // clears first, so the skeleton shows while the request is out.
  const retryLoad = useCallback(async () => {
    setError(null)
    await reloadNow()
  }, [reloadNow])

  return { nodes: ready ? nodes : null, error, wsDown, resumeWs, retryWs, reloadNow, retryLoad }
}
