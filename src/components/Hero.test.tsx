// @vitest-environment jsdom
import { act } from "react"
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest"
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

describe("Hero overview", () => {
  let mod: typeof import("@/components/Hero")
  let adapter: typeof import("@/lib/cfsmAdapter")
  let api: typeof import("@/lib/api")
  let dom: typeof import("react-dom/client")
  let root: ReturnType<typeof import("react-dom/client").createRoot> | undefined

  beforeAll(async () => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
    ;[mod, adapter, api, dom] = await Promise.all([
      import("@/components/Hero"),
      import("@/lib/cfsmAdapter"),
      import("@/lib/api"),
      import("react-dom/client"),
    ])
  })
  afterEach(() => {
    act(() => root?.unmount())
    root = undefined
    document.body.replaceChildren()
    api.speedHistory.length = 0
  })
  afterAll(() => vi.unstubAllGlobals())

  const render = (servers: Server[], props: Partial<React.ComponentProps<typeof mod.Hero>> = {}) => {
    act(() => root?.unmount())
    const host = document.createElement("div")
    document.body.append(host)
    const mounted = dom.createRoot(host)
    root = mounted
    const nodes = servers.map((s) => adapter.serverToNode(s))
    act(() =>
      mounted.render(
        <mod.Hero
          nodes={nodes}
          scope={nodes}
          region={null}
          onRegion={() => {}}
          summary
          globe={false}
          cost={false}
          rates={{ cny: { CNY: 1, USD: 7 }, date: "", live: false }}
          primary="CNY"
          {...props}
        />,
      ),
    )
    return host
  }

  const stat = (host: HTMLElement, label: string) =>
    [...host.querySelectorAll("dt")].find((dt) => dt.textContent === label)?.parentElement?.textContent ?? null
  const traffic = (servers: Server[]) => stat(render(servers), "本月流量")

  it("adds up only the sites that show traffic", () => {
    const one = traffic([raw("a")])
    expect(one).not.toBeNull()
    expect(traffic([raw("a"), raw("b", hidden)])).toBe(one)
    expect(traffic([raw("a"), raw("b")])).not.toBe(one)
  })

  it("drops the figure when no site shows traffic", () => {
    expect(traffic([raw("a", hidden), raw("b", hidden)])).toBeNull()
  })

  it("keeps it while there are no nodes yet", () => {
    expect(traffic([])).not.toBeNull()
  })

  it("opens named nodes in trouble and takes the overflow control to the node list", () => {
    const onOpen = vi.fn()
    const list = document.createElement("main")
    list.id = "nodes"
    list.tabIndex = -1
    list.scrollIntoView = vi.fn()
    document.body.append(list)
    const problem = { net_rx_monthly: 1e12 }
    const host = render([
      raw("quiet", { cpu: 99 }),
      raw("b", problem), raw("c", problem), raw("d", problem), raw("e", problem),
    ], { onOpen })
    const buttons = [...host.querySelectorAll("button")]
    expect(host.textContent).not.toContain("CPU 最高")
    expect(buttons.map((button) => button.textContent)).toEqual(["Node b", "Node c", "Node d", "另有 1 台有问题"])
    buttons[0].click()
    expect(onOpen).toHaveBeenCalledWith("b")
    buttons[3].click()
    expect(document.activeElement).toBe(list)
    expect(list.scrollIntoView).toHaveBeenCalledWith({ block: "start" })
  })

  it("shows the selected peak metric while the nodes are healthy", () => {
    expect(render([raw("a")], { peak: "mem" }).textContent).toContain("内存最高")
  })

  it("excludes hidden prices and expiry dates from the overview", () => {
    const expiry = (days: number) => new Date(Date.now() + days * 86400000).toISOString()
    const visible = raw("visible", { price: "10", billing_cycle: "monthly", expire_date: expiry(60) })
    const hiddenPrice = raw("hidden-price", { price: "50", billing_cycle: "monthly", sysConfig: { show_price: false } })
    const hiddenExpiry = raw("hidden-expiry", { price: "5", billing_cycle: "monthly", expire_date: expiry(2), sysConfig: { show_expire: false } })
    const cost = { cost: true }
    const baseline = render([visible], cost)
    const singleSpend = stat(baseline, "月均支出")
    const singleValue = stat(baseline, "剩余价值")
    const singleExpiry = stat(baseline, "最近到期")
    expect(singleValue).toContain("¥")
    expect(singleExpiry).toContain("Node visible")
    const withHiddenPrice = render([visible, hiddenPrice], cost)
    expect(stat(withHiddenPrice, "月均支出")).toBe(singleSpend)
    const withHiddenExpiry = render([visible, hiddenPrice, hiddenExpiry], cost)
    expect(stat(withHiddenExpiry, "月均支出")).not.toBe(singleSpend)
    expect(stat(withHiddenExpiry, "剩余价值")).toBe(singleValue)
    expect(stat(withHiddenExpiry, "最近到期")).toBe(singleExpiry)
    const noValue = render([hiddenExpiry, raw("undated", { price: "10", billing_cycle: "monthly" })], cost)
    expect(stat(noValue, "月均支出")).toContain("¥")
    expect(stat(noValue, "剩余价值")).toBeNull()
    const allHidden = render([raw("hidden", { sysConfig: { show_price: false, show_expire: false } })], cost)
    expect(stat(allHidden, "月均支出")).toBeNull()
    expect(stat(allHidden, "最近到期")).toBeNull()
  })

  it("counts only the authorized site's hidden term in an aggregate", () => {
    const plan = { price: "10", currency: "CNY", billing_cycle: "monthly", expire_date: "2099-10-01", sysConfig: { show_expire: false } }
    const admin = adapter.serverToNode(raw("a", plan), { authorization: true })
    const guest = adapter.serverToNode(raw("b", plan), { authorization: false })
    const value = stat(render([], { nodes: [admin], cost: true }), "剩余价值")
    expect(value).toContain("¥")
    const mixed = render([], { nodes: [admin, guest], cost: true })
    expect(stat(mixed, "剩余价值")).toBe(value)
    expect(stat(mixed, "最近到期")).toBeNull()
    expect(stat(render([], { nodes: [guest], cost: true }), "剩余价值")).toBeNull()
  })

  it("draws the live rates on separate sides of the waterline and breaks across gaps", () => {
    const now = Date.now()
    for (const [age, rx, tx] of [[120, 100, 800], [115, 200, 700], [5, 300, 900], [0, 400, 1000]]) {
      api.speedHistory.push({ at: now - age * 1000, speeds: new Map([["a", { rx, tx }]]) })
    }
    const host = render([raw("a")])
    const up = host.querySelector('path[stroke="var(--tx)"]')?.getAttribute("d") ?? ""
    const down = host.querySelector('path[stroke="var(--rx)"]')?.getAttribute("d") ?? ""
    expect(up.match(/M/g)).toHaveLength(2)
    expect(down.match(/M/g)).toHaveLength(2)
    expect(up).toMatch(/100,4$/)
    expect(down).toMatch(/100,68\.4$/)
    expect(up).toMatch(/^M0,/)
    expect(host.textContent).toContain("2 分钟前")
  })

  it("uses the actual sample span before fixing the window at ten minutes", () => {
    const node = adapter.serverToNode(raw("a"))
    const add = (at: number, rx = 1024) => api.sample([{ ...node, id: "a", metrics: { ...node.metrics!, net_rx: rx, net_tx: 0 } }], at)
    const draw = () => render([raw("a")])
    add(0, 1024 * 1024)
    expect(draw().textContent).toContain("正在记录实时网速曲线")
    add(3000)
    expect(draw().textContent).toContain("3 秒前")
    add(83_000)
    expect(draw().textContent).toContain("1分23秒前")
    add(590_000)
    add(600_000)
    expect(draw().textContent).toContain("十分钟前")
    add(605_000)
    const full = draw()
    expect(full.textContent).toContain("十分钟前")
    expect(full.textContent).toContain("最高 ↓ 1.0 KB/s")
    expect(api.nodeThroughput("a").map((s) => s.at)).toEqual([83_000, 590_000, 600_000, 605_000])
    expect(full.querySelector('path[stroke="var(--rx)"]')?.getAttribute("d")).toMatch(/^M97\.5,/)
  })
})
