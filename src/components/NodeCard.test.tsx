// @vitest-environment jsdom
import { act } from "react"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import type { Server } from "@/types/cfsm"

const raw = (over: Partial<Record<keyof Server, unknown>>) =>
  ({
    id: "n1", name: "Tokyo", server_group: "", tags: "", region: "jp", os: "Debian GNU/Linux 12", cpu_cores: 2,
    is_online: true, last_updated: Date.now(), timestamp: Date.now(), boot_time: String(Math.floor(Date.now() / 1000) - 86400),
    cpu: 20, ram_total: 2048, ram_used: 512, disk_total: 20480, disk_used: 4096,
    traffic_limit: "1TB", traffic_calc_type: "both", net_rx_monthly: 1e11, net_tx_monthly: 1e11, reset_day: 9,
    price: "", billing_cycle: "", currency: "", expire_date: "",
    ping_ct: false, ping_cu: false, ping_cm: false, ping_bd: false, loss_ct: false, loss_cu: false, loss_cm: false, loss_bd: false,
    ...over,
  }) as unknown as Server

describe("NodeCard ledger", () => {
  let mod: typeof import("@/components/NodeCard")
  let adapter: typeof import("@/lib/cfsmAdapter")
  let dom: typeof import("react-dom/client")

  beforeAll(async () => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
    vi.useFakeTimers({ toFake: ["Date"] })
    vi.setSystemTime(new Date("2026-12-11T12:00:00Z"))
    ;[mod, adapter, dom] = await Promise.all([
      import("@/components/NodeCard"),
      import("@/lib/cfsmAdapter"),
      import("react-dom/client"),
    ])
  })
  afterAll(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  const mount = () => {
    const host = document.createElement("div")
    document.body.append(host)
    const root = dom.createRoot(host)
    const draw = (server: Server, authorization = false) =>
      act(() =>
        root.render(
          <mod.NodeCard
            node={adapter.serverToNode(server, { authorization })}
            price
            rates={{ cny: { CNY: 1, USD: 7 }, date: "", live: false }}
            primary="CNY"
            onOpen={() => {}}
          />,
        ),
      )
    return { host, draw, done: () => act(() => root.unmount()) }
  }

  it("shows the days to the next reset with its UTC date", () => {
    const { host, draw, done } = mount()
    draw(raw({ reset_day: 9 }))
    const mark = host.querySelector('span[aria-label*="重置"]')
    expect(mark?.getAttribute("aria-label")).toBe("29 天后重置 · 2027-01-09 (UTC)")
    expect(mark?.textContent).toBe("29天")
    // The page's own hint, not the browser's: nothing on the card has a native title.
    expect(mark?.getAttribute("data-tip")).toBe("29 天后重置 · 2027-01-09 (UTC)")
    expect(host.querySelector("[title]")).toBeNull()
    done()
  })

  it("shows nothing for a plan that never resets, beside the ∞ of no cap", () => {
    const { host, draw, done } = mount()
    draw(raw({ reset_day: 0, traffic_limit: "0" }))
    expect(host.querySelector('[aria-label*="重置"]')).toBeNull()
    expect(host.querySelector(".ledger")?.textContent).toContain("不限")
    expect(host.querySelector(".ledger")?.textContent).toContain("已用")
    done()
  })

  it("veils the offline ledger including billing while keeping the report and identity clear", () => {
    const { host, draw, done } = mount()
    draw(raw({
      is_online: false, last_updated: Date.now() - 3_600_000, ping_ct: 52, route_ct: "CN2 GIA",
      unlock_meta: JSON.stringify({ at: Date.now(), v4: { netflix: { s: "yes", r: "JP" } } }),
      price: "10", billing_cycle: "monthly", currency: "CNY",
    }))
    const metrics = host.querySelector("[inert]")!
    const rows = [...metrics.querySelectorAll(".ledger-row")]
    expect(rows[0].textContent).toBe("CPU—2 核")
    expect(rows[1].textContent).toBe("内存—2 GB")
    expect(rows[2].textContent).toBe("硬盘—20 GB")
    const report = metrics.nextElementSibling
    expect(report?.textContent).toContain("离线 1 小时 0 分")
    expect(report?.textContent).toContain("最后上报")
    expect(metrics.querySelector('[data-tip*="CN2 GIA"]')).not.toBeNull()
    expect(metrics.querySelector('[data-tip*="Netflix"]')).not.toBeNull()
    expect(metrics.querySelector(".ledger-price")?.textContent).toContain("费用")
    for (const selector of ["h3 a", 'img[data-tip*="Debian"]']) {
      const item = host.querySelector(selector)
      expect(item, selector).not.toBeNull()
      expect(item?.closest("[inert]"), selector).toBeNull()
    }
    expect(host.querySelector('[aria-label*="延迟"]')).toBeNull()
    expect(host.querySelector(".ledger")?.textContent).not.toContain("52")

    draw(raw({ ping_ct: 52, unlock_meta: JSON.stringify({ at: Date.now(), v4: { netflix: { s: "yes", r: "JP" } } }) }))
    expect(host.querySelector('[data-tip*="Netflix"]')).not.toBeNull()
    expect(host.querySelector("[inert]")).toBeNull()
    expect(host.textContent).not.toContain("最后上报")
    done()
  })

  it("keeps the waiting message clear before the first report", () => {
    const { host, draw, done } = mount()
    draw(raw({ is_online: false, last_updated: 0, cpu_cores: 0, ram_total: 0, disk_total: 0, os: "" }))
    expect(host.textContent).toContain("未接入")
    expect(host.textContent).toContain("还没有接入")
    expect(host.querySelector("[inert]")).toBeNull()
    done()
  })

  it("substitutes connections and hides quota, reset and cumulative figures when traffic is hidden", () => {
    const { host, draw, done } = mount()
    draw(raw({ sysConfig: { show_tf: false }, tcp_conn: 8, udp_conn: 2, processes: 4 }))
    const ledger = host.querySelector(".ledger")?.textContent
    expect(ledger).toContain("连接")
    expect(ledger).toContain("8 / 2")
    expect(ledger).toContain("进程 4")
    expect(ledger).not.toMatch(/流量|累计|重置/)
    done()
  })

  it("keeps the billing price without exposing expiry through the remaining value", () => {
    const { host, draw, done } = mount()
    const billing = { price: "10", billing_cycle: "monthly", currency: "CNY", expire_date: "2026-12-20" }
    draw(raw(billing))
    expect(host.textContent).toContain("剩余")
    draw(raw({ ...billing, sysConfig: { show_expire: false } }))
    expect(host.querySelector(".ledger")?.textContent).toContain("10.00")
    expect(host.textContent).not.toMatch(/到期|剩余/)
    draw(raw({ ...billing, sysConfig: { show_expire: false, show_price: false } }), true)
    expect(host.textContent).toContain("剩余")
    expect(host.textContent).not.toMatch(/到期|月付/)
    draw(raw({ ...billing, sysConfig: { show_expire: false } }))
    expect(host.textContent).not.toContain("剩余")
    done()
  })
})
