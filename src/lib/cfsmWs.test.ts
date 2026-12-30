// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CfsmWsManager, type WsManagerCallbacks } from './cfsmWs'

class FakeSocket {
  static all: FakeSocket[] = []
  readyState = 0
  onopen: (() => void) | null = null
  onmessage: ((ev: { data: string }) => void) | null = null
  onclose: ((ev: { code: number }) => void) | null = null
  onerror: (() => void) | null = null
  sent: string[] = []
  constructor(public url: string) {
    FakeSocket.all.push(this)
  }
  send(data: string) {
    this.sent.push(data)
  }
  close() {
    this.readyState = 3
  }
  open() {
    this.readyState = 1
    this.onopen?.()
  }
  drop(code = 1006) {
    this.readyState = 3
    this.onclose?.({ code })
  }
}

const latest = () => FakeSocket.all[FakeSocket.all.length - 1]
const target = { baseUrl: '', scope: 'all' as const, ids: ['a'] }

function manager(extra: Partial<WsManagerCallbacks> = {}) {
  const status: boolean[] = []
  const ticks = vi.fn()
  const reconnected = vi.fn()
  const m = new CfsmWsManager({
    onBatchFlush: () => {},
    onTimeoutReached: () => {},
    onVisibilityRestored: () => {},
    onStatusChange: (down) => status.push(down),
    onLiveTick: ticks,
    onReconnected: reconnected,
    ...extra,
  })
  return { m, status, ticks, reconnected }
}

