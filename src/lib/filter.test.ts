import assert from "node:assert/strict"
import { test } from "vitest"
import type { Node } from "./api.ts"
import { canSort, isSortKey, sortNodes } from "./filter.ts"

test("hidden values never rank nodes, including across sites and for stored sorts", () => {
  const hidden = { show_price: false, show_expire: false, show_tf: false }
  const node = (id: string, sort: number, value: number, visible = false) => ({
    id, sort, price: value, billing_cycle: "monthly", expires_in: 100 - value,
    traffic_limit: 100, month_used: value, sysConfig: visible ? {} : hidden,
  } as Node)
  const nodes = [node("b", 2, 99), node("a", 1, 80)]
  const mixed = [...nodes, node("c", 3, 1, true), node("d", 4, 2, true)]
  for (const key of ["price", "expiry", "traffic"] as const) {
    assert.equal(canSort(nodes, key, true, true), false)
    assert.equal(canSort(mixed, key, true, true), true)
    assert.deepEqual(sortNodes(nodes, key).map((n) => n.id), ["a", "b"])
    assert.deepEqual(sortNodes(mixed, key).map((n) => n.id), ["d", "c", "a", "b"])
  }
  assert.equal(canSort(mixed, "price", false, true), false)
  assert.equal(canSort(mixed, "ping", true, false), false)
})

test("live sorts ignore stale offline values and keep valid zeroes ahead of missing data", () => {
  const make = (id: string, sort: number, online: boolean, n: number) => ({
    id, sort, online, metrics: { cpu: n, mem_used: n, mem_total: 100, disk_used: n, disk_total: 100, net_rx: n },
  } as Node)
  const nodes = [make("offline", 1, false, 900), make("zero", 2, true, 0), make("active", 3, true, 20)]
  for (const key of ["speed", "cpu", "mem", "disk"] as const) {
    assert.deepEqual(sortNodes(nodes, key).map((n) => n.id), ["active", "zero", "offline"])
  }
})

test("filter sort orders and ping ranks", () => {
  const make = (id: string, sort: number): Node => ({ id, sort, online: true, name: `n${id}` } as Node)

  assert.equal(isSortKey("ping"), true)
  assert.equal(isSortKey("unknown"), false)

  const nodes = [make("s1", 1), make("s2", 2), make("s3", 3), make("s4", 4), make("s5", 5)]
  const ranks = new Map<string, number | null>([
    ["s1", 240],
    ["s2", Infinity],
    ["s3", 12],
    ["s4", 85],
  ])
  assert.deepEqual(
    sortNodes(nodes, "ping", ranks).map((n) => n.id),
    ["s3", "s4", "s1", "s2", "s5"],
  )
  nodes[2].online = false
  assert.deepEqual(sortNodes(nodes, "ping", ranks).map((n) => n.id), ["s4", "s1", "s2", "s3", "s5"])
})
