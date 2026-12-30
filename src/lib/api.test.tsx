// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import { buildNodeProbeLines, trafficPaths } from '@/components/CardPing'
import type { Server } from '@/types/cfsm'
import { evenGrain, nodeThroughput, reuseNodes, sample, speedHistory, throughput, useCfsmNodes, type Node } from './api'
import { ONLINE_THRESHOLD_MS, serverToNode } from './cfsmAdapter'
import * as adapter from './cfsmAdapter'
import * as cfsmApi from './cfsmApi'
import { CfsmWsManager, mergeServerMetrics } from './cfsmWs'
import { rate } from './format'
import { liveSample } from './liveHistory'

afterEach(() => {
  speedHistory.length = 0
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function delayedPage(first: Partial<Server> = {}) {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.useFakeTimers()
  const sockets: Socket[] = []
  class Socket {
    readyState = 1
    onmessage?: (event: { data: string }) => void
    constructor() { sockets.push(this) }
    close() { this.readyState = 3 }
    update(serverId: string, data: Record<string, unknown>) {
      const samples = [{ ts: Date.now(), data }]
      this.onmessage?.({ data: JSON.stringify({ type: 'batchUpdate', updates: [{ serverId, samples }] }) })
    }
  }
  vi.stubGlobal('WebSocket', Socket)
  const servers = ['a', 'b'].map((id, i) => ({
    id, last_updated: Date.now(), net_in_speed: i * 1000, net_out_speed: i + 1, cpu: 10,
    ...(i === 0 ? first : {}),
  } as Server))
  const initial = { servers, perBase: [] }
  const load = vi.spyOn(cfsmApi, 'fetchAllServers').mockResolvedValueOnce(initial)
  const delayed = (response = initial) => {
    let release!: () => void
    load.mockImplementationOnce(() => new Promise(resolve => {
      release = () => resolve(response)
    }))
    return () => release()
  }
  let detail!: (data?: Server) => void
  vi.spyOn(cfsmApi, 'fetchServerDetail').mockImplementationOnce(() => new Promise(resolve => {
    detail = (data = { ...servers[0], route_go_ct: 'CMI' }) => resolve({ data, baseUrl: '', status: 200 })
  }))
  const history = vi.spyOn(cfsmApi, 'fetchServerHistory')
  const params = {
    ready: true, sites: [], primaryConfig: null, wsPausedByTimeout: false,
    onAuthError: vi.fn(), onTurnstileError: vi.fn(), onWsTimeout: vi.fn(),
  }
  let view!: ReturnType<typeof useCfsmNodes>
  function Page({ id, ready }: { id: string | null; ready: boolean }) {
    view = useCfsmNodes({ ...params, ready, openNodeId: id })
    return null
  }
  const root = createRoot(document.createElement('div'))
  const visit = (id: string | null, ready = true) => act(async () => root.render(<Page id={id} ready={ready} />))
  const tick = () => act(() => vi.advanceTimersByTime(1000))
  const state = vi.spyOn(document, 'visibilityState', 'get')
  const visibility = (value: DocumentVisibilityState) => {
    state.mockReturnValue(value)
    act(() => { document.dispatchEvent(new Event('visibilitychange')) })
  }
  const done = () => {
    act(() => root.unmount())
    vi.useRealTimers()
  }
  return {
    sockets, servers, initial, load, delayed, history, visit, tick, visibility, done,
    detail: (data?: Server) => detail(data),
    get view() { return view },
  }
}

it('drops admin samples, probe windows and outstanding reads when the auth gate closes', async () => {
  const page = delayedPage({
    name: 'private', net_in_speed: 1234, sysConfig: { long_history_points: 360 },
    ping: [{ ts: Date.now(), ct: 77 }],
  })
  try {
    await page.visit(null, false)
    expect(page.load).not.toHaveBeenCalled()
    await page.visit(null)
    expect(nodeThroughput('a').at(-1)?.rx).toBe(1234)
    await page.visit('a')
    const stale = page.delayed()
    const pending = page.view.reloadNow()
    await page.visit(null, false)
    expect(page.view.nodes).toBeNull()
    expect(speedHistory).toHaveLength(0)
    expect(page.sockets.at(-1)?.readyState).toBe(3)

    const guest = page.delayed({ servers: [{ id: 'a', name: 'public', last_updated: Date.now(), net_in_speed: 7 } as Server], perBase: [] })
    await page.visit(null)
    expect(page.view.nodes).toBeNull()
    await act(async () => guest())
    await act(async () => {
      page.detail()
      stale()
      await pending
    })
    expect(page.view.nodes).toHaveLength(1)
    expect(page.view.nodes![0]).toMatchObject({ name: 'public', metrics: { net_rx: 7 } })
    expect(page.view.nodes![0].cfsmPing).toBeUndefined()
    expect(page.view.nodes![0].sysConfig).toBeUndefined()
    expect(nodeThroughput('a').map(p => p.rx)).toEqual([7])
    expect(page.history).not.toHaveBeenCalled()
  } finally {
    page.done()
  }
})

it('restores detail metadata only after the new viewer’s roster arrives, without replaying revoked data', async () => {
  const page = delayedPage()
  const reads = vi.mocked(cfsmApi.fetchServerDetail)
  try {
    await page.visit(null)
    await page.visit('a')
    await page.visit('a', false)
    const fresh = { ...page.servers[0], _apiBase: 'https://new.example' }
    const release = page.delayed({ servers: [fresh], perBase: [] })
    reads.mockResolvedValueOnce({
      data: { ...fresh, cpu_info: 'new', sysConfig: { long_history_points: 720 } },
      baseUrl: fresh._apiBase, status: 200,
    })
    await page.visit('a')
    expect(page.view.nodes).toBeNull()
    expect(reads).toHaveBeenCalledOnce()
    await act(async () => release())
    await act(async () => page.detail({ ...page.servers[0], cpu_info: 'private' }))
    page.sockets.at(-1)!.update('a', { cpu: 81 })
    page.tick()
    expect(reads.mock.calls.map(args => args.slice(0, 2))).toEqual([['a', ''], ['a', fresh._apiBase]])
    expect(page.view.nodes![0].cfsmServer).toMatchObject({
      cpu_info: 'new', cpu: 81, sysConfig: { long_history_points: 720 },
    })
    expect(page.history).not.toHaveBeenCalled()
  } finally {
    page.done()
  }
})

it('ignores stale route snapshots and keeps intervening live fields across delayed REST responses', async () => {
  const page = delayedPage()
  const { sockets, servers, initial, load, delayed, detail, history, visit, tick, visibility } = page
  try {
    await visit(null)
    await visit('a')
    sockets.at(-1)!.update('a', { cpu: 51, net_in_speed: 100 })
    tick()
    await act(async () => detail())
    expect(page.view.nodes![0].cfsmServer).toMatchObject({ cpu: 51, net_in_speed: 100, route_go_ct: 'CMI' })
    const stale = delayed()
    visibility('hidden')
    visibility('visible')
    await act(async () => {})
    expect(sockets).toHaveLength(2)
    await visit(null)
    sockets.at(-1)!.update('a', { net_in_speed: 400, net_out_speed: 0 })
    sockets.at(-1)!.update('b', { cpu: 33 })
    tick()
    tick()
    tick()
    const before = speedHistory.length
    await act(async () => stale())
    expect(speedHistory).toHaveLength(before)
    expect(throughput(['a', 'b']).at(-1)).toMatchObject({ rx: 400, tx: 0 })
    expect(page.view.nodes![1].metrics?.net_rx).toBeUndefined()
    expect(sockets).toHaveLength(3)

    const release = delayed()
    const reload = page.view.reloadNow()
    sockets.at(-1)!.update('a', { net_in_speed: 400, net_out_speed: 0, ping_ct: 0 })
    sockets.at(-1)!.update('b', { cpu: 44 })
    tick()
    sockets.at(-1)!.update('a', { cpu: 82 })
    tick()
    await act(async () => { release(); await reload })
    expect(page.view.nodes![0].cfsmServer).toMatchObject({ net_in_speed: 400, net_out_speed: 0, ping_ct: 0, cpu: 82 })
    expect(page.view.nodes![1].metrics).toMatchObject({ net_rx: undefined, cpu: 44 })
    expect(throughput(['a', 'b']).at(-1)).toMatchObject({ rx: 400, tx: 0 })
    const older = delayed()
    const first = page.view.reloadNow()
    load.mockResolvedValueOnce({ ...initial, servers: [{ ...servers[0], net_in_speed: 77 }, servers[1]] })
    await act(async () => { await page.view.reloadNow() })
    const socketCount = sockets.length
    await act(async () => { older(); await first })
    expect(sockets).toHaveLength(socketCount)
    expect(page.view.nodes![0].metrics?.net_rx).toBe(77)
    expect(history).not.toHaveBeenCalled()
  } finally {
    page.done()
  }
})

it('keeps a newer visibility snapshot when an older detail read finishes last', async () => {
  const page = delayedPage({ route_ct: '4837', route_go_ct: 'CMI', timestamp: Date.now() - 5000 })
  try {
    await page.visit(null)
    await page.visit('a')
    const fresh = {
      ...page.servers[0], cpu: 80, net_in_speed: 700, net_out_speed: 0,
      last_updated: Date.now(), timestamp: Date.now(), route_ct: 'CN2 GIA', route_go_ct: '9929',
      sysConfig: { show_price: false },
    }
    const release = page.delayed({ servers: [fresh, page.servers[1]], perBase: [] })
    page.visibility('hidden')
    page.visibility('visible')
    await act(async () => release())
    expect(page.view.nodes![0].metrics?.net_rx).toBe(700)
    await act(async () => page.detail({
      ...page.servers[0], last_updated: Date.now() - 5000, sysConfig: { long_history_points: 360 },
    }))
    const node = page.view.nodes![0]
    expect(node.metrics).toMatchObject({ cpu: 80, net_rx: 700, net_tx: 0 })
    expect(node.cfsmServer).toMatchObject({
      last_updated: fresh.last_updated, timestamp: fresh.timestamp, route_ct: 'CN2 GIA', route_go_ct: '9929',
      sysConfig: { show_price: false, long_history_points: 360 },
    })
    expect(page.history).not.toHaveBeenCalled()
  } finally {
    page.done()
  }
})

it.each([
  ['detail', undefined, 360], ['list', undefined, 360],
  ['detail', 480, 480], ['list', 480, 480],
] as const)('resolves history settings when %s finishes first and the list supplies %s points', async (first, points, expected) => {
  const page = delayedPage({ sysConfig: { long_history_points: 120, show_price: true } })
  try {
    await page.visit(null)
    await page.visit('a')
    const sysConfig = points === undefined ? { show_price: false } : { show_price: false, long_history_points: points }
    const fresh = { ...page.servers[0], cpu: 80, sysConfig }
    const list = page.delayed({ servers: [fresh, page.servers[1]], perBase: [] })
    const detail = () => page.detail({ ...page.servers[0], cpu: 20, sysConfig: { long_history_points: 360 } })
    page.visibility('hidden')
    page.visibility('visible')
    await act(async () => first === 'list' ? list() : detail())
    await act(async () => first === 'list' ? detail() : list())
    expect(page.view.nodes![0].cfsmServer).toMatchObject({
      cpu: 80, sysConfig: { long_history_points: expected, show_price: false },
    })
    expect(page.history).not.toHaveBeenCalled()
  } finally {
    page.done()
  }
})

// Both lists start after detail. Moving detail's completion across either
// boundary must not change the winning explicit history setting.
it.each([0, 1, 2].flatMap(finish => [
  { finish, values: [480, undefined], expected: 480 },
  { finish, values: [undefined, undefined], expected: 360 },
  { finish, values: [480, 600], expected: 600 },
]))('resolves consecutive snapshots $values with detail at position $finish', async ({ finish, values, expected }) => {
  const page = delayedPage({ sysConfig: { long_history_points: 120, show_price: true } })
  try {
    await page.visit(null)
    await page.visit('a')
    for (let i = 0; i <= values.length; i++) {
      if (i === finish) await act(async () => page.detail({
        ...page.servers[0], sysConfig: { long_history_points: 360 },
      }))
      if (i === values.length) break
      const points = values[i]
      const sysConfig = { show_price: false, ...(points == null ? {} : { long_history_points: points }) }
      const row = { ...page.servers[0], cpu: 70 + i, sysConfig }
      const release = page.delayed({ servers: [row, page.servers[1]], perBase: [] })
      await act(async () => {
        const pending = page.view.reloadNow()
        release()
        await pending
      })
    }
    expect(page.view.nodes![0].cfsmServer).toMatchObject({
      cpu: 71, sysConfig: { long_history_points: expected, show_price: false },
    })
    expect(page.history).not.toHaveBeenCalled()
  } finally {
    page.done()
  }
})

it.each([
  { peerPush: false, off: false }, { peerPush: true, off: false },
  { peerPush: true, off: 'false' }, { peerPush: true, off: '' },
])('re-enables a window-only probe after visibility refresh (peer push: $peerPush, off: $off)', async ({ peerPush, off }) => {
  const page = delayedPage()
  const cu = () => buildNodeProbeLines(page.view.nodes![0], 'ct,cu').find(line => line.key === 'cu')
  const refresh = async (value: number | false) => {
    page.tick()
    const ts = Date.now()
    const row = {
      ...page.servers[0], last_updated: ts,
      ping: [{ ts: ts - 1000, ct: 17, cu: 22 }, { ts, ct: 18, cu: value }],
      loss: [{ ts: ts - 1000, ct: 0, cu: 0 }, { ts, ct: 0, cu: typeof value === 'number' ? 0 : value }],
    }
    const release = page.delayed({ servers: [row, page.servers[1]], perBase: [] })
    page.visibility('hidden')
    page.visibility('visible')
    await act(async () => release())
  }
  try {
    await page.visit(null)
    await refresh(22)
    expect(cu()).toMatchObject({ latest: 22, loss: 0 })
    // Legacy responses also encode a disabled probe as a string.
    await refresh(off as false)
    expect(cu()).toBeUndefined()
    if (peerPush) {
      page.tick()
      page.sockets.at(-1)!.update('a', { timestamp: Date.now(), ping_ct: 19, loss_ct: 0 })
      page.tick()
      const lines = buildNodeProbeLines(page.view.nodes![0], 'ct,cu')
      expect(lines.map(line => [line.key, line.latest])).toEqual([['ct', 19]])
    }
    for (const value of [45, 51, 0]) {
      await refresh(value)
      expect(cu()).toMatchObject({ latest: value, loss: 0 })
      expect(cu()?.slots.at(-1)).toBe(value)
    }
    expect(page.history).not.toHaveBeenCalled()
  } finally {
    page.done()
  }
})

it('keeps a window-only disable across older detail and accepts a newer window on return', async () => {
  const page = delayedPage()
  const t = Date.now() - 5000
  const row = (ts: number, cu: number | false) => ({
    ...page.servers[0], ping: [{ ts, ct: 17, cu }], loss: [{ ts, ct: 0, cu: cu === false ? false as const : 0 }],
  })
  const refresh = async (ts: number, value: number | false) => {
    const release = page.delayed({ servers: [row(ts, value), page.servers[1]], perBase: [] })
    await act(async () => {
      const pending = page.view.reloadNow()
      release()
      await pending
    })
  }
  const cu = () => buildNodeProbeLines(page.view.nodes![0], 'ct,cu').find(line => line.key === 'cu')
  try {
    await page.visit(null)
    await refresh(t, 22)
    expect(cu()?.latest).toBe(22)
    await refresh(t + 2000, false)
    expect(cu()).toBeUndefined()
    await page.visit('a')
    await act(async () => page.detail(row(t + 1000, 199)))
    expect(cu()).toBeUndefined()
    await page.visit(null)
    expect(cu()).toBeUndefined()
    await refresh(t + 3000, 45)
    expect(cu()).toMatchObject({ latest: 45, loss: 0 })
    expect(page.history).not.toHaveBeenCalled()
  } finally {
    page.done()
  }
})

for (const kind of ['list', 'detail']) {
  it.each([
    { patch: undefined, expected: false },
    { patch: { cpu: 77 }, expected: false },
    { patch: { ping_ct: 108, loss_ct: 0 }, expected: false },
    { patch: { ping_cu: false, loss_cu: false }, expected: false },
    { patch: { ping_cu: 0, loss_cu: 0 }, expected: 0 },
    { patch: { ping_cu: null, loss_cu: 100 }, expected: null },
  ])(`keeps probe state independent of other writes during ${kind}: $patch`, async ({ patch, expected }) => {
    const t = Date.now()
    const page = delayedPage({ ping_cu: false, loss_cu: false, ping_ct: 23 })
    try {
      await page.visit(null)
      const fresh = {
        id: 'a', last_updated: t - 1000,
        ping: [{ ts: t - 1000, ct: 11, cu: 199 }], loss: [{ ts: t - 1000, ct: 0, cu: 5 }],
      } as Server
      const release = page.delayed({ servers: [fresh, page.servers[1]], perBase: [] })
      if (kind === 'detail') await page.visit('a')
      const pending = kind === 'list' ? page.view.reloadNow() : null
      if (patch) {
        page.sockets.at(-1)!.update('a', patch)
        page.tick()
      }
      await act(async () => {
        if (pending) { release(); await pending }
        else page.detail(fresh)
      })
      const node = page.view.nodes![0]
      expect(node.cfsmServer.ping_cu).toBe(expected)
      expect(buildNodeProbeLines(node, 'ct,cu').some(line => line.key === 'cu')).toBe(expected !== false)
      expect(node.cfsmServer.ping_ct).toBe(patch?.ping_ct ?? 11)
      expect(node.cfsmPing?.at(-1)?.ct).toBe(node.cfsmServer.ping_ct)
      expect(page.history).not.toHaveBeenCalled()
    } finally {
      page.done()
    }
  })
}

it('keeps a sparse zero after its original WS point ages out during a slow detail read', async () => {
  const page = delayedPage({ ping_cu: false, loss_cu: false })
  try {
    await page.visit(null)
    await page.visit('a')
    const socket = page.sockets.at(-1)!
    const t = Date.now()
    socket.update('a', { ping_cu: 0, loss_cu: 0, timestamp: t })
    page.tick()
    for (let i = 1; i <= 25; i++) {
      socket.update('a', { ping_ct: i, loss_ct: 0, timestamp: t + i * 1000 })
      page.tick()
    }
    await act(async () => page.detail({
      id: 'a', ping: [{ ts: t - 1000, cu: 199 }], loss: [{ ts: t - 1000, cu: 5 }],
    } as Server))
    const node = page.view.nodes![0]
    expect(node.cfsmServer).toMatchObject({ ping_cu: 0, loss_cu: 0, ping_ct: 25 })
    expect(node.cfsmPing).toHaveLength(24)
    expect(node.cfsmPing?.every(row => row.cu === 0)).toBe(true)
    expect(node.cfsmLoss?.every(row => row.cu === 0)).toBe(true)
    expect(page.history).not.toHaveBeenCalled()
  } finally {
    page.done()
  }
})

it.each(['list', 'detail'])('merges sparse WS readings into a full %s window without carrying stale peers', async kind => {
  const t = Math.floor(Date.now() / 1000) * 1000
  const page = delayedPage({
    ping_ct: 8, ping_cu: 33, loss_ct: 4, loss_cu: 5,
    ping: [{ ts: t - 25_000, ct: 8, cu: 33 }], loss: [{ ts: t - 25_000, ct: 4, cu: 5 }],
  })
  try {
    await page.visit(null)
    const ping = Array.from({ length: 20 }, (_, i) => ({ ts: t - (19 - i) * 1000, ct: 70 + i, cu: 180 + i }))
    const loss = ping.map(({ ts }) => ({ ts, ct: 1, cu: 2 }))
    const fresh = { ...page.servers[0], ping, loss, ping_ct: 89, ping_cu: 199, loss_ct: 1, loss_cu: 2 }
    const release = page.delayed({ servers: [fresh, page.servers[1]], perBase: [] })
    if (kind === 'detail') await page.visit('a')
    const reload = kind === 'list' ? page.view.reloadNow() : null
    const socket = page.sockets.at(-1)!
    // The first WS timestamp matches the snapshot's last row, in seconds.
    socket.update('a', { timestamp: t / 1000, ping_ct: 0, loss_ct: 0 })
    page.tick()
    socket.update('a', { timestamp: t + 1000, ping_ct: null, ping_cm: false, loss_cm: false })
    page.tick()
    socket.update('a', { timestamp: t + 2000, ping_ct: 108 })
    page.tick()
    await act(async () => {
      if (reload) { release(); await reload }
      else page.detail(fresh)
    })
    const node = page.view.nodes![0]
    expect(node.cfsmPing?.slice(0, 19)).toEqual(ping.slice(0, 19))
    expect(node.cfsmPing?.slice(19)).toMatchObject([
      { ct: 0, cu: 199 }, { ct: null, cu: 199, cm: false }, { ct: 108, cu: 199 },
    ])
    expect(node.cfsmLoss?.slice(0, 19)).toEqual(loss.slice(0, 19))
    expect(node.cfsmLoss?.slice(19)).toMatchObject([{ ct: 0, cu: 2 }, { ct: 0, cu: 2, cm: false }])
    const lines = buildNodeProbeLines(node, 'ct,cu,cm')
    expect(lines.map(line => [line.key, line.latest, line.slots.at(-1), line.loss])).toEqual([
      ['ct', 108, 108, 0], ['cu', 199, 199, 2],
    ])
    expect(lines[1].slots).toHaveLength(20)
    expect(lines[1].slots.every(v => v !== undefined)).toBe(true)
    expect(page.history).not.toHaveBeenCalled()
  } finally {
    page.done()
  }
})

it('matches a live point inside the returned window and uses its peers even without REST scalars', async () => {
  const t = Math.floor(Date.now() / 1000) * 1000
  const page = delayedPage({ ping_ct: 30, ping_cu: 33, ping_cm: 42 })
  try {
    await page.visit(null)
    await page.visit('a')
    page.sockets.at(-1)!.update('a', { timestamp: (t - 1000) / 1000, ping_ct: 0 })
    page.tick()
    const ping = [
      { ts: t - 2000, ct: 1, cu: 101 }, { ts: t - 1000, ct: 2, cu: 102 },
      { ts: t, ct: 3, cu: 199, cm: null },
    ]
    await act(async () => page.detail({ id: 'a', ping } as Server))
    const node = page.view.nodes![0]
    expect(node.cfsmPing).toHaveLength(3)
    expect(node.cfsmPing?.[1]).toMatchObject({ ct: 0, cu: 102 })
    expect(node.cfsmPing?.[2]).toMatchObject({ ct: 0, cu: 199, cm: null })
    expect(node.cfsmServer).toMatchObject({ ping_ct: 0, ping_cu: 199, ping_cm: null })
    expect(ping[1].ct).toBe(2)
    expect(page.history).not.toHaveBeenCalled()
  } finally {
    page.done()
  }
})

it.each(['list', 'detail'])('retains live latency when a slow %s response supplies empty windows', async kind => {
  const t = Date.now() - 10_000
  const page = delayedPage({ ping: [{ ts: t, ct: 33 }], loss: [{ ts: t, ct: 3 }] })
  try {
    await page.visit(null)
    const fresh = { ...page.servers[0], ping: [], loss: [] }
    const release = page.delayed({ servers: [fresh, page.servers[1]], perBase: [] })
    if (kind === 'detail') await page.visit('a')
    const reload = kind === 'list' ? page.view.reloadNow() : null
    const socket = page.sockets.at(-1)!
    socket.update('a', { ping_ct: null, loss_ct: 100 })
    page.tick()
    socket.update('a', { ping_ct: 0, loss_ct: 0 })
    page.tick()
    await act(async () => {
      if (reload) { release(); await reload }
      else page.detail(fresh)
    })
    const node = page.view.nodes![0]
    expect(node.cfsmPing?.map(row => row.ct)).toEqual([33, null, 0])
    expect(node.cfsmLoss?.map(row => row.ct)).toEqual([3, 100, 0])
    expect(page.history).not.toHaveBeenCalled()
  } finally {
    page.done()
  }
})

it.each(['list', 'detail'])('protects only accepted WS fields during a slow %s response', async (kind) => {
  const page = delayedPage({
    route_ct: '4837', route_go_ct: 'CMI', unlock_meta: 'old', route_cu: 'GIA',
    ping_names: { custom_ct: 'old CT', custom_cu: 'old CU' }, sysConfig: { show_price: true },
  })
  try {
    await page.visit(null)
    const fresh = {
      ...page.servers[0], route_ct: 'CN2 GIA', route_go_ct: '9929', unlock_meta: 'fresh', route_cu: '4837',
      net_in_speed: 900, ping_names: { custom_ct: 'REST CT', custom_cu: 'REST CU' },
      sysConfig: { show_price: false, long_history_points: 60 },
    }
    const release = page.delayed({ servers: [fresh, page.servers[1]], perBase: [] })
    if (kind === 'detail') await page.visit('a')
    const reload = kind === 'list' ? page.view.reloadNow() : null
    const socket = page.sockets.at(-1)!
    socket.update('a', {
      route_ct: null, route_go_ct: null, unlock_meta: null, route_cu: '', net_in_speed: 0,
      ping_names: { custom_ct: 'live CT' }, sysConfig: { long_history_points: 120 },
    })
    page.tick()
    socket.update('a', { ping_names: { custom_cm: 'live CM' }, ping_ct: 0, ping_cu: null, ping_cm: false })
    page.tick()
    await act(async () => {
      if (reload) { release(); await reload }
      else page.detail(fresh)
    })
    expect(page.view.nodes![0].cfsmServer).toMatchObject({
      route_ct: 'CN2 GIA', route_go_ct: '9929', unlock_meta: 'fresh', route_cu: '', net_in_speed: 0,
      ping_names: { custom_ct: 'live CT', custom_cu: 'REST CU', custom_cm: 'live CM' },
      sysConfig: { show_price: false, long_history_points: 120 }, ping_ct: 0, ping_cu: null, ping_cm: false,
    })
    expect(page.history).not.toHaveBeenCalled()
  } finally {
    page.done()
  }
})

it('reuses unchanged derived fields but publishes every real change and minute rollover', () => {
  const start = Date.now()
  const now = vi.spyOn(Date, 'now').mockReturnValue(start)
  const raw = { id: '1', last_updated: start, boot_time: String(start - 90_000), load_avg: '1 2 3',
    route_ct: 'CN2 GIA', net_in_speed: 50, cpu: 20 } as Server
  const original = serverToNode(raw)
  const previous = new Map([[original.id, original]])
  const reuse = (n: Node) => reuseNodes(previous, [n])[0]
  expect(reuse(serverToNode({ ...raw }))).toBe(original)
  now.mockReturnValue(start + 1000)
  expect(reuse(serverToNode(raw))).toBe(original)
  for (const patch of [{ cpu: 0 }, { net_in_speed: 0 }, { load_avg: '1 2 4' }, { route_ct: 'GIA' },
    { route_go_ct: 'CMI' }, { unlock_meta: '{}' }, { last_updated: start + 1000 }, { ping: [] }]) {
    expect(reuse(serverToNode({ ...raw, ...patch }))).not.toBe(original)
  }
  now.mockReturnValue(start + 30_000)
  expect(reuse(serverToNode(raw)).metrics?.uptime).toBe(120)
  now.mockReturnValue(start + ONLINE_THRESHOLD_MS)
  expect(reuse(serverToNode(raw)).online).toBe(false)
})

it('skips mapping untouched WS peers only until their next uptime or online transition', async () => {
  const page = delayedPage()
  const map = vi.spyOn(adapter, 'serverToNode')
  try {
    page.servers[0].boot_time = String(Date.now() - 58_000)
    await page.visit(null)
    const original = page.view.nodes![0]
    const push = () => {
      map.mockClear()
      page.sockets.at(-1)!.update('b', { cpu: 42 })
      page.tick()
    }
    push()
    expect(map.mock.calls.map(([s]) => s.id)).toEqual(['b'])
    expect(page.view.nodes![0]).toBe(original)
    expect(page.view.nodes![1].metrics?.cpu).toBe(42)
    push()
    expect(page.view.nodes![0].metrics?.uptime).toBe(60)
    vi.setSystemTime(Date.now() + ONLINE_THRESHOLD_MS)
    push()
    expect(page.view.nodes![0].online).toBe(false)
    expect(page.view.nodes![1].online).toBe(true)
    page.sockets.at(-1)!.update('a', { cpu: 0, net_in_speed: 0, net_out_speed: 5 })
    page.tick()
    expect(page.view.nodes![0]).toMatchObject({ online: true, metrics: { cpu: 0, net_rx: 0, net_tx: 5 } })
    expect(page.load).toHaveBeenCalledTimes(1)
    expect(page.history).not.toHaveBeenCalled()
  } finally {
    page.done()
  }
})

it('retires old roster IDs without forgetting nodes that are merely offline', () => {
  const node = serverToNode({ id: 'kept', last_updated: Date.now(), net_in_speed: 1 } as Server)
  sample([node], 0)
  for (let i = 1; i <= 5000; i++) {
    sample([{ ...node, online: false }, { ...node, id: String(i) }], i * 1000)
  }
  expect(speedHistory).toHaveLength(601)
  expect(speedHistory[0].seenBefore).toEqual(new Set(['kept']))
})

it('preserves missing rates, real zeroes and the last known direction on partial WS pushes', () => {
  const raw = { id: 'a', last_updated: Date.now(), net_in_speed: 200 } as Server
  const first = serverToNode(raw)
  expect(liveSample(first)).toMatchObject({ net_rx: 200, net_tx: undefined })
  expect(rate(first.metrics?.net_tx)).toBe('—')
  sample([first], 0)
  const patch = mergeServerMetrics(raw, { net_out_speed: 0 }, Date.now())
  sample([serverToNode(patch)], 1000)
  sample([serverToNode({ ...patch, net_in_speed: null })], 2000)
  sample([serverToNode(patch)], 3000)
  const points = throughput(['a'])
  expect(points).toEqual([
    { at: 0, rx: 200, tx: null },
    { at: 1000, rx: 200, tx: 0 },
    { at: 2000, rx: null, tx: 0 },
    { at: 3000, rx: 200, tx: 0 },
  ])
  const card = evenGrain(nodeThroughput('a'))
  expect(card).toEqual(points)
  expect(trafficPaths(card, (p) => p.rx, 200).lines).toHaveLength(2)
  expect(trafficPaths(card, (p) => p.tx, 200).lines).toHaveLength(1)
})

it('records a lapse during translation without sampling unchanged nodes or reloading the homepage', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const start = Date.now()
  const now = vi.spyOn(Date, 'now').mockReturnValue(start)
  const server = { id: 'a', last_updated: start, net_in_speed: 7, net_out_speed: 13 } as Server
  const load = vi.spyOn(cfsmApi, 'fetchAllServers').mockResolvedValue({ servers: [server], perBase: [] })
  vi.spyOn(CfsmWsManager.prototype, 'start').mockImplementation(() => {})
  const params = {
    ready: true, sites: [], primaryConfig: null, openNodeId: null, wsPausedByTimeout: false,
    onAuthError: vi.fn(), onTurnstileError: vi.fn(), onWsTimeout: vi.fn(),
  }
  function Homepage({ lang }: { lang: string }) {
    const { nodes } = useCfsmNodes({ ...params, lang })
    return String(nodes?.[0]?.online)
  }
  const host = document.createElement('div')
  const root = createRoot(host)
  try {
    await act(async () => root.render(<Homepage lang="en" />))
    expect(host.textContent).toBe('true')
    now.mockReturnValue(start + ONLINE_THRESHOLD_MS - 1)
    act(() => root.render(<Homepage lang="zh-TW" />))
    expect(throughput(['a'])).toEqual([{ at: start, rx: 7, tx: 13 }])
    now.mockReturnValue(start + ONLINE_THRESHOLD_MS)
    act(() => root.render(<Homepage lang="en" />))
    expect(host.textContent).toBe('false')
    expect(throughput(['a']).at(-1)).toEqual({ at: start + ONLINE_THRESHOLD_MS, rx: null, tx: null })
    expect(load).toHaveBeenCalledTimes(1)
  } finally {
    act(() => root.unmount())
  }
})

it('samples all sites once per tick even when two sites share a server id', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.useFakeTimers()
  const sockets: Socket[] = []
  class Socket {
    readyState = 1
    onmessage?: (event: { data: string }) => void
    constructor() { sockets.push(this) }
    close() { this.readyState = 3 }
    update(rx: number) {
      const samples = [{ ts: Date.now(), data: { net_in_speed: rx } }]
      this.onmessage?.({ data: JSON.stringify({ type: 'batchUpdate', updates: [{ serverId: '1', samples }] }) })
    }
  }
  vi.stubGlobal('WebSocket', Socket)
  const servers = ['a', 'b'].map((site, i) => ({
    id: '1', _uid: site, _apiBase: 'https://' + site + '.test', last_updated: Date.now(),
    net_in_speed: i * 1000, net_out_speed: i + 1,
  } as Server))
  const load = vi.spyOn(cfsmApi, 'fetchAllServers').mockResolvedValue({ servers, perBase: [] })
  const history = vi.spyOn(cfsmApi, 'fetchServerHistory')
  const params = {
    ready: true, sites: [], primaryConfig: null, openNodeId: null, wsPausedByTimeout: false,
    onAuthError: vi.fn(), onTurnstileError: vi.fn(), onWsTimeout: vi.fn(),
  }
  let rows: Node[] = []
  function Homepage() {
    const { nodes } = useCfsmNodes(params)
    rows = nodes ?? []
    return nodes?.map(n => n.metrics?.net_rx).join(',')
  }
  const host = document.createElement('div')
  const root = createRoot(host)
  try {
    await act(async () => root.render(<Homepage />))
    expect(sockets).toHaveLength(2)
    expect(host.textContent).toBe('0,1000')
    sockets[0].update(1000)
    sockets[1].update(0)
    act(() => vi.advanceTimersByTime(1000))
    expect(host.textContent).toBe('1000,0')
    expect(throughput(['a', 'b']).map(({ rx, tx }) => [rx, tx])).toEqual([[1000, 3], [1000, 3]])
    const [stable, changed] = rows
    sockets[1].update(50)
    act(() => vi.advanceTimersByTime(2000))
    expect(host.textContent).toBe('1000,50')
    expect(rows[0]).toBe(stable)
    expect(rows[1]).not.toBe(changed)
    expect(nodeThroughput('a').map(p => p.rx)).toEqual([0, 1000, 1000])
    expect(throughput(['a', 'b']).map(p => p.rx)).toEqual([1000, 1000, 1050])
    const last = rows[1]
    sockets[1].update(50)
    act(() => vi.advanceTimersByTime(1000))
    expect(rows[0]).toBe(stable)
    expect(rows[1]).not.toBe(last)
    expect(liveSample(rows[1])!.ts).toBeGreaterThan(liveSample(last)!.ts)
    expect(load).toHaveBeenCalledTimes(1)
    expect(history).not.toHaveBeenCalled()
  } finally {
    act(() => root.unmount())
    vi.useRealTimers()
  }
})

