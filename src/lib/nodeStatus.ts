import { remaining } from "./cost.ts"
import type { Node } from "./api.ts"
import { daysUntil } from "./format.ts"

export function monthUsage(node: Node): number {
  if (typeof node.month_used === "number") return node.month_used
  const { month_rx: rx, month_tx: tx } = node
  switch (node.traffic_mode) {
    case "up":
      return tx
    case "down":
      return rx
    case "max":
      return Math.max(rx, tx)
    default:
      return rx + tx
  }
}

export function showsTraffic(node: Node) {
  return node.sysConfig?.show_tf !== false
}

export function deployed(node: Node) {
  return node.cpu_cores > 0 || node.mem_total > 0 || node.disk_total > 0
}

export function daysLeft(node: Node): number | null {
  return node.expires_in !== undefined ? node.expires_in : daysUntil(node.expires_at)
}

export function hasVisibleBilling(node: Node) {
  return node.price > 0 && (node.sysConfig?.show_price !== false || visibleRemaining(node) !== null)
}

// Authorization belongs to the node's own site, never to the aggregate view.
export function visibleRemaining(node: Node, days = daysLeft(node)): number | null {
  if (node.siteConfig?.authorization !== true &&
      (node.sysConfig?.show_price === false || node.sysConfig?.show_expire === false)) return null
  return remaining(node, days)
}