describe('CfsmWsManager liveness', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    FakeSocket.all = []
    vi.stubGlobal('WebSocket', FakeSocket)
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('only reconnects after the latest visibility restore settles', async () => {
    const state = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
    const releases: (() => void)[] = []
    const flush = vi.fn()
    const { m } = manager({
      onBatchFlush: flush,
      onVisibilityRestored: () => new Promise<void>(resolve => releases.push(resolve)),
    })
    const show = (value: DocumentVisibilityState) => {
      state.mockReturnValue(value)
      document.dispatchEvent(new Event('visibilitychange'))
    }
    try {
      m.start([target])
      latest().open()
      const samples = [{ ts: Date.now(), data: { net_in_speed: 42 } }]
      latest().onmessage?.({ data: JSON.stringify({ type: 'batchUpdate', updates: [{ serverId: 'a', samples }] }) })
      show('hidden')
      show('visible')
      show('hidden')
      show('visible')
      releases[0]()
      await vi.advanceTimersByTimeAsync(1000)
      expect(FakeSocket.all).toHaveLength(1)
      expect(flush).not.toHaveBeenCalled()
      releases[1]()
      await vi.advanceTimersByTimeAsync(1)
      expect(FakeSocket.all).toHaveLength(2)
    } finally {
      m.stop()
    }
  })

  it('reports down until the socket opens, and again when it drops', () => {
    const { m, status } = manager()
    m.start([target])
    expect(status).toEqual([true])
    latest().open()
    expect(status).toEqual([true, false])
    latest().drop()
    expect(status).toEqual([true, false, true])
    m.stop()
    expect(status.at(-1)).toBe(false)
  })

  it('keeps independent name updates received during the same render interval', () => {
    const flush = vi.fn()
    const { m } = manager({ onBatchFlush: flush })
    m.start([target])
    const ws = latest()
    ws.open()
    const samples = [
      { ping_names: { custom_ct: 'A' }, sysConfig: { show_price: false }, route_ct: '', route_go_cm: 'CMI', unlock_meta: 'new' },
      { ping_names: { node_4: 'B' }, sysConfig: { long_history_points: 60 }, route_ct: null, route_go_cm: null, unlock_meta: null },
      { ping_ct: 12, ping_cu: null, loss_cm: false },
    ]
      .map(data => ({ ts: Date.now(), data }))
    ws.onmessage?.({ data: JSON.stringify({ type: 'batchUpdate', updates: [{ serverId: 'a', samples }] }) })
    vi.advanceTimersByTime(1000)
    expect(flush.mock.calls[0][0].get('').get('a')).toMatchObject({
      ping_names: { custom_ct: 'A', node_4: 'B' }, ping_ct: 12, ping_cu: null, loss_cm: false,
      sysConfig: { show_price: false, long_history_points: 60 }, route_ct: '', route_go_cm: 'CMI', unlock_meta: 'new',
    })
    m.stop()
  })

  it('ticks only while a socket is open', () => {
    const { m, ticks } = manager()
    m.start([target])
    vi.advanceTimersByTime(3000)
    expect(ticks).not.toHaveBeenCalled()
    latest().open()
    vi.advanceTimersByTime(3000)
    expect(ticks).toHaveBeenCalledTimes(3)
    latest().drop()
    vi.advanceTimersByTime(500)
    expect(ticks).toHaveBeenCalledTimes(3)
    m.stop()
  })

  it('keeps retrying slowly once the fast attempts run out', () => {
    const { m } = manager()
    m.start([target])
    for (let i = 0; i < 10; i++) {
      latest().drop()
      vi.advanceTimersByTime(30_000)
    }
    const before = FakeSocket.all.length
    latest().drop()
    vi.advanceTimersByTime(60_000)
    expect(FakeSocket.all.length).toBe(before)
    vi.advanceTimersByTime(5 * 60_000)
    expect(FakeSocket.all.length).toBe(before + 1)
    m.stop()
  })

  it('retries at once when the browser comes back online, without doubling an open socket', () => {
    const { m } = manager()
    m.start([target])
    latest().drop()
    const before = FakeSocket.all.length
    window.dispatchEvent(new Event('online'))
    expect(FakeSocket.all.length).toBe(before + 1)
    window.dispatchEvent(new Event('online'))
    expect(FakeSocket.all.length).toBe(before + 1)
    m.stop()
  })

  it('asks for a fresh snapshot only after a gap, not a blip', () => {
    const { m, reconnected } = manager()
    m.start([target])
    latest().open()
    latest().drop()
    vi.advanceTimersByTime(1000)
    latest().open()
    expect(reconnected).not.toHaveBeenCalled()
    latest().drop()
    vi.advanceTimersByTime(15_000)
    latest().open()
    expect(reconnected).toHaveBeenCalledTimes(1)
    m.stop()
  })

  it('ignores the close of a socket a retry already replaced', () => {
    const { m, status, reconnected } = manager()
    m.start([target])
    const old = latest()
    old.open()
    old.readyState = 2 // closing
    m.reconnectNow()
    const fresh = latest()
    expect(fresh).not.toBe(old)
    fresh.open()
    old.drop()
    expect(status.at(-1)).toBe(false)
    // Had the stale close been counted, this later blip would be measured from it
    // and read as a long gap.
    vi.advanceTimersByTime(60_000)
    fresh.drop()
    vi.advanceTimersByTime(1000)
    latest().open()
    expect(reconnected).not.toHaveBeenCalled()
    m.stop()
  })

  it('pings only a quiet socket, with the frame the hub answers by itself', () => {
    const { m } = manager()
    m.start([target])
    const ws = latest()
    ws.open()
    // A push every 10 s: never quiet long enough for a ping.
    for (let i = 0; i < 6; i++) {
      vi.advanceTimersByTime(10_000)
      ws.onmessage?.({ data: JSON.stringify({ type: 'batchUpdate', updates: [] }) })
    }
    expect(ws.sent.filter((d) => d.includes('ping'))).toEqual([])
    vi.advanceTimersByTime(30_000)
    expect(ws.sent.filter((d) => d.includes('ping'))).toEqual(['{"type":"ping"}'])
    m.stop()
  })

  it('takes a socket silent through two pings for dead, and retries', () => {
    const { m, status } = manager()
    m.start([target])
    const ws = latest()
    ws.open()
    vi.advanceTimersByTime(74_000)
    expect(status.at(-1)).toBe(false)
    expect(latest()).toBe(ws)
    vi.advanceTimersByTime(1_000)
    // Still OPEN as far as the browser knows, but replaced and reported down.
    expect(status.at(-1)).toBe(true)
    vi.advanceTimersByTime(1_000)
    expect(latest()).not.toBe(ws)
    m.stop()
  })

  it('reloads the snapshot when the replaced socket reopens, counting the gap from its silence', () => {
    const { m, reconnected } = manager()
    m.start([target])
    latest().open()
    vi.advanceTimersByTime(76_000)
    vi.advanceTimersByTime(1_000)
    latest().open()
    expect(reconnected).toHaveBeenCalledTimes(1)
    m.stop()
  })

  it('keeps a quiet socket that answers its ping', () => {
    const { m, status } = manager()
    m.start([target])
    const ws = latest()
    ws.open()
    vi.advanceTimersByTime(31_000)
    ws.onmessage?.({ data: JSON.stringify({ type: 'pong' }) })
    vi.advanceTimersByTime(60_000)
    expect(status.at(-1)).toBe(false)
    expect(latest()).toBe(ws)
    m.stop()
  })

  it('ticks for the sites whose socket is open, while another is down', () => {
    const { m, ticks } = manager()
    m.start([target, { baseUrl: 'https://b.example', scope: 'all', ids: ['b'] }])
    const [a, b] = FakeSocket.all
    a.open()
    b.drop()
    vi.advanceTimersByTime(1000)
    const live = ticks.mock.calls.at(-1)![0] as (base: string, id: string) => boolean
    expect(live('', 'a')).toBe(true)
    expect(live('https://b.example', 'b')).toBe(false)
    m.stop()
  })

  it('on a node page, ticks only for the node it subscribes to', () => {
    const { m, ticks } = manager()
    m.start([{ baseUrl: '', scope: 'single', ids: ['a'], serverId: 'a' }])
    latest().open()
    vi.advanceTimersByTime(1000)
    const live = ticks.mock.calls.at(-1)![0] as (base: string, id: string) => boolean
    expect(live('', 'a')).toBe(true)
    expect(live('', 'b')).toBe(false)
    m.stop()
  })

  it('does not retry a socket refused by policy until asked', () => {
    const { m } = manager()
    m.start([target])
    latest().drop(1008)
    const before = FakeSocket.all.length
    vi.advanceTimersByTime(10 * 60_000)
    expect(FakeSocket.all.length).toBe(before)
    m.reconnectNow()
    expect(FakeSocket.all.length).toBe(before + 1)
    m.stop()
  })
})
