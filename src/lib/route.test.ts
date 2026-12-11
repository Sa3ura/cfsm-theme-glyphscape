import { describe, expect, it } from "vitest"
import type { MouseEvent } from "react"
import { buildHashUrl, wantsNewTab } from "./route"

const click = (init: Partial<MouseEvent>) => ({ button: 0, ctrlKey: false, metaKey: false, shiftKey: false, ...init }) as MouseEvent

describe("node routes", () => {
  it("builds the detail hash, encoding multi-site ids", () => {
    expect(buildHashUrl(null)).toBe("#/")
    expect(buildHashUrl("s1")).toBe("#/server/s1")
    expect(buildHashUrl("https://a.example::s1", "latency")).toBe("#/server/https%3A%2F%2Fa.example%3A%3As1?tab=latency")
  })

  it("opens a new tab for a modified primary click or a middle click only", () => {
    expect(wantsNewTab(click({}))).toBe(false)
    expect(wantsNewTab(click({ ctrlKey: true }))).toBe(true)
    expect(wantsNewTab(click({ metaKey: true }))).toBe(true)
    expect(wantsNewTab(click({ shiftKey: true }))).toBe(true)
    expect(wantsNewTab(click({ button: 1 }))).toBe(true)
    // macOS Ctrl-click: the context menu, not a new tab.
    expect(wantsNewTab(click({ button: 2, ctrlKey: true }))).toBe(false)
  })
})
