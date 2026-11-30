import type { Node } from "./api.ts"
import { countryName } from "./countries.ts"
import { monthly } from "./cost.ts"
import { daysUntil, percent } from "./format.ts"

/** The orders the list can be put in. `default` is the operator's own. */
export const SORTS = [
  ["default", "默认排序"],
  ["name", "名称"],
  ["cpu", "CPU"],
  ["mem", "内存"],
  ["disk", "硬盘"],
  ["traffic", "流量"],
  ["speed", "网速"],
  ["ping", "延迟"],
  ["expiry", "到期"],
  ["price", "价格"],
] as const

export type SortKey = (typeof SORTS)[number][0]

export const isSortKey = (v: unknown): v is SortKey => SORTS.some(([key]) => key === v)

const RANK: Record<Exclude<SortKey, "default" | "name" | "ping">, (n: Node) => number | null> = {
  cpu: (n) => n.metrics?.cpu ?? null,
  mem: (n) => (n.metrics ? percent(n.metrics.mem_used, n.metrics.mem_total) : null),
  disk: (n) => (n.metrics ? percent(n.metrics.disk_used, n.metrics.disk_total) : null),
  traffic: (n) => {
    const used = typeof n.month_used === "number" ? n.month_used : n.month_rx + n.month_tx
    return n.traffic_limit > 0 ? 1e6 + percent(used, n.traffic_limit) : used / 2 ** 50
  },
  speed: (n) => (n.metrics ? n.metrics.net_rx + n.metrics.net_tx : null),
  expiry: (n) => {
    const days = n.expires_in !== undefined ? n.expires_in : daysUntil(n.expires_at)
    return days === null ? null : -days
  },
  price: (n) => monthly(n),
}

const collator = new Intl.Collator("zh-CN", { numeric: true, sensitivity: "base" })

/** The operator's order: `sort`, then stable id tie-breaker. */
const byDefault = (a: Node, b: Node) => a.sort - b.sort || collator.compare(a.id, b.id)

export function sortNodes(nodes: Node[], key: SortKey, ping?: ReadonlyMap<string, number | null>): Node[] {
  if (key === "default") return [...nodes].sort(byDefault)
  if (key === "name") return [...nodes].sort((a, b) => collator.compare(a.name, b.name) || byDefault(a, b))
  const rank =
    key === "ping"
      ? (n: Node) => {
          const ms = ping?.get(n.id)
          if (ms === undefined || ms === null) return null
          return Number.isFinite(ms) ? -ms : -1e9
        }
      : RANK[key]
  return nodes
    .map((node) => ({ node, value: rank(node) }))
    .sort((a, b) =>
      a.value === null || b.value === null
        ? Number(a.value === null) - Number(b.value === null) || byDefault(a.node, b.node)
        : b.value - a.value || byDefault(a.node, b.node),
    )
    .map((entry) => entry.node)
}

export function searchNodes(nodes: Node[], query: string): Node[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return nodes
  return nodes.filter((n) => {
    const text = [
      n.name, n.group, n.country, n.country && countryName(n.country), n.os, n.arch, n.virt, n.public_remark,
      n.remark, n.hostname, n.ip, ...(n.routes ?? []).map((r) => r.value),
    ].filter(Boolean).join("\n").toLowerCase()
    return words.every((word) => text.includes(word))
  })
}

export type Filters = { group: string | null; region: string | null; query: string; sort: SortKey; status: Status | null }

export const NO_FILTERS: Filters = { group: null, region: null, query: "", sort: "default", status: null }

export const STATUSES = [
  ["offline", "离线"],
  ["traffic", "流量预警"],
  ["expiring", "即将到期"],
  ["private", "隐藏"],
] as const
export type Status = (typeof STATUSES)[number][0]

export const TRAFFIC_WARN = 80
const EXPIRY_WARN = 7

export function hasStatus(n: Node, status: Status): boolean {
  switch (status) {
    case "offline":
      return !n.online && (n.cpu_cores > 0 || n.mem_total > 0)
    case "traffic": {
      if (!(n.traffic_limit > 0)) return false
      const used = typeof n.month_used === "number" ? n.month_used : n.month_rx + n.month_tx
      return percent(used, n.traffic_limit) >= TRAFFIC_WARN
    }
    case "expiring": {
      const days = n.expires_in !== undefined ? n.expires_in : daysUntil(n.expires_at)
      return days !== null && days <= EXPIRY_WARN
    }
    case "private":
      return n.public === false
  }
}

export function narrow(nodes: Node[], filters: Filters, ping?: ReadonlyMap<string, number | null>) {
  const groups = [...new Set(nodes.map((n) => n.group ?? "").filter(Boolean))]
  const ungrouped = nodes.filter((n) => !n.group).length
  const group =
    filters.group === null || (filters.group === "" ? ungrouped > 0 : groups.includes(filters.group))
      ? filters.group
      : null
  const inGroup = group === null ? nodes : nodes.filter((n) => (n.group ?? "") === group)
  const inCountry = (n: Node, code: string) => (n.country ?? "").toUpperCase() === code
  const region = filters.region !== null && inGroup.some((n) => inCountry(n, filters.region!)) ? filters.region : null
  const inRegion = region === null ? inGroup : inGroup.filter((n) => inCountry(n, region))
  const status = filters.status
  const inStatus = status === null ? inRegion : inRegion.filter((n) => hasStatus(n, status))
  const shown = sortNodes(searchNodes(inStatus, filters.query), filters.sort, ping)
  const counts = Object.fromEntries(STATUSES.map(([key]) => [key, inRegion.filter((n) => hasStatus(n, key)).length])) as Record<Status, number>
  return { groups, ungrouped, group, region, inGroup, shown, counts }
}
