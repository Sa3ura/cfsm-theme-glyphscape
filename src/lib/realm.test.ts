// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest"

import type { mount } from "@/vendor/ascii-ghost/scene.js"

afterEach(() => {
  document.body.replaceChildren()
  history.replaceState(null, "", "/")
  vi.doUnmock("@/vendor/ascii-ghost/scene.js")
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it("keeps trees clear of translated headings and isolates same-name hash routes", async () => {
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("min-width") }))
  const destroy = vi.fn()
  const start = vi.fn((_canvas: HTMLCanvasElement, _options: Parameters<typeof mount>[1]) => ({ destroy }))
  vi.doMock("@/vendor/ascii-ghost/scene.js", () => ({ mount: start }))
  const { startRealm, loadRealmEngine } = await import("./realm")
  await loadRealmEngine()
  const stop = startRealm(document.createElement("canvas"))
  try {
    const tree = start.mock.calls[0][1]!.rightTree!
    const band = document.createElement("div")
    band.className = "scene-band"
    document.body.append(band)
    band.getBoundingClientRect = () => new DOMRect(0, 0, 1280, 400)
    expect(tree()).toBe(false)
    band.innerHTML = '<section data-scene-overview aria-label="Overview"><div data-sky-dim></div></section>'
    band.querySelector("div")!.getBoundingClientRect = () => new DOMRect(0, 0, 700, 200)
    expect(tree()).toBe(true)

    band.innerHTML = '<section data-frame="node"><h1>Tokyo</h1></section>'
    let width = 1000
    const range = document.createRange()
    range.getBoundingClientRect = () => new DOMRect(0, 0, width, 35)
    vi.spyOn(document, "createRange").mockReturnValue(range)
    history.replaceState(null, "", "#/server/1")
    expect(tree()).toBe(false)
    width = 400
    history.replaceState(null, "", "#/server/1?tab=latency")
    expect(tree()).toBe(false)
    history.replaceState(null, "", "#/server/2")
    expect(tree()).toBe(true)
  } finally {
    stop()
  }
  expect(destroy).toHaveBeenCalledOnce()
})
