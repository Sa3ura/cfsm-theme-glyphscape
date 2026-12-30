import { describe, expect, it } from "vitest"
import type { Node } from "./api"
import { headlines, trouble } from "./trouble"
import { narrow, NO_FILTERS } from "./filter"

const node = (sort: number, fields: Partial<Node> = {}): Node =>
  ({ id: String(sort), sort, online: true, cpu_cores: 2, month_rx: 0, month_tx: 0, ...fields }) as Node

describe("overview alerts", () => {
  it("keeps ties in site order and puts offline nodes first, without mutating the list", () => {
    const nodes = [
      node(3, { expires_in: 7 }),
      node(2, { expires_in: -1 }),
      node(5, { online: false, last_seen_ago: 120, expires_in: 0 }),
      node(1, { traffic_limit: 100, month_used: 90 }),
      node(4, { online: false, cpu_cores: 0 }),
    ]
    const alerts = headlines(nodes)
    expect(alerts.map((a) => a.node.sort)).toEqual([5, 1, 2, 3])
    expect(alerts[0].found.map((a) => a.kind)).toEqual(["offline", "expiring"])
    expect(nodes.map((n) => n.sort)).toEqual([3, 2, 5, 1, 4])
  })

  it("uses each site's visibility switches and the same quota math as the filters", () => {
    const visible = node(1, { traffic_limit: 100, traffic_mode: "max", month_rx: 80, month_tx: 60, expires_in: 0 })
    const hidden = { ...visible, sysConfig: { show_tf: false, show_expire: false } }
    expect(trouble(visible).map((a) => a.tone)).toEqual(["warn", "warn"])
    expect(trouble({ ...visible, month_used: 83.8 })[0].text).toContain("84")
    expect(trouble(hidden)).toEqual([])
    expect(narrow([visible, hidden], NO_FILTERS).counts).toMatchObject({ traffic: 1, expiring: 1 })
    expect(trouble({ ...visible, month_used: 79, expires_in: 8 })).toEqual([])
  })
})
