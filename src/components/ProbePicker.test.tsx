// @vitest-environment jsdom
import { act } from "react"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import type { Server } from "@/types/cfsm"

const EIGHT = { ping_ct: 40, ping_cu: 50, ping_cm: 60, ping_bd: 20, ping_node_1: 11, ping_node_2: 12, ping_node_3: 13, ping_node_4: 14 }

const raw = (id: string, probes: Record<string, unknown> = EIGHT) =>
  ({
    id, name: `Node ${id}`, server_group: "", tags: "", region: "jp", os: "Debian GNU/Linux 12", cpu_cores: 2,
    is_online: true, last_updated: Date.now(), timestamp: Date.now(), boot_time: String(Math.floor(Date.now() / 1000) - 86400),
    cpu: 20, ram_total: 2048, ram_used: 512, disk_total: 20480, disk_used: 4096,
    traffic_limit: "1TB", traffic_calc_type: "both", net_rx_monthly: 1e11, net_tx_monthly: 1e11, reset_day: 9,
    price: "", billing_cycle: "", currency: "", expire_date: "",
    ping_ct: false, ping_cu: false, ping_cm: false, ping_bd: false, loss_ct: false, loss_cu: false, loss_cm: false, loss_bd: false,
    ...probes,
  }) as unknown as Server

describe("probe choice", () => {
  let ping: typeof import("@/components/CardPing")
  let menu: typeof import("@/components/SettingsMenu")
  let adapter: typeof import("@/lib/cfsmAdapter")
  let config: typeof import("@/lib/config")
  let dom: typeof import("react-dom/client")

  beforeAll(async () => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
    ;[ping, menu, adapter, config, dom] = await Promise.all([
      import("@/components/CardPing"),
      import("@/components/SettingsMenu"),
      import("@/lib/cfsmAdapter"),
      import("@/lib/config"),
      import("react-dom/client"),
    ])
  })
  afterAll(() => vi.unstubAllGlobals())

  const node = (id = "a", probes?: Record<string, unknown>) => adapter.serverToNode(raw(id, probes))
  const keys = (wanted: string, probes?: Record<string, unknown>) => ping.buildNodeProbeLines(node("a", probes), wanted).map((l) => l.key)

  const render = (el: React.ReactElement) => {
    const host = document.createElement("div")
    document.body.append(host)
    const root = dom.createRoot(host)
    act(() => root.render(el))
    return { host, done: () => act(() => root.unmount()) }
  }

  it("draws the first four by default, all eight for *, and exactly the keys picked", () => {
    expect(keys("")).toEqual(["ct", "cu", "cm", "bd"])
    expect(keys("*")).toEqual(["ct", "cu", "cm", "bd", "node_1", "node_2", "node_3", "node_4"])
    expect(keys("cu,node_1,node_4")).toEqual(["cu", "node_1", "node_4"])
    expect(ping.maxProbeLines([node()], "*")).toBe(8)
  })

  it("draws the lines in the order picked, and the rest after them for *", () => {
    expect(keys("node_4,ct")).toEqual(["node_4", "ct"])
    expect(keys("bd,ct,*")).toEqual(["bd", "ct", "cu", "cm", "node_1", "node_2", "node_3", "node_4"])
    expect(keys("*,bd")).toEqual(["bd", "ct", "cu", "cm", "node_1", "node_2", "node_3", "node_4"])
    // A key the node lacks is skipped, not a reason to drop the rest.
    expect(keys("node_4,ct,*", { ping_ct: 40, ping_cu: 50 })).toEqual(["ct", "cu"])
  })

  it("draws nothing for a node that reports none of the probes picked, but keeps the old fallback for names", () => {
    expect(keys("node_3", { ping_ct: 40, ping_cu: 50 })).toEqual([])
    expect(keys("nope", { ping_ct: 40, ping_cu: 50 })).toEqual(["ct", "cu"])
  })

  it("offers every probe any node reports, once, in the backend's order", () => {
    const offered = ping.availableProbes([node("a", { ping_node_2: 12, ping_cu: 50 }), node("b", { ping_ct: 40, ping_cu: 50 })])
    expect(offered.map((p) => p.key)).toEqual(["ct", "cu", "node_2"])
  })

  it("names four lines in a table row and counts the rest", () => {
    const { host, done } = render(
      <ping.PingConfig.Provider value={{ show: true, probes: "*", layout: "rows", hours: 2, style: "blocks", emptyMode: "compact" }}>
        <ping.PingCell node={node()} />
      </ping.PingConfig.Provider>,
    )
    expect(host.textContent).toContain("+4")
    expect(host.querySelector("[data-tip]")?.getAttribute("data-tip")?.split("\n")).toHaveLength(8)
    done()
  })

  const updates: unknown[] = []
  const draw = (ping_probes: string, ping_layout: "rows" | "grid" = "rows") =>
      render(
        <menu.SettingsMenu
          config={{ ...config.DEFAULTS, ping_probes, ping_layout }}
          nodes={[node()]}
          authorized={false}
          onUpdate={(patch) => updates.push(patch)}
          onSaveServer={async () => ({ ok: true, message: "" })}
          onResetLocal={() => {}}
          lang={null}
          onLang={() => {}}
        />,
      )
  const open = (host: HTMLElement) => act(() => host.querySelector<HTMLButtonElement>("button[aria-expanded]")!.click())
  const mode = (host: HTMLElement, name: string) =>
    [...host.querySelectorAll<HTMLButtonElement>('[role="radiogroup"][aria-label="显示线路"] button')].find((b) => b.textContent === name)!
  const line = (host: HTMLElement, key: string) => host.querySelector<HTMLButtonElement>(`[data-probe="${key}"] [role="checkbox"]`)!

  it("lets the panel pick lines, starting from the four shown, and back to Auto when none is left", () => {

    let view = draw("")
    open(view.host)
    expect(mode(view.host, "自动").getAttribute("aria-checked")).toBe("true")
    expect(line(view.host, "bd").getAttribute("aria-checked")).toBe("true")
    expect(line(view.host, "node_1").getAttribute("aria-checked")).toBe("false")
    act(() => line(view.host, "node_1").click())
    expect(updates.at(-1)).toEqual({ ping_probes: "ct,cu,cm,bd,node_1" })
    act(() => mode(view.host, "全部").click())
    expect(updates.at(-1)).toEqual({ ping_probes: "*" })
    // Pick keeps what Auto draws, now as a list of its own.
    act(() => mode(view.host, "自选").click())
    expect(updates.at(-1)).toEqual({ ping_probes: "ct,cu,cm,bd" })
    view.done()

    view = draw("ct,cu,cm,bd,node_1")
    open(view.host)
    expect(view.host.textContent).toContain("5 条线路会让卡片变高")
    expect(mode(view.host, "自选").getAttribute("aria-checked")).toBe("true")
    expect(view.host.querySelector('[role="group"][aria-label="显示线路"]')!.className).not.toContain("grid-cols-2")
    view.done()

    view = draw("ct,cu,cm,bd,node_1", "grid")
    open(view.host)
    expect(view.host.textContent).not.toContain("条线路会让卡片变高")
    // The list is laid out as the cards are, so its columns are theirs.
    expect(view.host.querySelector('[role="group"][aria-label="显示线路"]')!.className).toContain("grid-cols-2")
    view.done()

    view = draw("node_1")
    open(view.host)
    act(() => line(view.host, "node_1").click())
    expect(updates.at(-1)).toEqual({ ping_probes: "" })
    view.done()
  })
})

