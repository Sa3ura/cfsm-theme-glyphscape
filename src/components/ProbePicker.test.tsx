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

  it("lets the panel pick lines, starting from the four shown, and back to Auto when none is left", () => {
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
    const chip = (host: HTMLElement, name: string) =>
      [...host.querySelectorAll<HTMLButtonElement>('[aria-label="显示线路"] button')].find((b) => b.textContent === name)!

    let view = draw("")
    open(view.host)
    expect(chip(view.host, "自动").getAttribute("aria-pressed")).toBe("true")
    act(() => chip(view.host, "节点 1").click())
    expect(updates.at(-1)).toEqual({ ping_probes: "ct,cu,cm,bd,node_1" })
    act(() => chip(view.host, "全部").click())
    expect(updates.at(-1)).toEqual({ ping_probes: "*" })
    view.done()

    view = draw("ct,cu,cm,bd,node_1")
    open(view.host)
    expect(view.host.textContent).toContain("5 条线路会让卡片变高")
    view.done()

    view = draw("ct,cu,cm,bd,node_1", "grid")
    open(view.host)
    expect(view.host.textContent).not.toContain("条线路会让卡片变高")
    view.done()

    view = draw("node_1")
    open(view.host)
    act(() => chip(view.host, "节点 1").click())
    expect(updates.at(-1)).toEqual({ ping_probes: "" })
    view.done()
  })
})
