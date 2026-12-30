// @vitest-environment jsdom
import { act } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { createRoot } from "react-dom/client"
import { expect, it, vi } from "vitest"

import { HeroWake } from "@/components/HeroWake"
import { CardPing, PingConfig, TrafficFrame, trafficPaths } from "@/components/CardPing"
import { sample, speedHistory, throughput, type Node } from "@/lib/api"
import { rate } from "@/lib/format"
import { t } from "@/lib/i18n"

it("advances a reused card on equal readings and catches up on re-entry", () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  let visible = (_show: boolean) => {}
  const targets: Element[] = []
  const created = vi.fn()
  const unobserve = vi.fn()
  const disconnect = vi.fn()
  vi.stubGlobal("IntersectionObserver", class {
    constructor(cb: (entries: { target: Element; isIntersecting: boolean }[]) => void) {
      created()
      visible = (isIntersecting) => cb(targets.map((target, i) => ({ target, isIntersecting: i === 0 && isIntersecting })))
    }
    observe(target: Element) { targets.push(target) }
    unobserve = unobserve
    disconnect = disconnect
  })
  const host = document.createElement("div")
  const root = createRoot(host)
  const node = { id: "same", online: true, cfsmServer: {}, routes: [], metrics: { net_rx: 100 } } as unknown as Node
  const far = { ...node, id: "far" }
  const card = <PingConfig value={{ show: true, probes: "", layout: "rows", style: "blocks", emptyMode: "info" }}>
    <CardPing node={node} />
    <CardPing node={far} />
  </PingConfig>
  const frame = (at: number) => {
    sample([node, far], at)
    act(() => root.render(<TrafficFrame value={speedHistory.at(-1)}>{card}</TrafficFrame>))
  }
  const label = () => host.querySelector('[role="img"]')?.getAttribute("aria-label")
  try {
    frame(0)
    const get = vi.spyOn(speedHistory[0].speeds, "get")
    frame(1000)
    expect(created).toHaveBeenCalledTimes(1)
    expect(targets).toHaveLength(2)
    expect(get).not.toHaveBeenCalled()
    expect(label()).toBeUndefined()
    act(() => visible(true))
    expect(label()).toContain(t("近 {n} 秒", { n: 1 }))
    frame(2000)
    expect(label()).toContain(t("近 {n} 秒", { n: 2 }))
    expect(get).not.toHaveBeenCalledWith("far")
    act(() => visible(false))
    get.mockClear()
    frame(3000)
    expect(get).not.toHaveBeenCalled()
    get.mockRestore()
    expect(label()).toBeUndefined()
    act(() => visible(true))
    expect(label()).toContain(t("近 {n} 秒", { n: 3 }))
    frame(603_000)
    expect(label()).toContain(t("近 {n} 分钟", { n: 10 }))
    frame(604_000)
    expect(label()).toContain(t("近 {n} 秒", { n: 1 }))
  } finally {
    act(() => root.unmount())
    speedHistory.length = 0
    vi.unstubAllGlobals()
  }
  expect(unobserve).toHaveBeenCalledTimes(2)
  expect(disconnect).toHaveBeenCalledTimes(1)
})

it("breaks at missing readings and reports the peak before smoothing", () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  const host = document.createElement("div")
  const root = createRoot(host)
  const peak = 8_000_000
  const add = (at: number, rx: number, id = "a") => speedHistory.push({ at, speeds: new Map([[id, { rx, tx: 0 }]]) })
  try {
    add(0, 0)
    add(1_000, peak)
    add(2_000, 0)
    add(3_000, 0)
    add(4_000, peak * 2, "b")
    add(5_000, 0)
    add(6_000, 0)
    const series = throughput(["a"])
    expect(series[0]).toEqual({ at: 0, rx: 0, tx: 0 })
    expect(series[4]).toEqual({ at: 4_000, rx: null, tx: null })
    act(() => root.render(<HeroWake series={series} />))
    expect(host.querySelector('path[stroke="var(--rx)"]')?.getAttribute("d")?.match(/M/g)).toHaveLength(2)
    expect(host.textContent).toContain(t("最高 ↓ {rx} ↑ {tx}", { rx: rate(peak), tx: rate(0) }))

    act(() => root.render(<HeroWake series={throughput(["b"])} />))
    expect(host.querySelector("path")).toBeNull()
    expect(host.textContent).toBe(t("暂无实时网速数据"))
  } finally {
    act(() => root.unmount())
    speedHistory.length = 0
    vi.unstubAllGlobals()
  }
})

