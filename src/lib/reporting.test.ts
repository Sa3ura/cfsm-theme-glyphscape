import { describe, expect, it } from 'vitest'

import { reporting, withGaps } from './format'

const s = (n: number) => n * 1000
/** What the detail page passes: the hub's five minutes to offline. */
const least = 5 * 60_000
/** Times (ms) of rows `gaps` seconds apart, from `start` seconds. */
const rowsAt = (gaps: number[], start = 0) => gaps.reduce((all, g) => [...all, all[all.length - 1] + s(g)], [s(start)])
const every = (from: number, to: number, step: number) =>
  Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => s(from + i * step))

describe('reporting', () => {
  it('reads an agent reporting every 60 to 120 seconds as up all along', () => {
    // An hour of a real node's history: median 67 s, a quarter of the gaps 120 s.
    const gaps = [120, 120, 103, 102, 67, 120, 61, 60, 77, 61, 62, 60, 102, 79, 60, 120, 62, 64, 120, 60, 120, 120,
      120, 120, 88, 63, 120, 61, 89, 83, 67, 61, 60, 62, 60, 62, 62, 62, 62, 74, 61, 68, 61]
    const times = rowsAt(gaps)
    const last = times[times.length - 1]
    const out = reporting(times, [last - s(3600), last], 44)!
    expect(out.up).toBe(1)
    expect(out.slices.every((x) => x.up >= 0.999)).toBe(true)
  })

  it('counts a long silence as down, but for half a report at each end', () => {
    const times = [...every(0, 1200, 60), ...every(1800, 3000, 60)]
    const out = reporting(times, [0, s(3000)], 50)!
    expect(out.up).toBeCloseTo(1 - 540 / 3000, 6)
    const ups = out.slices.map((x) => x.up)
    // Slices of 60 s: the silence runs from 1230 s to 1770 s.
    expect(ups.slice(21, 29).every((u) => u === 0)).toBe(true)
    expect(ups[20]).toBeCloseTo(0.5, 6)
    expect(ups[29]).toBeCloseTo(0.5, 6)
    expect(ups.slice(0, 20).every((u) => u === 1)).toBe(true)
  })

  it('counts the hole the hub cache left as reporting', () => {
    const times = [...every(0, 1200, 60), ...every(1380, 3000, 60)]
    expect(reporting(times, [0, s(3000)], 50)!.up).toBeLessThan(1)
    expect(reporting(times, [0, s(3000)], 50, { joined: s(1380) })!.up).toBe(1)
  })

  it('reads the window before the first row down, past four usual gaps', () => {
    const out = reporting(every(600, 3000, 60), [0, s(3000)], 50, { least })!
    const ups = out.slices.map((x) => x.up)
    expect(ups.slice(0, 6).every((u) => u === 0)).toBe(true)
    expect(ups.slice(6).every((u) => u === 1)).toBe(true)
    expect(out.up).toBe(1)
  })

  it('reads a first row 160 s into the window, at a 61 s median, as up', () => {
    const times = every(160, 3600, 61)
    const out = reporting(times, [0, s(3600)], 44, { least })!
    expect(out.slices[0].up).toBe(1)
  })

  it('allows only two usual gaps before the first row past an hour', () => {
    // A day in 120 slices of 12 minutes; the node came back six hours in.
    const out = reporting(every(6 * 3600, 86_400, 720), [0, s(86_400)], 120, { least, floor: s(720) })!
    const ups = out.slices.map((x) => x.up)
    // Two slices (24 minutes) before its first row read up, not four.
    expect(ups.slice(0, 28).every((u) => u === 0)).toBe(true)
    expect(ups.slice(28).every((u) => u === 1)).toBe(true)
  })

  it('reads the window after the last row of a node gone offline down', () => {
    const out = reporting(every(0, 1800, 60), [0, s(3600)], 60)!
    const ups = out.slices.map((x) => x.up)
    expect(ups.slice(0, 30).every((u) => u === 1)).toBe(true)
    expect(ups[30]).toBeCloseTo(0.5, 6)
    expect(ups.slice(31).every((u) => u === 0)).toBe(true)
    // The percentage counts the half hour silent as the strip does.
    expect(out.up).toBeCloseTo(1830 / 3600, 6)
  })

  it('reads a node added within the window from its first row, and no row before the window', () => {
    // A row a minute before the window, as the live range keeps one.
    const out = reporting(every(-60, 3600, 60), [0, s(3600)], 60)!
    expect(out.up).toBe(1)
    expect(reporting(every(1800, 3600, 60), [0, s(3600)], 60)!.up).toBe(1)
  })

  it('takes the usual gap to be at least the history spacing', () => {
    // Two live points a minute apart and the one still filling a second later.
    const times = [s(0), s(60), s(61)]
    expect(reporting(times, [0, s(61)], 3, { floor: s(60) })!.up).toBe(1)
    expect(withGaps(times.map((ts) => ({ ts })), { floor: s(60) })).toHaveLength(3)
    // Without it, the one-second gap was the usual one and the minute an outage.
    expect(reporting(times, [0, s(61)], 3)!.up).toBeLessThan(0.1)
  })

  it('never counts a silence shorter than the hub offline threshold as down', () => {
    // A real node: a median of a minute, and one report 139 s after the last.
    const times = rowsAt([60, 60, 60, 120, 60, 139, 61, 60, 60])
    const last = times[times.length - 1]
    expect(reporting(times, [0, last], 10)!.up).toBeLessThan(1)
    expect(reporting(times, [0, last], 10, { least })!.up).toBe(1)
    expect(withGaps(times.map((ts) => ({ ts })), { least })).toHaveLength(times.length)
    // Ten minutes silent is still down.
    const out = reporting([...every(0, 1200, 60), ...every(1800, 3000, 60)], [0, s(3000)], 50, { least })!
    expect(out.up).toBeCloseTo(1 - 540 / 3000, 6)
  })

  it('knows nothing from fewer than three rows', () => {
    expect(reporting([0, s(60)], [0, s(60)], 2)).toBeNull()
  })
})
