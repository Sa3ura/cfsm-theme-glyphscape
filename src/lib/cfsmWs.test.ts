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

  it('ticks only while every socket is open', () => {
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
