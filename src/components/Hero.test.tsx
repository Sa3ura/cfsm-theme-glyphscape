// @vitest-environment jsdom
import { act } from "react"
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

describe("Hero monthly traffic", () => {
  let mod: typeof import("@/components/Hero")
  let adapter: typeof import("@/lib/cfsmAdapter")
  let dom: typeof import("react-dom/client")

  beforeAll(async () => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
    ;[mod, adapter, dom] = await Promise.all([
      import("@/components/Hero"),
      import("@/lib/cfsmAdapter"),
      import("react-dom/client"),
    ])
  })
  afterAll(() => vi.unstubAllGlobals())

  /** The traffic stat's text, or null when it is not drawn. */
  const traffic = (servers: Server[]) => {
    const host = document.createElement("div")
    document.body.append(host)
    const root = dom.createRoot(host)
    const nodes = servers.map((s) => adapter.serverToNode(s))
    act(() =>
      root.render(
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
        />,
      ),
    )
    const stat = [...host.querySelectorAll("dt")].find((dt) => dt.textContent === "本月流量")?.parentElement
    const text = stat?.textContent ?? null
    act(() => root.unmount())
    return text
  }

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
})
