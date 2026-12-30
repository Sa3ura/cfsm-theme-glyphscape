import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

describe("shared animation clock", () => {
  const frames = new Map<number, FrameRequestCallback>()
  let id = 0
  let beat: typeof import("./beat")

  beforeEach(async () => {
    vi.resetModules()
    vi.useFakeTimers()
    vi.stubGlobal("requestAnimationFrame", (fn: FrameRequestCallback) => {
      frames.set(++id, fn)
      return id
    })
    vi.stubGlobal("cancelAnimationFrame", (key: number) => frames.delete(key))
    beat = await import("./beat")
  })

  afterEach(() => {
    frames.clear()
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  function refresh(ms: number) {
    vi.advanceTimersByTime(ms)
    const due = [...frames]
    for (const [key, fn] of due) {
      if (frames.delete(key)) fn(performance.now())
    }
    return due.length
  }

  it.each([60, 120, 165])("shares frames and limits idle work on a %i Hz display", (hz) => {
    const loop = () => {
      const times: number[] = []
      const step = (now: number) => {
        times.push(now)
        next = beat.requestBeat(step)
      }
      let next = beat.requestBeat(step)
      return { times, stop: () => beat.cancelFrame(next) }
    }
    const a = loop()
    const b = loop()
    let requested = 0
    for (let i = 1; i <= hz; i++) {
      requested += refresh(Math.round(i * 1000 / hz) - performance.now())
    }
    expect(a.times).toEqual(b.times)
    expect(a.times.length).toBeGreaterThanOrEqual(27)
    expect(a.times.length).toBeLessThanOrEqual(beat.BEAT_FPS + 1)
    expect(requested).toBeLessThanOrEqual(61)
    a.stop()
    b.stop()
    expect(vi.getTimerCount()).toBe(0)
    expect(refresh(1000)).toBe(0)
    const wake = vi.fn()
    beat.requestBeat(wake)
    refresh(16)
    expect(wake).toHaveBeenCalledOnce()
  })

  it("isolates failing jobs and respects cancellations within the same frame", () => {
    const report = vi.fn()
    vi.stubGlobal("reportError", report)
    const cancelled = vi.fn()
    const remaining = vi.fn()
    beat.requestBeat(() => {
      beat.cancelFrame(second)
      throw new Error("failed animation")
    })
    const second = beat.requestBeat(cancelled)
    beat.requestBeat(remaining)
    beat.cancelFrame(requestAnimationFrame(cancelled))
    refresh(16)
    expect(cancelled).not.toHaveBeenCalled()
    expect(remaining).toHaveBeenCalledOnce()
    expect(report).toHaveBeenCalledOnce()
    beat.cancelFrame(beat.requestBeat(cancelled))
    expect(refresh(40)).toBe(0)
  })
})