it("checks real card timestamps before thinning and preserves each run's endpoints", () => {
  const samples = [0, 1000, 9000, 39000, 39500, 41000].map((at) => ({ at, rx: 10, tx: 20 }))
  const draw = () => trafficPaths(samples, (p) => p.rx, 20)
  expect(draw().lines).toHaveLength(1)
  samples[3].at++
  expect(draw().lines).toHaveLength(2)
  expect(draw().lines[0]).toContain("L21.95,")
  expect(draw().lines[1]).toMatch(/^M95\.12,/)
  expect(trafficPaths(samples, (p) => p.at === 1000 ? null : p.rx, 20).lines).toHaveLength(3)
})

it("keeps a bounded waterline DOM for a fragmented ten-minute feed", () => {
  const host = document.createElement("div")
  const series = Array.from({ length: 601 }, (_, i) => ({ at: i * 1000, rx: i % 3 === 2 ? null : 100, tx: null }))
  host.innerHTML = renderToStaticMarkup(<HeroWake series={series} />)
  expect(host.querySelectorAll("div").length).toBeLessThan(6)
  const strokes = host.querySelectorAll('svg[fill="none"] path')
  expect(strokes).toHaveLength(2)
  for (const stroke of strokes) expect(stroke.getAttribute("d")?.match(/M/g)).toHaveLength(200)
  expect(host.querySelector('path[stroke="var(--rx)"]')?.getAttribute("d")?.match(/M/g)).toHaveLength(200)
})

it("keeps isolated peaks without flattening the curve or bridging missing uploads", () => {
  const host = document.createElement("div")
  host.innerHTML = renderToStaticMarkup(<HeroWake series={[
    { at: 0, rx: 1, tx: 1 },
    { at: 1000, rx: 1, tx: 1 },
    { at: 2000, rx: 1, tx: null },
    { at: 3000, rx: 1, tx: 10_000_000 },
    { at: 4000, rx: 1, tx: null },
  ]} />)
  expect(host.textContent).toContain(t("最高 ↓ {rx} ↑ {tx}", { rx: rate(1), tx: rate(10_000_000) }))
  expect(host.querySelector('path[stroke="var(--tx)"]')?.getAttribute("d")).toMatch(/25,4$/)
  expect(host.querySelector('path[stroke="var(--rx)"]')?.getAttribute("d")).toMatch(/100,96$/)
  expect(host.querySelector(".bg-tx")).toBeNull()
  expect(host.querySelector(".bg-rx")).not.toBeNull()
})

it("reports peaks for sparse samples without drawing across a long gap", () => {
  const html = renderToStaticMarkup(<HeroWake series={[{ at: 0, rx: 10, tx: 1 }, { at: 60_000, rx: 2, tx: 9 }]} />)
  expect(html).toContain(t("最高 ↓ {rx} ↑ {tx}", { rx: rate(10), tx: rate(9) }))
  expect(html).not.toContain("<path")
})

it("shows an unreported direction as missing while the opposite line is live", () => {
  const html = renderToStaticMarkup(<HeroWake series={[{ at: 0, rx: null, tx: 0 }, { at: 1000, rx: null, tx: 0 }]} />)
  expect(html).toContain(t("最高 ↓ {rx} ↑ {tx}", { rx: "—", tx: rate(0) }))
})

