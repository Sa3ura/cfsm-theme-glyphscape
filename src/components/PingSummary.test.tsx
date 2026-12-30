// @vitest-environment jsdom
import { act } from "react"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import type { PingLayout, ProbeLine } from "@/components/CardPing"
import type { Server } from "@/types/cfsm"

const line = (key: string, name: string, latest: number | null | undefined, loss: number | null | undefined = undefined): ProbeLine => ({
  id: 0, key, name, latest, loss, slots: [], slotTimes: [], series: [], typical: null,
})

// The issue's case: eight v4/v6 lines, one with loss, ordered v4 left / v6 right.
const EIGHT = [
  line("ct", "电信v4", 205), line("node_1", "电信v6", 136, 66),
  line("cu", "联通v4", 85), line("node_2", "联通v6", 85),
  line("cm", "移动v4", 85), line("node_3", "移动v6", 85),
  line("bd", "全球v4", 1), line("node_4", "全球v6", null, null),
]

describe("PingSummaryLines (detail page latency)", () => {
  let mod: typeof import("@/components/CardPing")
  let dom: typeof import("react-dom/client")

  beforeAll(async () => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    ;[mod, dom] = await Promise.all([import("@/components/CardPing"), import("react-dom/client")])
  })
  afterAll(() => {
    document.body.innerHTML = ""
  })

  const draw = (lines: ProbeLine[], layout?: PingLayout, onClick?: () => void) => {
    const host = document.createElement("div")
    document.body.append(host)
    const root = dom.createRoot(host)
    act(() => root.render(<mod.PingSummaryLines lines={lines} layout={layout} onClick={onClick} />))
    const box = host.firstElementChild as HTMLElement
    const rows = [...host.querySelectorAll<HTMLElement>("[data-probe]")]
    return { host, box, rows, done: () => act(() => root.unmount()) }
  }

  it("puts each carrier in its own name / loss / latency columns, with no dot separators", () => {
    const { host, box, rows, done } = draw(EIGHT, "rows", () => {})
    expect(box.tagName).toBe("BUTTON")
    expect(box.className).toContain("inline-grid")
    expect(box.className).toContain("grid-cols-[minmax(0,auto)_auto_auto]")
    expect(rows.map((r) => r.dataset.probe)).toEqual(["ct", "node_1", "cu", "node_2", "cm", "node_3", "bd", "node_4"])
    for (const r of rows) expect(r.children).toHaveLength(3)
    expect(rows.map((r) => r.children[0].textContent)).toEqual(EIGHT.map((l) => l.name))
    // Latency is the last column, so it ends at the right edge like the other facts.
    expect(rows[0].children[2].textContent).toBe("205 ms")
    expect(rows[1].children[1].textContent).toBe("(66.0%)")
    expect(rows[1].children[2].textContent).toBe("136 ms")
    expect(rows[0].children[1].textContent).toBe("")
    expect(host.textContent).not.toContain("·")
    done()
  })

  it("stays one carrier per row in the single-column layout", () => {
    const { box, rows, done } = draw(EIGHT, "rows")
    expect(box.className).not.toContain("@md:grid-cols")
    expect(rows.some((r) => r.children[0].className.includes("@md:pl-6"))).toBe(false)
    done()
  })

  it("pairs carriers left / right like the cards in the two-column layout, once the column is wide", () => {
    const { box, rows, done } = draw(EIGHT, "grid")
    expect(box.className).toContain("@md:grid-cols-[minmax(0,auto)_auto_auto_minmax(0,auto)_auto_auto]")
    // Only the right-hand carrier of each pair gets the gap before it.
    expect(rows.map((r) => r.children[0].className.includes("@md:pl-6"))).toEqual([false, true, false, true, false, true, false, true])
    done()
  })

  it("does not pair a lone carrier, and renders without a button when not clickable", () => {
    const { box, done } = draw([line("ct", "电信", 30)], "grid")
    expect(box.tagName).toBe("SPAN")
    expect(box.className).not.toContain("@md:grid-cols")
    done()
  })
})

