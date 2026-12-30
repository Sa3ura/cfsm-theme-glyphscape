import type { Node } from "./api.ts"
import { HOT, hasStatus, sortNodes } from "./filter.ts"
import { pct, percent, sinceSeen, uptime } from "./format.ts"
import { daysLeft, monthUsage } from "./nodeStatus.ts"
import { t } from "./i18n.ts"

export type Trouble = { kind: "offline" | "traffic" | "expiring"; text: string; tone: "hot" | "warn" }

/**
 * What is wrong with a node, in words, the most pressing first: gone quiet, near
 * or past its traffic quota, near or past its expiry. The very states the list's
 * chips pick out (`hasStatus`), in the tones its card shows them in.
 */
export function trouble(n: Node): Trouble[] {
  const found: Trouble[] = []
  if (hasStatus(n, "offline")) {
    const gone = sinceSeen(n)
    found.push({ kind: "offline", text: gone >= 60 ? t("离线 {v}", { v: uptime(gone) }) : t("离线"), tone: "hot" })
  }
  if (hasStatus(n, "traffic")) {
    const used = percent(monthUsage(n), n.traffic_limit)
    found.push({ kind: "traffic", text: t("流量已用 {v}", { v: pct(Math.round(used)) }), tone: used >= HOT ? "hot" : "warn" })
  }
  if (hasStatus(n, "expiring")) {
    const days = daysLeft(n)!
    const text = days < 0 ? t("已过期 {n} 天", { n: -days }) : days === 0 ? t("今天到期") : t("{n} 天后到期", { n: days })
    found.push({ kind: "expiring", text, tone: days < 0 ? "hot" : "warn" })
  }
  return found
}

/** The nodes with something wrong, the worst first, and what it is. */
export function troubled(nodes: Node[]): { node: Node; found: Trouble[] }[] {
  const rank = (node: Node, found: Trouble[]) => (hasStatus(node, "offline") ? 2 : found.some((t) => t.tone === "hot") ? 1 : 0)
  return nodes
    .map((node) => ({ node, found: trouble(node) }))
    .filter((t) => t.found.length)
    .sort((a, b) => rank(b.node, b.found) - rank(a.node, a.found))
}

/**
 * `troubled` for the head of the page: alike ones in the operator's order, whatever
 * the list is sorted by. By CPU, the names changed places every two seconds, under
 * the pointer.
 */
export const headlines = (nodes: Node[]) => troubled(sortNodes(nodes, "default"))
