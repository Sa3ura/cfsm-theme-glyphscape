// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

type Callback = () => void
let resized: Callback[] = []
type Changed = (records: Pick<MutationRecord, "type" | "target">[]) => void
let mutated: Changed[] = []
let seen: ((entries: { isIntersecting: boolean }[]) => void)[] = []

class FakeResize {
  constructor(cb: Callback) {
    resized.push(cb)
  }
  observe() {}
  disconnect() {}
}
class FakeMutation {
  constructor(cb: Changed) {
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
const mutate = (type: MutationRecord["type"] = "characterData", target: Node = document.body) =>
  mutated.forEach((cb) => cb([{ type, target }]))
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
    vi.restoreAllMocks()
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it("measures a replaced header immediately and clears an obsolete text timer", async () => {
    const { measure, stop, settle } = await follow()
    resize()
    frame()
    const roll = document.createElement("span")
    roll.dataset.roll = ""
    mutate("childList", roll)
    frame()
    expect(measure).toHaveBeenCalledTimes(1)
    mutate("childList")
    frame()
    expect(measure).toHaveBeenCalledTimes(2)
    vi.advanceTimersByTime(settle + 16)
    expect(measure).toHaveBeenCalledTimes(2)
    stop()
  })

  it("defers an already queued measurement when the header leaves the viewport", async () => {
    const { measure, stop } = await follow()
    resize()
    view(false)
    frame()
    expect(measure).not.toHaveBeenCalled()
    view(true)
    frame()
    expect(measure).toHaveBeenCalledOnce()
    stop()
  })

  it("limits high-density scenes when GPU rendering is unavailable, even with storage blocked", async () => {
    const { sceneDpr, setCardless, isCardless } = await import("./pond")
    vi.stubGlobal("localStorage", { setItem() { throw new Error("blocked") }, removeItem() { throw new Error("blocked") } })
    expect(setCardless(true)).toBe(true)
    expect(sceneDpr()).toBe(1)
    expect(isCardless()).toBe(true)
    expect(setCardless(true)).toBe(false)
    expect(setCardless(false)).toBe(true)
    expect(sceneDpr()).toBe(2)
  })

  it("paints on resize and palette changes, then rests until motion is enabled", async () => {
    const { mount, PondRenderer } = await import("@/vendor/ascii-pond/pond.js")
    const media = Object.assign(new EventTarget(), { matches: true })
    vi.stubGlobal("matchMedia", (query: string) => query.includes("reduced-motion") ? media : new EventTarget())
    const canvas = document.createElement("canvas")
    vi.spyOn(canvas, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 800, 320))
    vi.spyOn(canvas, "getContext").mockReturnValue(null)
    const draw = vi.spyOn(PondRenderer.prototype, "render").mockImplementation(() => {})
    const scene = mount(canvas)
    try {
      expect(draw).toHaveBeenCalledOnce()
      scene.resize()
      expect(draw).toHaveBeenCalledOnce()
      scene.setTheme(true)
      expect(draw).toHaveBeenCalledTimes(2)
      frame()
      draw.mockClear()
      vi.advanceTimersByTime(500)
      expect(draw).not.toHaveBeenCalled()
      media.matches = false
      media.dispatchEvent(new Event("change"))
      vi.advanceTimersByTime(100)
      expect(scene.pond.time).toBeGreaterThan(0)
    } finally {
      scene.destroy()
    }
    expect(vi.getTimerCount()).toBe(0)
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
