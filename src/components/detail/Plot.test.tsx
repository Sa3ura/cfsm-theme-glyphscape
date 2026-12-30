// @vitest-environment jsdom
import { act } from "react"
import { createRoot } from "react-dom/client"
import { afterEach, expect, test, vi } from "vitest"

import { mirrored, snugRateAxis, withGaps } from "@/lib/format"
import { Plot } from "./Plot"
import { timeAxis } from "./chart"

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

test("plots mirrored network means and peak bands across report gaps on a narrow chart", () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  vi.stubGlobal("ResizeObserver", class {
    observe() {}
    disconnect() {}
  })
  vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(300)
  vi.spyOn(Element.prototype, "clientHeight", "get").mockReturnValue(160)

  const start = new Date(2026, 0, 1, 12).getTime()
  const minute = 60_000
  const rows = withGaps([0, 1, 2, 13, 14].map((offset) => ({
    ts: start + offset * minute,
    up: 350,
    down: 350,
    upPeak: [350, 700],
    downPeak: [350, 700],
  })))
  const axis = mirrored(snugRateAxis(350, 700))
  const host = document.createElement("div")
  const root = createRoot(host)
  try {
    act(() => root.render(
      <Plot
        rows={rows}
        time={timeAxis(start, start + 15 * minute, 0.25, 232)}
        value={{ ...axis, middle: 0, format: (v) => String(axis.rate(v)), width: 52 }}
        series={[
          { kind: "band", key: "upPeak", place: axis.up, fill: "pink", fillOpacity: 0.2 },
          { kind: "band", key: "downPeak", place: axis.down, fill: "blue", fillOpacity: 0.2 },
          { kind: "line", key: "up", place: axis.up, stroke: "pink" },
          { kind: "line", key: "down", place: axis.down, stroke: "blue" },
        ]}
        focusable
      />,
    ))

    const path = (selector: string) => host.querySelector(`path[${selector}]`)!.getAttribute("d")!
    const up = path('stroke="pink"')
    const down = path('stroke="blue"')
    for (const drawn of [up, down, path('fill="pink"'), path('fill="blue"')]) {
      expect(drawn.match(/M/g)).toHaveLength(2)
    }
    const zero = Number(host.querySelector('line[class="stroke-foreground/25"]')!.getAttribute("y1"))
    const y = (drawing: string) => Number(drawing.match(/^M[\d.]+,([\d.]+)/)![1])
    expect(y(up)).toBeLessThan(zero)
    expect(y(down)).toBeGreaterThan(zero)
    expect(y(up) + y(down)).toBeCloseTo(2 * zero)
    expect(y(path('fill="pink"'))).toBeLessThan(y(up))
    expect(y(path('fill="blue"'))).toBeGreaterThan(y(down))
    const rateLabels = [...host.querySelectorAll('text[text-anchor="end"]')].map((e) => Number(e.textContent))
    expect(rateLabels).toContain(0)
    expect(rateLabels.every((label) => label >= 0)).toBe(true)
    const svg = host.querySelector("svg")!
    // The previous measured width must fit until ResizeObserver runs again.
    expect(svg.classList.contains("max-w-full")).toBe(true)
    act(() => svg.dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true })))
    expect(Number(svg.querySelector('circle[fill="pink"]')!.getAttribute("cy"))).toBeLessThan(zero)
    expect(Number(svg.querySelector('circle[fill="blue"]')!.getAttribute("cy"))).toBeGreaterThan(zero)
    expect([...host.querySelectorAll('text[text-anchor="middle"]')].map((e) => e.textContent)).toEqual([
      "12:00", "12:05", "12:10", "12:15",
    ])
  } finally {
    act(() => root.unmount())
  }
})