it('breaks aggregate history during detail visits and waits briefly for staggered site updates', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.useFakeTimers()
  const sockets: Socket[] = []
  class Socket {
    readyState = 1
    onmessage?: (event: { data: string }) => void
    constructor() { sockets.push(this) }
    close() { this.readyState = 3 }
    update(data: Partial<Server>) {
      const samples = [{ ts: Date.now(), data }]
      this.onmessage?.({ data: JSON.stringify({ type: 'batchUpdate', updates: [{ serverId: '1', samples }] }) })
    }
  }
  vi.stubGlobal('WebSocket', Socket)
  const servers = ['a', 'b'].map((site, i) => ({
    id: '1', _uid: site, _apiBase: 'https://' + site + '.test', last_updated: Date.now(),
    net_in_speed: i * 1000, net_out_speed: i + 1,
  } as Server))
  const load = vi.spyOn(cfsmApi, 'fetchAllServers').mockResolvedValue({ servers, perBase: [] })
  vi.spyOn(cfsmApi, 'fetchServerDetail').mockResolvedValue({ data: servers[0], status: 200, baseUrl: servers[0]._apiBase! })
  const history = vi.spyOn(cfsmApi, 'fetchServerHistory')
  const params = {
    ready: true, sites: [], primaryConfig: null, wsPausedByTimeout: false,
    onAuthError: vi.fn(), onTurnstileError: vi.fn(), onWsTimeout: vi.fn(),
  }
  let displayed: Node[] = []
  function Page({ id }: { id: string | null }) {
    const { nodes } = useCfsmNodes({ ...params, openNodeId: id })
    displayed = nodes ?? []
    return nodes?.map((n) => n.metrics?.net_rx).join(',')
  }
  const host = document.createElement('div')
  const root = createRoot(host)
  const visit = (id: string | null) => act(async () => root.render(<Page id={id} />))
  const tick = () => act(() => vi.advanceTimersByTime(1000))
  const totals = () => throughput(['a', 'b']).map(({ rx, tx }) => [rx, tx])
  try {
    await visit(null)
    await visit('a')
    sockets[2].update({ net_in_speed: 1000 })
    tick()
    expect(host.textContent).toBe('1000,1000')
    expect(totals()).toEqual([[1000, 3]])
    await visit(null)
    sockets[3].update({ net_in_speed: 1000, net_out_speed: 1 })
    tick()
    expect(totals()).toEqual([[1000, 3]])
    sockets[4].update({ net_in_speed: 0, net_out_speed: 2 })
    tick()
    expect(totals()).toEqual([[1000, 3], [null, null], [1000, 3]])
    await visit('a')
    await visit(null)
    sockets[6].update({ net_in_speed: 300, net_out_speed: 4 })
    sockets[7].update({ cpu: 42 })
    tick()
    tick()
    tick()
    expect(totals().at(-1)).toEqual([300, 4])
    expect(displayed[1].metrics).toMatchObject({ cpu: 42, net_rx: undefined, net_tx: undefined })
    expect(displayed[1].cfsmServer.net_out_speed).toBe(2)
    sockets[7].update({ net_in_speed: 400 })
    tick()
    expect(totals().at(-1)).toEqual([700, 4])
    expect(displayed[1].metrics).toMatchObject({ net_rx: 400, net_tx: undefined })
    sockets[7].update({ net_out_speed: 5 })
    tick()
    expect(totals().at(-1)).toEqual([700, 9])
    await visit('a')
    await visit(null)
    vi.setSystemTime(Date.now() + ONLINE_THRESHOLD_MS)
    sockets[9].update({ net_in_speed: 400, net_out_speed: 0 })
    tick()
    expect(displayed[1].online).toBe(false)
    sockets[10].update({ cpu: 12 })
    tick()
    expect(displayed[1].online).toBe(true)
    expect(displayed[1].metrics).toMatchObject({ cpu: 12, net_rx: undefined, net_tx: undefined })
    expect(totals().at(-1)).toEqual([400, 0])
    sockets[10].update({ net_in_speed: 0, net_out_speed: 5 })
    tick()
    expect(displayed[1].metrics).toMatchObject({ net_rx: 0, net_tx: 5 })
    expect(totals().at(-1)).toEqual([400, 5])
    expect(load).toHaveBeenCalledTimes(1)
    expect(history).not.toHaveBeenCalled()
  } finally {
    act(() => root.unmount())
    vi.useRealTimers()
  }
})