it("starts at the first valid reading but keeps a full window through later outages", () => {
  const host = document.createElement("div")
  const draw = (id: string) => {
    host.innerHTML = renderToStaticMarkup(<HeroWake series={throughput([id])} />)
    return host.querySelector('path[stroke="var(--rx)"]')?.getAttribute("d")
  }
  const node = (id: string, net_rx: number) => ({ id, online: true, metrics: { net_rx } }) as Node
  try {
    sample([node("a", 500)], 0)
    sample([], 1_000)
    sample([node("b", 0)], 599_000)
    sample([node("b", 200)], 600_000)
    expect(draw("b")).toMatch(/^M0,/)
    expect(host.textContent).toContain(t("{n} 秒前", { n: 1 }))
    sample([node("a", 10), node("b", 200)], 601_000)
    sample([node("a", 20), node("b", 300)], 602_000)
    expect(draw("a")).toMatch(/^M99\./)
    expect(host.textContent).toContain(t("十分钟前"))
    expect(draw("b")).toMatch(/^M0,/)
    expect(host.textContent).toContain(t("{n} 秒前", { n: 3 }))
  } finally {
    speedHistory.length = 0
  }
})

it("keeps downloads equally sampled and card peaks raw when uploads repeatedly drop out", () => {
  const host = document.createElement("div")
  const node = { id: "a", online: true, cfsmServer: {}, routes: [] } as unknown as Node
  const draw = (gaps: boolean) => {
    speedHistory.length = 0
    for (let i = 0; i <= 600; i++) {
      const rx = i === 301 ? 10_000_000 : 100
      const tx = gaps && i % 2 ? null : 10
      speedHistory.push({ at: i * 1000, speeds: new Map([["a", { rx, tx }]]) })
    }
    host.innerHTML = renderToStaticMarkup(<>
      <HeroWake series={throughput(["a"])} />
      <PingConfig.Provider value={{ show: true, probes: "", layout: "rows", style: "blocks", emptyMode: "info" }}>
        <CardPing node={node} />
      </PingConfig.Provider>
    </>)
    expect(host.querySelector('[role="img"]')?.getAttribute("aria-label")).toContain(rate(10_000_000))
    return Array.from(host.querySelectorAll('path[stroke="var(--rx)"]'), (p) => p.getAttribute("d")!)
  }
  try {
    const full = draw(false)
    expect(full).toHaveLength(2)
    expect(full[0].split(" C")).toHaveLength(62)
    expect(draw(true)).toEqual(full)
    const uploads = host.querySelectorAll('[role="img"] path[stroke="var(--tx)"]')
    expect(uploads).toHaveLength(1)
    expect(uploads[0].getAttribute("d")?.match(/M/g)).toHaveLength(301)
  } finally {
    speedHistory.length = 0
  }
})

it("describes the region row only while it overflows on a phone", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }))
  let measure = () => {}
  let width = 0
  vi.stubGlobal("ResizeObserver", class {
    constructor(callback: () => void) { measure = callback }
    observe() {}
    disconnect() {}
  })
  const host = document.createElement("div")
  const root = createRoot(host)
  try {
    const { Regions } = await import("@/components/Regions")
    const nodes = [{ country: "US", online: true }, { country: "JP", online: true }] as Node[]
    act(() => root.render(<Regions nodes={nodes} selected={null} onPick={() => {}} globe={false} />))
    const row = host.querySelector('[role="group"]')!
    Object.defineProperties(row, {
      clientWidth: { get: () => 180 },
      scrollWidth: { get: () => width },
    })
    expect(row.hasAttribute("aria-describedby")).toBe(false)
    width = 200
    act(measure)
    expect(row.hasAttribute("aria-describedby")).toBe(true)
    expect(host.textContent).toContain(t("滑动查看更多地区"))
    width = 175
    act(measure)
    expect(row.hasAttribute("aria-describedby")).toBe(false)
    expect(host.textContent).not.toContain(t("滑动查看更多地区"))
  } finally {
    act(() => root.unmount())
    vi.unstubAllGlobals()
  }
})
