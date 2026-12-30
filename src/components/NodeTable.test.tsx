// @vitest-environment jsdom
import { act, type ComponentProps } from "react"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import type { Server } from "@/types/cfsm"

const raw = (id: string, over: Partial<Record<keyof Server, unknown>> = {}) =>
  ({
    id, name: `Node ${id}`, server_group: "", tags: "", region: "jp", os: "Debian GNU/Linux 12", cpu_cores: 2,
    is_online: true, last_updated: Date.now(), timestamp: Date.now(), boot_time: String(Math.floor(Date.now() / 1000) - 86400),
    cpu: 20, ram_total: 2048, ram_used: 512, disk_total: 20480, disk_used: 4096,
    traffic_limit: "1TB", traffic_calc_type: "both", net_rx_monthly: 1e11, net_tx_monthly: 1e11, reset_day: 9,
    price: "", billing_cycle: "", currency: "", expire_date: "",
    ping_ct: false, ping_cu: false, ping_cm: false, ping_bd: false, loss_ct: false, loss_cu: false, loss_cm: false, loss_bd: false,
    ...over,
  }) as unknown as Server

const hidden = { sysConfig: { show_tf: false } }

describe("NodeTable", () => {
  let mod: typeof import("@/components/NodeTable")
  let adapter: typeof import("@/lib/cfsmAdapter")
  let dom: typeof import("react-dom/client")

  beforeAll(async () => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
    vi.useFakeTimers({ toFake: ["Date"] })
    vi.setSystemTime(new Date("2026-12-11T12:00:00Z"))
    ;[mod, adapter, dom] = await Promise.all([
      import("@/components/NodeTable"),
      import("@/lib/cfsmAdapter"),
      import("react-dom/client"),
    ])
  })
  afterAll(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  const draw = (servers: Server[], props: Partial<ComponentProps<typeof mod.NodeTable>> = {}, authorization = false) => {
    const host = document.createElement("div")
    document.body.append(host)
    const root = dom.createRoot(host)
    act(() =>
      root.render(
        <mod.NodeTable
          nodes={servers.map((s) => adapter.serverToNode(s, { authorization }))}
          price={false}
          ping={false}
          rates={{ cny: { CNY: 1, USD: 7 }, date: "", live: false }}
          primary="CNY"
          onOpen={() => {}}
          {...props}
        />,
      ),
    )
    const rows = [...host.querySelectorAll("[data-node]")]
    const done = () => {
      act(() => root.unmount())
      host.remove()
    }
    return { host, rows, done }
  }

  it("excludes cached offline probes before ranking, preserving zero and timeout", async () => {
    const { usePingRanks } = await import("@/components/CardPing")
    const nodes = [
      raw("offline", { last_updated: Date.now() - 600_000, ping_ct: 2, loss_ct: 0 }),
      raw("online", { ping_ct: 30, loss_ct: 0 }),
      raw("zero", { ping_ct: 0, loss_ct: 0 }),
      raw("timeout", { ping_ct: null, loss_ct: 100 }),
    ].map((s) => adapter.serverToNode(s))
    function Ranks() {
      const ranks = usePingRanks(nodes, true, { show: true, probes: "ct", layout: "rows", style: "blocks", emptyMode: "compact" })
      return Array.from(ranks, ([id, rank]) => `${id}=${rank}`).join(",")
    }
    const host = document.createElement("div")
    const root = dom.createRoot(host)
    try {
      act(() => root.render(<Ranks />))
      expect(host.textContent).toBe("online=30,zero=0,timeout=Infinity")
    } finally {
      act(() => root.unmount())
    }
  })

  it("keeps free plans visible and scopes sort choices to filtered sites", async () => {
    const { NodeList } = await import("@/components/NodeList")
    const { NO_FILTERS } = await import("@/lib/filter")
    const free = adapter.serverToNode(raw("free", { price: "-1", sysConfig: { show_expire: false, show_tf: false } }))
    const paid = adapter.serverToNode(raw("paid", { price: "12", billing_cycle: "monthly" }))
    const host = document.createElement("div")
    const root = dom.createRoot(host)
    const render = (nodes: typeof free[]) => act(() => root.render(
      <NodeList nodes={nodes} shown={[free]} groups={[]} ungrouped={nodes.length} group={null}
        counts={{ offline: 0, traffic: 0, private: 0, expiring: 0 }} filters={{ ...NO_FILTERS, query: "free", sort: "price" }}
        effectiveSort="price" onFilters={vi.fn()} onOpen={vi.fn()} toolbar price ping view="table" onView={vi.fn()}
        rates={{ cny: { CNY: 1, USD: 7 }, date: "", live: false }} primary="CNY" />,
    ))
    try {
      render([free])
      expect(host.querySelector('[data-cell="billing"]')?.textContent).toContain("免费")
      render([free, paid])
      const button = host.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]')!
      expect(button.textContent).toContain("默认排序")
      act(() => button.click())
      const choices = host.querySelector('[role="menu"]')!.textContent
      expect(choices).toContain("网速")
      expect(choices).not.toMatch(/价格|流量|到期/)
    } finally {
      act(() => root.unmount())
    }
  })

  it.each(["cards", "table"] as const)("refreshes billing at local and UTC midnight on reused %s", async (view) => {
    const { NodeList } = await import("@/components/NodeList")
    const { NO_FILTERS } = await import("@/lib/filter")
    const saved = Date.now()
    const host = document.createElement("div")
    const root = dom.createRoot(host)
    const onOpen = vi.fn()
    const rates = { cny: { CNY: 1, USD: 7 }, date: "", live: false }
    const midnight = new Date(2027, 0, 9).getTime()
    vi.setSystemTime(midnight - 1000)
    const node = adapter.serverToNode(raw("same", { price: "7", currency: "USD", billing_cycle: "monthly", expire_date: "2027-01-09" }))
    const drawAt = (ms: number) => {
      vi.setSystemTime(ms)
      act(() => root.render(
        <NodeList nodes={[node]} shown={[node]} groups={[]} ungrouped={1} group={null}
          counts={{ offline: 0, traffic: 0, private: 0, expiring: 0 }} filters={NO_FILTERS}
          effectiveSort="default" onFilters={vi.fn()} onOpen={onOpen} toolbar={false} price ping={false}
          view={view} onView={vi.fn()} rates={rates} primary="CNY" />,
      ))
      return host.querySelector("[data-node]")!
    }
    try {
      const row = drawAt(midnight - 1000)
      expect(row.textContent).toContain("剩余")
      expect(drawAt(midnight + 1000)).toBe(row)
      expect(row.textContent).toContain("今天到期")
      expect(row.textContent).not.toContain("剩余")
      const utc = Date.UTC(2027, 0, 9)
      expect(drawAt(utc - 1000).querySelector('[data-tip$="(UTC)"]')?.getAttribute("data-tip")).toContain("2027-01-09")
      expect(drawAt(utc + 1000).querySelector('[data-tip$="(UTC)"]')?.getAttribute("data-tip")).toContain("2027-02-09")
    } finally {
      act(() => root.unmount())
      vi.setSystemTime(saved)
    }
  })

  it("shows traffic and the reset day where the admin allows it", () => {
    const { host, rows, done } = draw([raw("a")])
    expect(host.textContent).toContain("本期流量")
    expect(rows[0].querySelector('[data-cell="traffic"]')?.textContent).toContain("29 天后重置")
    expect(rows[0].querySelector('[data-cell="traffic"] [data-tip$="(UTC)"]')?.getAttribute("data-tip")).toBe("2027-01-09 (UTC)")
    expect(host.querySelector("[title]")).toBeNull()
    done()
  })

  it("drops the column when no site shows traffic", () => {
    const { host, rows, done } = draw([raw("a", hidden), raw("b", hidden)])
    expect(host.textContent).not.toContain("本期流量")
    expect(host.textContent).not.toContain("重置")
    expect(rows.every((row) => !row.querySelector('[data-cell="traffic"]'))).toBe(true)
    done()
  })

  it("leaves a blank in the column for a site that hides traffic beside one that shows it", () => {
    const { rows, done } = draw([raw("a"), raw("b", hidden)])
    expect(rows[0].querySelector('[data-cell="traffic"]')?.textContent).toContain("29 天后重置")
    expect(rows[1].querySelector('[data-cell="traffic"]')?.textContent).toBe("—")
    done()
  })

  it("exposes matching headers and cells and resets an active sort", () => {
    const onSort = vi.fn()
    const { host, rows, done } = draw([raw("a")], { sort: "cpu", onSort, ping: true })
    try {
      const headers = host.querySelectorAll('[role="table"] [role="columnheader"]')
      expect(headers).toHaveLength(9)
      expect(rows[0].querySelectorAll('[role="cell"]')).toHaveLength(headers.length)
      const cpu = host.querySelector<HTMLButtonElement>('[aria-sort="descending"] button')!
      expect(cpu.textContent).toContain("CPU")
      act(() => cpu.click())
      expect(onSort).toHaveBeenLastCalledWith("default")
      act(() => headers[0].querySelector("button")!.click())
      expect(onSort).toHaveBeenLastCalledWith("name")
    } finally {
      done()
    }
  })

  it("opens latency separately from the focusable node link", () => {
    const onOpen = vi.fn()
    const { rows, done } = draw([raw("a", { ping_ct: 0 })], { ping: true, onOpen })
    try {
      const link = rows[0].querySelector<HTMLAnchorElement>("a")!
      expect(link.tabIndex).toBe(0)
      expect(link.getAttribute("href")).toMatch(/^#\/server\//)
      act(() => link.click())
      expect(onOpen).toHaveBeenCalledTimes(1)
      const id = onOpen.mock.calls[0][0]
      const probe = rows[0].querySelector<HTMLElement>('[data-cell="ping"] [role="button"]')!
      expect(probe.textContent).toContain("0 ms")
      act(() => probe.click())
      expect(onOpen).toHaveBeenCalledTimes(2)
      expect(onOpen).toHaveBeenLastCalledWith(id, "latency")
    } finally {
      done()
    }
  })

  it("keeps offline rows from showing the last live metrics", () => {
    const { rows, done } = draw([
      raw("online", { net_out_speed: 366387, ping_ct: 18 }),
      raw("offline", { last_updated: Date.now() - 300_000, net_out_speed: 366387, ping_ct: 18 }),
    ], { ping: true })
    try {
      expect(rows[0].querySelector('[data-cell="speed"]')?.textContent).toContain("357.8 KB/s")
      for (const cell of ["cpu", "mem", "disk", "speed", "ping"]) {
        expect(rows[1].querySelector(`[data-cell="${cell}"]`)?.textContent).toContain("—")
      }
      expect(rows[1].querySelector('[data-cell="ping"] [role="button"]')).toBeNull()
      expect(rows[1].querySelector('[data-cell="traffic"]')?.textContent).toContain("29 天后重置")
    } finally {
      done()
    }
  })

  it.each(["0", "-1"])("keeps the price header for filtered free nodes (%s) without a monthly sort", (price) => {
    for (const show_expire of [true, false]) {
      const { host, rows, done } = draw([raw("free", { price, sysConfig: { show_expire } })], { price: true, onSort: vi.fn() })
      try {
        const header = [...host.querySelectorAll('[role="columnheader"]')].at(-1)!
        expect(header.textContent).toBe("价格")
        expect(header.querySelector("button")).toBeNull()
        expect(rows[0].querySelector('[data-cell="billing"]')?.textContent).toContain("免费")
      } finally {
        done()
      }
    }
  })

  it("does not offer sorting by hidden billing fields, even with an admin remaining value", () => {
    const server = raw("a", { price: "30", currency: "CNY", billing_cycle: "monthly",
      expire_date: "2026-12-31", sysConfig: { show_price: false, show_expire: false } })
    for (const admin of [false, true]) {
      const { host, done } = draw([server], { price: true, onSort: vi.fn() }, admin)
      try {
        const header = [...host.querySelectorAll('[role="columnheader"]')].at(-1)!
        expect(header.querySelector("button")).toBeNull()
        expect(header.textContent).toBe(admin ? "剩余价值" : "—")
      } finally {
        done()
      }
    }
  })

  it("shows the admin value without the hidden expiry in the billing cell", () => {
    const { rows, done } = draw([raw("admin", { price: "30", currency: "CNY", billing_cycle: "monthly",
      expire_date: "2026-12-31", sysConfig: { show_expire: false } })], { price: true }, true)
    try {
      const cell = rows[0].querySelector('[data-cell="billing"]')?.textContent
      expect(cell).toContain("剩余")
      expect(cell).not.toContain("到期")
    } finally {
      done()
    }
  })

  it("shows the configured price without the expiry or remaining value when expiry is hidden", () => {
    const plan = { price: "30", currency: "CNY", billing_cycle: "monthly", expire_date: "2026-12-31" }
    const { rows, done } = draw([
      raw("visible", plan),
      raw("hidden", { ...plan, sysConfig: { show_expire: false } }),
    ], { price: true })
    try {
      const visible = rows[0].querySelector('[data-cell="billing"]')?.textContent
      const hidden = rows[1].querySelector('[data-cell="billing"]')?.textContent
      expect(visible).toContain("剩余")
      expect(visible).toContain("天到期")
      expect(hidden).toContain("¥30")
      expect(hidden).not.toContain("剩余")
      expect(hidden).not.toContain("到期")
    } finally {
      done()
    }
  })
})
