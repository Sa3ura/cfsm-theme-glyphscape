// @vitest-environment jsdom
import { act } from "react"
import { createRoot } from "react-dom/client"
import { afterEach, expect, it, vi } from "vitest"
import type { Node } from "@/lib/api"

afterEach(() => {
  vi.doUnmock("@/components/Globe")
  vi.resetModules()
  vi.unstubAllGlobals()
})

it("retains the canvas across live updates, skipping metric-only renders and tracking flags per site", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  const Globe = vi.fn(({ markers }: { markers: { online: number }[] }) => <canvas data-online={markers[0].online} />)
  vi.doMock("@/components/Globe", () => ({ Globe }))
  const { Regions } = await import("./Regions")
  const host = document.createElement("div")
  const root = createRoot(host)
  const onPick = vi.fn()
  const render = (node: Node) => act(async () => {
    root.render(<Regions nodes={[node]} selected={null} onPick={onPick} />)
  })
  const node = { country: "jp", online: true, apiBase: "https://one.example" } as Node
  try {
    await render(node)
    const canvas = host.querySelector("canvas")!
    expect(canvas.dataset.online).toBe("1")
    const initial = Globe.mock.calls.length
    for (let i = 0; i < 20; i++) await render({ ...node, total_rx: i })
    expect(Globe).toHaveBeenCalledTimes(initial)
    await render({ ...node, online: false })
    expect(host.querySelector("canvas")).toBe(canvas)
    expect(canvas.dataset.online).toBe("0")
    await render({ ...node, online: false, apiBase: "https://two.example" })
    expect(host.querySelector("img")!.src).toBe("https://two.example/flags/jp.svg")
    expect(host.querySelector("canvas")).toBe(canvas)
  } finally {
    act(() => root.unmount())
  }
})

it.each(["load", "render"])("keeps region filters usable after a globe %s failure", async (failure) => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  vi.doMock("@/components/Globe", () => {
    if (failure === "load") throw new TypeError("Failed to fetch dynamically imported module")
    return {
      Globe() {
        throw new Error("Globe render failed")
      },
    }
  })
  const { Regions } = await import("./Regions")
  const host = document.createElement("div")
  const onCaughtError = vi.fn()
  const root = createRoot(host, { onCaughtError })
  const onPick = vi.fn()
  const nodes = [{ country: "jp", online: true } as Node]
  try {
    await act(async () => {
      root.render(<Regions nodes={nodes} selected={null} onPick={onPick} />)
    })
    expect(onCaughtError).toHaveBeenCalled()
    const error = onCaughtError.mock.calls[0][0]
    expect((error.cause ?? error).message).toContain(failure === "load" ? "Failed to fetch" : "Globe render failed")
    expect(host.querySelector("[aria-hidden].aspect-square")).toBeNull()
    act(() => host.querySelector("button")!.click())
    expect(onPick).toHaveBeenCalledWith("JP")
  } finally {
    act(() => root.unmount())
  }
})