vi.mock("@/lib/cfsmApi", async (orig) => ({
  ...(await orig<typeof import("@/lib/cfsmApi")>()),
  fetchServerHistory: vi.fn(() => new Promise(() => {})),
}))

describe("NodeDetail latency fact", () => {
  let detail: typeof import("@/components/NodeDetail")
  let card: typeof import("@/components/CardPing")
  let adapter: typeof import("@/lib/cfsmAdapter")
  let dom: typeof import("react-dom/client")

  beforeAll(async () => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
    vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} })
    ;[detail, card, adapter, dom] = await Promise.all([
      import("@/components/NodeDetail"),
      import("@/components/CardPing"),
      import("@/lib/cfsmAdapter"),
      import("react-dom/client"),
    ])
  })
  afterAll(() => vi.unstubAllGlobals())

  const server = {
    id: "1", name: "Node 1", server_group: "", tags: "", region: "jp", os: "Debian GNU/Linux 12", cpu_cores: 2,
    is_online: true, last_updated: Date.now(), timestamp: Date.now(), boot_time: String(Math.floor(Date.now() / 1000) - 86400),
    cpu: 20, ram_total: 2048, ram_used: 512, disk_total: 20480, disk_used: 4096,
    traffic_limit: "1TB", traffic_calc_type: "both", net_rx_monthly: 1e9, net_tx_monthly: 1e9, reset_day: 9,
    price: "", billing_cycle: "", currency: "", expire_date: "",
    ping_ct: 30, ping_cu: 40, ping_cm: 50, ping_bd: 60, loss_ct: 0, loss_cu: 0, loss_cm: 0, loss_bd: 0,
  } as unknown as Server

  const mountDetail = (over: Partial<Server>, show = true, authorization = false, tab: "latency" | "resources" = "latency") => {
    const host = document.createElement("div")
    document.body.append(host)
    const root = dom.createRoot(host)
    const onTab = vi.fn()
    const node = adapter.serverToNode({ ...server, price: "6", billing_cycle: "monthly", currency: "USD", ...over }, { authorization })
    act(() => root.render(
      <card.PingConfig.Provider value={{ show, probes: "cu,ct", layout: "rows", style: "blocks", emptyMode: "compact" }}>
        <detail.NodeDetail
          node={node} allowLongHistory={false} price tab={tab} onTab={onTab}
          rates={{ cny: { CNY: 1, USD: 7 }, date: "", live: false }} primary="CNY"
          turnstileEnabled={false} onUnauthorized={() => {}} onForbidden={() => {}}
        />
      </card.PingConfig.Provider>,
    ))
    return { host, onTab, done: () => act(() => root.unmount()) }
  }

  it("places live readings and charts before the machine and route facts", () => {
    const { host, done } = mountDetail({ route_ct: "CTGNet" })
    const charts = host.querySelector("#node-charts")!
    const overview = host.querySelector('dl[aria-label="概览"]')!
    expect(overview.textContent).toContain("实时速率")
    expect(overview.compareDocumentPosition(charts) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(charts.compareDocumentPosition(host.querySelector("h3")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(host.textContent).toContain("三网回程")
    done()
  })

  it("moves focus back to the latency tab from the full-width summary", () => {
    const { host, onTab, done } = mountDetail({}, true, false, "resources")
    try {
      const summary = host.querySelector("[data-probe]")!.closest("button")!
      expect(summary.closest("section")!.parentElement!.classList.contains("md:grid-cols-2")).toBe(false)
      const charts = host.querySelector<HTMLElement>("#node-charts")!
      charts.scrollIntoView = vi.fn()
      summary.focus()
      act(() => summary.click())
      expect(onTab).toHaveBeenCalledWith("latency")
      expect(document.activeElement).toBe(host.querySelector("#node-tab-latency"))
      expect(charts.scrollIntoView).toHaveBeenCalledOnce()
    } finally {
      done()
    }
  })

  it("translates unlimited traffic in the detail facts", async () => {
    const { getLang, setLang } = await import("@/lib/i18n")
    const lang = getLang()
    setLang("en")
    const { host, done } = mountDetail({ traffic_limit: "0" })
    try {
      expect(host.textContent).toContain("Unlimited")
      expect(host.textContent).not.toContain("不限")
    } finally {
      done()
      setLang(lang)
    }
  })

  it.each(["latency", "resources"] as const)("ages offline %s charts without a socket push or another request", async (tab) => {
    const { fetchServerHistory } = await import("@/lib/cfsmApi")
    vi.useFakeTimers()
    const last = Math.floor(Date.now() / 1000) * 1000 - 300_000
    const history = Array.from({ length: 11 }, (_, i) => ({
      timestamp: last - (10 - i) * 60_000, cpu: 15, ping_ct: 10, loss_ct: 0,
    }))
    const fetchHistory = vi.mocked(fetchServerHistory)
    fetchHistory.mockClear()
    fetchHistory.mockResolvedValueOnce({ data: history, status: 200, baseUrl: "" })
    const { host, done } = mountDetail({ last_updated: last, timestamp: last }, true, false, tab)
    try {
      await act(async () => vi.advanceTimersByTimeAsync(100))
      const panel = host.querySelector<HTMLElement>('[role="tabpanel"]')!
      expect(panel.textContent).toContain(tab === "latency" ? "电信" : "在线率")
      await act(async () => vi.advanceTimersByTimeAsync(360_000))
      expect(panel.textContent).toContain(tab === "latency" ? "这段时间没有延迟数据" : "这段时间没有历史数据")
      expect(fetchHistory).toHaveBeenCalledTimes(1)
    } finally {
      done()
      vi.useRealTimers()
    }
  })

  it("releases reserved chart height on failure and on an empty retry", async () => {
    const { fetchServerHistory } = await import("@/lib/cfsmApi")
    const fetchHistory = vi.mocked(fetchServerHistory)
    fetchHistory.mockClear()
    fetchHistory.mockResolvedValueOnce({ error: "unavailable", status: 503, baseUrl: "" })
      .mockResolvedValueOnce({ data: [], status: 200, baseUrl: "" })
    const { host, done } = mountDetail({ last_updated: Date.now() - 3600000 })
    try {
      await act(async () => { await new Promise<void>((resolve) => requestAnimationFrame(() => resolve())) })
      const panel = host.querySelector<HTMLElement>('[role="tabpanel"]')!
      expect(panel.querySelector('[role="alert"]')?.textContent).toContain("unavailable")
      expect(panel.style.minHeight).toBe("")
      await act(async () => panel.querySelector("button")!.click())
      expect(panel.textContent).toContain("这段时间没有延迟数据")
      expect(panel.style.minHeight).toBe("")
      expect(fetchHistory).toHaveBeenCalledTimes(2)
    } finally {
      done()
    }
  })

  function historyPage() {
    const host = document.createElement("div")
    document.body.append(host)
    const root = dom.createRoot(host)
    const render = (over: Partial<Server>, authorization = false) => root.render(
      <detail.NodeDetail
        node={adapter.serverToNode({ ...server, ...over }, { authorization })}
        allowLongHistory={false} price primary="CNY" turnstileEnabled={false}
        rates={{ cny: { CNY: 1, USD: 7 }, date: "", live: false }}
        onUnauthorized={() => {}} onForbidden={() => {}}
      />,
    )
    return { host, render, done: () => act(() => { root.unmount(); host.remove() }) }
  }

  it("shares loaded ranges between tabs immediately and retries only the failed range", async () => {
    const { fetchServerHistory } = await import("@/lib/cfsmApi")
    const empty = { data: [], status: 200, baseUrl: "" }
    const fetchHistory = vi.mocked(fetchServerHistory).mockReset()
      .mockResolvedValueOnce(empty)
      .mockResolvedValueOnce({ error: "unavailable", status: 503, baseUrl: "" })
      .mockResolvedValueOnce(empty)
    const { host, render, done } = historyPage()
    const click = (selector: string) => host.querySelector<HTMLButtonElement>(selector)!.click()
    try {
      await act(async () => render({ last_updated: Date.now() - 3600000 }))
      await act(async () => { await new Promise<void>((resolve) => requestAnimationFrame(() => resolve())) })
      act(() => click("#node-tab-latency"))
      expect.soft(host.querySelector('[role="tabpanel"]')?.textContent).toContain("这段时间没有延迟数据")
      await act(async () => click('[role="group"] button:nth-child(2)'))
      await act(async () => click('[role="alert"] button'))
      await act(async () => click("#node-tab-resources"))
      expect(host.querySelector('[role="tabpanel"]')?.textContent).toContain("这段时间没有历史数据")
      expect(fetchHistory.mock.calls.map((args) => args[1])).toEqual([0.167, 0.5, 0.5])
    } finally {
      done()
    }
  })

  it("keeps the chosen range on a direct node switch and reuses only recent same-site reads on back", async () => {
    const { fetchServerHistory } = await import("@/lib/cfsmApi")
    const fetchHistory = vi.mocked(fetchServerHistory).mockReset().mockResolvedValue({ data: [], status: 200, baseUrl: "" })
    const { host, render, done } = historyPage()
    const selected = () => host.querySelector('[role="group"] [aria-pressed="true"]')?.textContent
    vi.useFakeTimers()
    try {
      await act(async () => render({ id: "1" }))
      await act(async () => host.querySelector<HTMLButtonElement>('[role="group"] button:nth-child(2)')!.click())
      expect(selected()).toBe("30 分钟")
      await act(async () => render({ id: "2" }))
      expect(selected()).toBe("30 分钟")
      await act(async () => render({ id: "1" }))
      expect(selected()).toBe("30 分钟")
      expect(fetchHistory.mock.calls.map(args => args.slice(0, 2))).toEqual([["1", 0.167], ["1", 0.5], ["2", 0.5]])
      await act(async () => vi.advanceTimersByTimeAsync(61_000))
      await act(async () => render({ id: "2" }))
      expect(fetchHistory.mock.calls.at(-1)?.slice(0, 2)).toEqual(["2", 0.5])
      expect(fetchHistory).toHaveBeenCalledTimes(4)
      await act(async () => render({ id: "2" }, true))
      expect(fetchHistory.mock.calls.at(-1)?.slice(0, 2)).toEqual(["2", 0.167])
    } finally {
      done()
      vi.useRealTimers()
      fetchHistory.mockReset()
    }
  })

  it("shares a pending read on a quick return, isolates its result and evicts the least recent node", async () => {
    const { fetchServerHistory } = await import("@/lib/cfsmApi")
    let finish!: (result: Awaited<ReturnType<typeof fetchServerHistory>>) => void
    const fetchHistory = vi.mocked(fetchServerHistory).mockReset()
      .mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
      .mockResolvedValue({ data: [], status: 200, baseUrl: "" })
    const { host, render, done } = historyPage()
    const visit = (id: string) => act(async () => render({ id, last_updated: Date.now() - 3600000 }))
    try {
      await visit("1")
      await visit("2")
      await visit("1")
      expect(fetchHistory).toHaveBeenCalledTimes(2)
      await visit("3")
      await act(async () => finish({ error: "node 1 only", status: 503, baseUrl: "" }))
      await act(async () => { await new Promise<void>(resolve => requestAnimationFrame(() => resolve())) })
      expect(host.textContent).not.toContain("node 1 only")
      expect(host.textContent).toContain("这段时间没有历史数据")
      await visit("2")
      expect(fetchHistory.mock.calls.map(args => args[0])).toEqual(["1", "2", "3", "2"])
    } finally {
      done()
      fetchHistory.mockReset()
    }
  })

  it("discards late responses and cached data when the role or site changes for the same raw id", async () => {
    const { fetchServerHistory } = await import("@/lib/cfsmApi")
    let finish!: (result: Awaited<ReturnType<typeof fetchServerHistory>>) => void
    const fetchHistory = vi.mocked(fetchServerHistory).mockReset()
      .mockImplementationOnce(() => new Promise((resolve) => { finish = resolve }))
      .mockResolvedValueOnce({ error: "visitor A", status: 503, baseUrl: "A" })
      .mockResolvedValueOnce({ error: "visitor B", status: 503, baseUrl: "B" })
    const { host, render, done } = historyPage()
    try {
      await act(async () => render({ _apiBase: "A" }, true))
      await act(async () => render({ _apiBase: "A" }))
      await act(async () => { await new Promise<void>((resolve) => requestAnimationFrame(() => resolve())) })
      expect(host.textContent).toContain("visitor A")
      await act(async () => render({ _apiBase: "B" }))
      await act(async () => finish({ error: "admin A", status: 503, baseUrl: "A" }))
      await act(async () => { await new Promise<void>((resolve) => requestAnimationFrame(() => resolve())) })
      expect(host.textContent).toContain("visitor B")
      expect(host.textContent).not.toMatch(/visitor A|admin A/)
      expect(fetchHistory.mock.calls.map((args) => args[2])).toEqual(["A", "A", "B"])
    } finally {
      done()
    }
  })

  it("finishes the last resource panel even if updates arrive between all drawing stages", async () => {
    const { fetchServerHistory } = await import("@/lib/cfsmApi")
    vi.useFakeTimers()
    const start = Date.now()
    const fetchHistory = vi.mocked(fetchServerHistory).mockReset().mockResolvedValueOnce({
      data: [{ timestamp: start - 60_000, cpu: 1, tcp_conn: 12 }], status: 200, baseUrl: "",
    })
    const { host, render, done } = historyPage()
    try {
      await act(async () => render({ timestamp: start, last_updated: start }))
      for (let i = 1; i <= 15; i++) {
        await act(async () => vi.advanceTimersByTimeAsync(20))
        const time = start + i * 1_000
        await act(async () => render({ timestamp: time, last_updated: time, cpu: i }))
      }
      expect(host.querySelector('[role="tabpanel"]')?.textContent).toContain("连接与进程")
      expect(fetchHistory).toHaveBeenCalledOnce()
    } finally {
      done()
      vi.useRealTimers()
    }
  })

  it("shows admins the value without revealing hidden dates or days", () => {
    const { host, done } = mountDetail({ expire_date: "2099-12-01", sysConfig: { show_expire: false } }, true, true)
    expect(host.textContent).toContain("剩余价值")
    expect(host.textContent).not.toMatch(/2099-12-01|到期|剩\s*\d+\s*天/)
    done()
  })

  it.each(["2099-12-01", "2020-01-01"])("hides traffic totals and derived expiry for %s", (expire_date) => {
    const { host, done } = mountDetail({ expire_date, sysConfig: { show_tf: false, show_expire: false } })
    expect(host.textContent).toContain("US$6.00")
    expect(host.textContent).not.toMatch(/剩余价值|已过期|到期|本期流量|累计流量|流量重置/)
    expect(host.textContent).toContain("实时速率")
    done()
  })

  it("keeps offline history and routes without stale live readings", () => {
    const { host, done } = mountDetail({ last_updated: Date.now() - 3600000, route_ct: "CTGNet" })
    expect(host.textContent).toContain("CTGNet")
    expect(host.textContent).toContain("累计流量")
    expect(host.textContent).not.toMatch(/实时速率|负载|Swap \/ 连接/)
    expect(host.querySelector("[data-probe]")).toBeNull()
    expect(host.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toBe("网络延迟")
    done()
  })

  it("redirects a hidden latency tab to resources and keeps the route badge", () => {
    const { host, onTab, done } = mountDetail({ route_ct: "CTGNet" }, false)
    expect(onTab).toHaveBeenCalledWith("resources")
    expect(host.querySelectorAll('[role="tab"]')).toHaveLength(1)
    expect(host.querySelector('[role="tab"]')?.textContent).toBe("资源")
    expect(host.querySelector("[data-probe]")).toBeNull()
    expect(host.textContent).toContain("CTGNet")
    done()
  })

  it("orders recorded probes by key, even for duplicate per-node names", () => {
    const all = adapter.getCfsmCarriers(null, { custom_ct: "同名", custom_cu: "同名" })
    const ids = (pref: string) => card.selectCarriers(all, pref).map((c) => c.id)
    expect(ids("")).toEqual([1, 2, 3, 4])
    expect(ids("cu,ct,node_4")).toEqual([2, 1, 8])
    expect(ids("node_1,*")).toEqual([5, 1, 2, 3, 4, 6, 7, 8])
    expect(card.selectCarriers(all.slice(2), "ct")).toEqual([])
  })

  it("filters cached history by preference and resets hidden legends without another request", async () => {
    const { fetchServerHistory } = await import("@/lib/cfsmApi")
    const fetchHistory = vi.mocked(fetchServerHistory)
    fetchHistory.mockClear()
    fetchHistory.mockResolvedValueOnce({ data: [
      { timestamp: Date.now() - 60_000, ping_ct: 15, ping_cu: 30, ping_node_1: 0 },
      { timestamp: Date.now(), ping_ct: 16, ping_cu: 31, ping_node_1: 0 },
    ], status: 200, baseUrl: "" })
    const host = document.createElement("div")
    document.body.append(host)
    const root = dom.createRoot(host)
    const node = adapter.serverToNode({ ...server, ping_names: { custom_cu: "广东联通", node_1: "入口" } })
    const render = async (probes: string) => {
      await act(async () => root.render(
        <card.PingConfig.Provider value={{ show: true, probes, layout: "rows", style: "blocks", emptyMode: "compact" }}>
          <detail.NodeDetail
            node={node} allowLongHistory={false} price tab="latency"
            rates={{ cny: { CNY: 1, USD: 7 }, date: "", live: false }} primary="CNY"
            turnstileEnabled={false} onUnauthorized={() => {}} onForbidden={() => {}}
          />
        </card.PingConfig.Provider>,
      ))
    }
    const legends = () => [...host.querySelectorAll<HTMLButtonElement>('[role="tabpanel"] button[aria-pressed]')]
    try {
      await render("node_1,cu")
      await act(async () => { await new Promise<void>((resolve) => requestAnimationFrame(() => resolve())) })
      expect(legends().map((b) => b.textContent)).toEqual(["入口", "广东联通"])
      act(() => legends()[0].click())
      expect(legends()[0].getAttribute("aria-pressed")).toBe("false")
      await render("node_1")
      expect(legends().map((b) => b.textContent)).toEqual(["入口"])
      expect(legends()[0].getAttribute("aria-pressed")).toBe("true")
      expect(fetchHistory).toHaveBeenCalledTimes(1)
    } finally {
      act(() => root.unmount())
    }
  })

  it.each(["rows", "grid"] as const)("lays the latency out by the cards' %s layout, in a sized column", (layout) => {
    const host = document.createElement("div")
    document.body.append(host)
    const root = dom.createRoot(host)
    act(() =>
      root.render(
        <card.PingConfig.Provider value={{ show: true, probes: "", layout, style: "blocks", emptyMode: "compact" }}>
          <detail.NodeDetail
            node={adapter.serverToNode(server)}
            allowLongHistory={false}
            price={false}
            rates={{ cny: { CNY: 1, USD: 7 }, date: "", live: false }}
            primary="CNY"
            turnstileEnabled={false}
            onUnauthorized={() => {}}
            onForbidden={() => {}}
          />
        </card.PingConfig.Provider>,
      ),
    )
    const rows = [...host.querySelectorAll<HTMLElement>("[data-probe]")]
    expect(rows.map((r) => r.dataset.probe)).toEqual(["ct", "cu", "cm", "bd"])
    const grid = rows[0].parentElement!
    expect(grid.className.includes("@md:grid-cols")).toBe(layout === "grid")
    // The @md pairing reads the width of the section around it.
    expect(grid.closest("section")?.className).toContain("@container")
    act(() => root.unmount())
  })
})
