// @vitest-environment jsdom
import { act } from "react"
import { createRoot } from "react-dom/client"
import { expect, it, vi } from "vitest"

const speed = vi.hoisted(() => ({ rx: 0 }))
vi.mock("@/lib/api", async (load) => ({
  ...await load<typeof import("@/lib/api")>(),
  throughput: () => [{ at: 0, rx: speed.rx, tx: 0 }],
}))

it("updates rolling rates on consecutive 120 Hz frames and cancels on unmount", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  vi.stubGlobal("matchMedia", () => ({ matches: false }))
  const queue = new Map<number, FrameRequestCallback>()
  let id = 0
  vi.stubGlobal("requestAnimationFrame", (fn: FrameRequestCallback) => {
    queue.set(++id, fn)
    return id
  })
  vi.stubGlobal("cancelAnimationFrame", (handle: number) => queue.delete(handle))
  const host = document.createElement("div")
  const root = createRoot(host)
  try {
    const { Hero } = await import("./Hero")
    const render = () => act(() => root.render(
      <Hero nodes={[]} scope={[]} region={null} onRegion={() => {}} summary globe={false}
        cost={false} rates={{ cny: { CNY: 1, USD: 7 }, date: "", live: false }} primary="CNY" />,
    ))
    render()
    speed.rx = 10_000_000
    render()
    const start = performance.now()
    const values = new Set<string | null>()
    for (let i = 1; i <= 4; i++) {
      const due = [...queue.values()]
      queue.clear()
      act(() => due.forEach((fn) => fn(start + i * 1000 / 120)))
      values.add(host.querySelector("[data-roll]")!.textContent)
    }
    expect(values.size).toBe(4)
    expect(queue.size).toBeGreaterThan(0)
  } finally {
    act(() => root.unmount())
    vi.unstubAllGlobals()
  }
  expect(queue.size).toBe(0)
})
