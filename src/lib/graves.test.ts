import { describe, expect, it } from "vitest"

import { graveSize, steady } from "./graves"

describe("realm scenery", () => {
  it("fits even the tallest cross below the text, or omits the graveyard", () => {
    // The maximum rise, height and lean at any seed in scene.js paintGround.
    for (let side = 200; side <= 1400; side += 7) {
      for (let room = -40; room < 400; room += 3) {
        const size = graveSize(room, side)
        if (!size) continue
        const unit = side * 0.075 * size
        const cross = unit * 1.6 * 1.15 - unit * 0.15
        const half = unit * 1.6 * 0.75 * 0.28 / 2
        const tallest = side * 0.026 + cross + half * Math.sin(0.125)
        if (size < 0.15 || size > 0.65 || tallest > room) {
          throw new Error(`Unexpected size ${size} with ${room}px below the text at ${side}px`)
        }
      }
    }
    expect(graveSize(1000, 598)).toBe(0.65)
    expect(graveSize(0, 598)).toBe(0)
    expect(graveSize(60, 598)).toBe(graveSize(60.4, 598))
  })

  it("holds the smallest size for each page until the viewport changes width", () => {
    const keep = steady()
    expect([0.5, 0.45, 0.5].map((size) => keep(390, "list", size))).toEqual([0.5, 0.45, 0.45])
    expect(keep(390, "#/server/1", 0.6)).toBe(0.6)
    expect(keep(390, "list", 0.5)).toBe(0.45)
    expect(keep(430, "list", 0.5)).toBe(0.5)
    expect(keep(390, "list", 0.5)).toBe(0.5)
  })
})
