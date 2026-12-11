// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

type Callback = () => void
let resized: Callback[] = []
let mutated: Callback[] = []
let seen: ((entries: { isIntersecting: boolean }[]) => void)[] = []

class FakeResize {
  constructor(cb: Callback) {
    resized.push(cb)
  }
  observe() {}
  disconnect() {}
}
class FakeMutation {
  constructor(cb: Callback) {
    mutated.push(cb)
  }
  observe() {}
  disconnect() {}
}
class FakeIntersection {
  constructor(cb: (entries: { isIntersecting: boolean }[]) => void) {
    seen.push(cb)
  }
  observe() {}
  disconnect() {}
}

const resize = () => resized.forEach((cb) => cb())
const mutate = () => mutated.forEach((cb) => cb())
const view = (isIntersecting: boolean) => seen.forEach((cb) => cb([{ isIntersecting }]))
/** One display frame. */
const frame = () => vi.advanceTimersByTime(16)

async function follow() {
  const { followLayout, TEXT_SETTLE_MS } = await import("./pond")
  const measure = vi.fn()
  const stop = followLayout(document.createElement("div"), measure)
  return { measure, stop, settle: TEXT_SETTLE_MS }
}

describe("followLayout", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "requestAnimationFrame", "cancelAnimationFrame", "performance"] })
    resized = []
    mutated = []
    seen = []
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
    vi.stubGlobal("ResizeObserver", FakeResize)
    vi.stubGlobal("MutationObserver", FakeMutation)
    vi.stubGlobal("IntersectionObserver", FakeIntersection)
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it("measures a resize the next frame", async () => {
    const { measure, stop } = await follow()
    resize()
    resize()
    frame()
    expect(measure).toHaveBeenCalledTimes(1)
    resize()
    frame()
    expect(measure).toHaveBeenCalledTimes(2)
    stop()
  })

  it("measures rolling figures a few times, not every frame, and their last value", async () => {
    const { measure, stop, settle } = await follow()
    // A roll: the text changes every frame for half a second.
    for (let t = 0; t < 550; t += 16) {
      mutate()
      frame()
    }
    const during = measure.mock.calls.length
    expect(during).toBeGreaterThanOrEqual(2)
    expect(during).toBeLessThanOrEqual(Math.ceil(550 / settle) + 1)
    // The last change, made after the last measure, is measured once it settles.
    const after = measure.mock.calls.length
    vi.advanceTimersByTime(settle + 16)
    expect(measure.mock.calls.length).toBe(after + 1)
    vi.advanceTimersByTime(2000)
    expect(measure.mock.calls.length).toBe(after + 1)
    stop()
  })

  it("measures nothing while out of sight, then once on coming back", async () => {
    const { measure, stop } = await follow()
    view(false)
    for (let i = 0; i < 20; i++) {
      mutate()
      resize()
      frame()
    }
    vi.advanceTimersByTime(1000)
    expect(measure).not.toHaveBeenCalled()
    view(true)
    frame()
    expect(measure).toHaveBeenCalledTimes(1)
    stop()
  })

  it("does not measure on coming back when nothing changed", async () => {
    const { measure, stop } = await follow()
    view(false)
    vi.advanceTimersByTime(1000)
    view(true)
    frame()
    expect(measure).not.toHaveBeenCalled()
    stop()
  })

  it("leaves nothing pending once stopped", async () => {
    const { measure, stop } = await follow()
    resize()
    mutate()
    stop()
    vi.advanceTimersByTime(2000)
    expect(measure).not.toHaveBeenCalled()
  })
})