describe("probe order in the panel", () => {
  let menu: typeof import("@/components/SettingsMenu")
  let adapter: typeof import("@/lib/cfsmAdapter")
  let config: typeof import("@/lib/config")
  let dom: typeof import("react-dom/client")

  beforeAll(async () => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
    ;[menu, adapter, config, dom] = await Promise.all([
      import("@/components/SettingsMenu"),
      import("@/lib/cfsmAdapter"),
      import("@/lib/config"),
      import("react-dom/client"),
    ])
  })
  afterAll(() => vi.unstubAllGlobals())

  const updates: unknown[] = []
  // `live` feeds each change back in, as the app does; otherwise the value stays put.
  const draw = (ping_probes: string, ping_layout: "rows" | "grid" = "rows", probes?: Record<string, unknown>, live = false) => {
    const host = document.createElement("div")
    document.body.append(host)
    const root = dom.createRoot(host)
    const nodes = [adapter.serverToNode(raw("a", probes))]
    const paint = (ping_probes: string) =>
      root.render(
        <menu.SettingsMenu
          config={{ ...config.DEFAULTS, ping_probes, ping_layout }}
          nodes={nodes}
          authorized={false}
          onUpdate={(patch) => {
            updates.push(patch)
            if (live && patch.ping_probes !== undefined) paint(patch.ping_probes)
          }}
          onSaveServer={async () => ({ ok: true, message: "" })}
          onResetLocal={() => {}}
          lang={null}
          onLang={() => {}}
        />,
      )
    act(() => paint(ping_probes))
    act(() => host.querySelector<HTMLButtonElement>("button[aria-expanded]")!.click())
    return { host, redraw: (value: string) => act(() => paint(value)), done: () => act(() => root.unmount()) }
  }
  const line = (host: HTMLElement, key: string) => host.querySelector<HTMLButtonElement>(`[data-probe="${key}"] [role="checkbox"]`)!
  const grip = (host: HTMLElement, key: string) => host.querySelector<HTMLButtonElement>(`[data-probe="${key}"] [data-grip]`)
  const row = (host: HTMLElement) => [...host.querySelectorAll<HTMLElement>("[data-probe]")].map((b) => b.textContent)
  const last = () => updates.at(-1)
  const key = (el: HTMLElement, k: string) => act(() => void el.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true })))

  it("numbers the drawn lines first, appends a new pick, and moves one with the arrow keys on its handle", () => {
    const { host, done } = draw("node_4,ct")
    expect(row(host)).toEqual(["1节点 4", "2电信", "联通", "移动", "BGP", "节点 1", "节点 2", "节点 3"])
    expect(grip(host, "node_4")?.getAttribute("aria-label")).toBe("调整 节点 4 的顺序，按方向键移动")
    expect(grip(host, "cu")).toBeNull() // a line not drawn has no place to move

    act(() => line(host, "cu").click())
    expect(last()).toEqual({ ping_probes: "node_4,ct,cu" })
    key(grip(host, "ct")!, "ArrowUp") // the panel is controlled: the value is still "node_4,ct"
    expect(last()).toEqual({ ping_probes: "ct,node_4" })
    const before = updates.length
    key(grip(host, "node_4")!, "ArrowUp") // already first
    key(grip(host, "ct")!, "ArrowDown") // already last
    expect(updates.length).toBe(before)
    done()
  })

  it("keeps All when its order changes, and goes back to * in the backend's order", () => {
    let view = draw("*")
    key(grip(view.host, "cu")!, "ArrowLeft")
    expect(last()).toEqual({ ping_probes: "cu,ct,cm,bd,node_1,node_2,node_3,node_4,*" })
    view.done()

    // In two columns, up and down move a row: two places.
    view = draw("*", "grid")
    key(grip(view.host, "node_1")!, "ArrowUp")
    expect(last()).toEqual({ ping_probes: "ct,cu,node_1,cm,bd,node_2,node_3,node_4,*" })
    view.done()

    view = draw("cu,ct,*")
    expect(row(view.host).slice(0, 3)).toEqual(["1联通", "2电信", "3移动"])
    expect(view.host.querySelector('[role="radiogroup"][aria-label="显示线路"] [aria-checked="true"]')?.textContent).toBe("全部")
    key(grip(view.host, "cu")!, "ArrowDown")
    expect(last()).toEqual({ ping_probes: "*" })
    view.done()

    view = draw("")
    key(grip(view.host, "cu")!, "ArrowUp")
    expect(last()).toEqual({ ping_probes: "cu,ct,cm,bd" })
    view.done()
  })

  it("leaves the value alone on a second click of the mode already chosen", () => {
    for (const [value, name] of [["cu,ct,*", "全部"], ["", "自动"], ["ct,cu", "自选"]] as const) {
      const view = draw(value)
      const before = updates.length
      const radio = [...view.host.querySelectorAll<HTMLButtonElement>('[role="radiogroup"][aria-label="显示线路"] button')].find((b) => b.textContent === name)!
      expect(radio.getAttribute("aria-checked")).toBe("true")
      act(() => radio.click())
      expect(updates.length).toBe(before)
      view.done()
    }
  })

  it("keeps a picked key no node reports just now, in its place, through other edits", () => {
    const three = { ping_ct: 40, ping_cu: 50, ping_cm: 60 }
    let view = draw("node_4,ct,cu", "rows", three)
    expect(row(view.host)).toEqual(["1电信", "2联通", "移动"])
    act(() => line(view.host, "cm").click())
    expect(last()).toEqual({ ping_probes: "node_4,ct,cu,cm" })
    key(grip(view.host, "cu")!, "ArrowUp")
    expect(last()).toEqual({ ping_probes: "node_4,cu,ct" })
    view.done()

    view = draw("cu,node_4,ct,*", "rows", three)
    key(grip(view.host, "ct")!, "ArrowUp")
    expect(last()).toEqual({ ping_probes: "ct,cu,node_4,cm,*" })
    view.done()

    // A key written twice goes back once.
    view = draw("node_4,ct,node_4", "rows", three)
    act(() => line(view.host, "cu").click())
    expect(last()).toEqual({ ping_probes: "node_4,ct,cu" })
    view.done()

    // Unticking every line shown still goes back to Auto.
    view = draw("node_4,ct", "rows", three)
    act(() => line(view.host, "ct").click())
    expect(last()).toEqual({ ping_probes: "" })
    view.done()
  })

  it("shows the three lines the cards fall back to for names that match nothing", () => {
    const view = draw("nope")
    expect(row(view.host).slice(0, 4)).toEqual(["1电信", "2联通", "3移动", "BGP"])
    act(() => line(view.host, "bd").click())
    expect(last()).toEqual({ ping_probes: "ct,cu,cm,bd" })
    view.done()
  })

  it("slides the lines that change place from where they were, and none with reduced motion", () => {
    // Each line sits one 30px row below the one before it in its list.
    const rect = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      // Counted within this list, so a panel a failed test left open does not shift it.
      const lines = [...(this.parentElement?.querySelectorAll(":scope > [data-probe]") ?? [])]
      const top = this.dataset.probe ? lines.indexOf(this) * 30 : 0
      return { left: 0, top, width: 200, height: 24, right: 200, bottom: top + 24, x: 0, y: top, toJSON() {} } as DOMRect
    })
    const slides: [string, string][] = []
    const proto = HTMLElement.prototype as unknown as { animate?: unknown }
    proto.animate = function (this: HTMLElement, frames: Keyframe[]) {
      slides.push([this.dataset.probe!, String(frames[0].transform)])
    }
    const pointer = (target: EventTarget, type: string, y: number) =>
      act(() => void target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: 8, clientY: y, button: 0 })))

    try {
      let view = draw("node_4,ct,cu")
      expect(slides).toEqual([]) // opening the panel slides nothing
      pointer(grip(view.host, "node_4")!, "pointerdown", 12)
      pointer(window, "pointermove", 72)
      expect(slides).toEqual([
        ["ct", "translate(0px, 30px)"],
        ["cu", "translate(0px, 30px)"],
        ["node_4", "translate(0px, -60px)"],
      ])
      pointer(window, "pointerup", 72)
      slides.length = 0
      // A change from outside the panel (another tab, the hub) jumps rather than slides.
      view.redraw("cu,node_4,ct")
      expect(row(view.host).slice(0, 3)).toEqual(["1联通", "2节点 4", "3电信"])
      expect(slides).toEqual([])
      view.done()

      // Let go where the value then has it, nothing moves on the release; a later
      // change from outside still jumps rather than slides.
      view = draw("node_4,ct,cu", "rows", undefined, true)
      pointer(grip(view.host, "node_4")!, "pointerdown", 12)
      pointer(window, "pointermove", 72)
      pointer(window, "pointerup", 72)
      expect(last()).toEqual({ ping_probes: "ct,cu,node_4" })
      slides.length = 0
      view.redraw("cu,ct,node_4")
      expect(slides).toEqual([])
      view.done()

      vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }))
      view = draw("node_4,ct,cu")
      pointer(grip(view.host, "node_4")!, "pointerdown", 12)
      pointer(window, "pointermove", 72)
      expect(slides).toEqual([])
      pointer(window, "pointerup", 72)
      view.done()
    } finally {
      vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
      delete proto.animate
      rect.mockRestore()
    }
  })

  it("drags a line by its handle to a new place, and a press that does not move changes nothing", () => {
    const slots = ["node_4", "ct", "cu"]
    const rect = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      const i = slots.indexOf(this.dataset.probe ?? "")
      return { left: 0, top: i * 30, width: 200, height: 24, right: 200, bottom: i * 30 + 24, x: 0, y: i * 30, toJSON() {} } as DOMRect
    })
    const pointer = (target: EventTarget, type: string, y: number) =>
      act(() => void target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: 8, clientY: y, button: 0 })))

    try {
      const { host, done } = draw("node_4,ct,cu")
      pointer(grip(host, "node_4")!, "pointerdown", 12)
      pointer(window, "pointermove", 72)
      expect(row(host).slice(0, 3)).toEqual(["1电信", "2联通", "3节点 4"])
      expect(host.querySelector('[data-probe="node_4"]')!.className).toContain("ring-1")
      pointer(window, "pointerup", 72)
      expect(last()).toEqual({ ping_probes: "ct,cu,node_4" })
      expect(host.querySelector('[data-probe="node_4"]')!.className).not.toContain("ring-1")

      const before = updates.length
      pointer(grip(host, "ct")!, "pointerdown", 42)
      pointer(window, "pointerup", 42)
      expect(updates.length).toBe(before)
      done()
    } finally {
      rect.mockRestore()
    }
  })
})
