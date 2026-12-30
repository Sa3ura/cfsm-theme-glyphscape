import type { Node } from "./api.ts"
import { HOT, TRAFFIC_WARN } from "./filter.ts"
import { bytes, FOREVER, pair, pct, percent } from "./format.ts"
import { t } from "./i18n.ts"
import { monthUsage, showsTraffic } from "./nodeStatus.ts"

export type Reading = {
  metric: "cpu" | "mem" | "disk" | "traffic" | "connections"
  label: string
  value: string
  total?: string
  pct: number | null
  hint?: string
  subtitle?: string
  tone?: "warn" | "hot"
}

/** Three significant digits without trailing zeroes keep totals in one column. */
const size = (n: number) => bytes(n).replace(/(\.\d*?)0+ /, (_, digits: string) => digits === "." ? " " : `${digits} `)

function row(metric: Reading["metric"], label: string, fill: number | null, total: string, hint: string, warn?: number): Reading {
  const value = fill === null ? "—" : pct(fill >= 999.5 ? ">999" : fill.toFixed(fill < 9.95 ? 1 : 0))
  const tone = fill === null ? undefined : fill >= HOT ? "hot" : warn !== undefined && fill >= warn ? "warn" : undefined
  return { metric, label, value, total, pct: fill, hint, tone }
}

function capacity(key: "mem" | "disk", label: string, used: number | undefined, total: number): Reading {
  if (!(total > 0)) return row(key, label, null, "", t("{name}：没有上报总量", { name: label }))
  const amount = used === undefined ? bytes(total) : pair(used, total)
  return row(key, label, used === undefined ? null : percent(used, total), size(total), `${label} ${amount}`)
}

export function readings(node: Node): Reading[] {
  // The adapter retains a snapshot after disconnect. Only plan and capacity
  // figures are current while offline, so the meters leave the live share blank.
  const m = node.online ? node.metrics : null
  const cpu = node.cpu_cores > 0 ? t("CPU {n} 核", { n: node.cpu_cores }) : "CPU"
  const load = m ? t("负载 {v}", { v: m.load.map((n) => n.toFixed(2)).join(" ") }) : ""
  const rows = [
    row("cpu", "CPU", m?.cpu ?? null, node.cpu_cores > 0 ? t("{n} 核", { n: node.cpu_cores }) : "", [cpu, load].filter(Boolean).join("\n")),
    capacity("mem", t("内存"), m?.mem_used, m?.mem_total || node.mem_total),
    capacity("disk", t("硬盘"), m?.disk_used, m?.disk_total || node.disk_total),
  ]
  if (!showsTraffic(node)) {
    rows.push({
      metric: "connections",
      label: t("连接"),
      value: m ? `${m.tcp} / ${m.udp}` : "—",
      pct: null,
      subtitle: m ? `${t("进程")} ${m.procs}` : undefined,
    })
  } else {
    const label = t("流量")
    const used = monthUsage(node)
    const limit = node.traffic_limit
    rows.push(limit > 0
      ? row("traffic", label, percent(used, limit), size(limit), `${t("本期流量")} ${pair(used, limit)}`, TRAFFIC_WARN)
      : {
        metric: "traffic", label, value: t("已用 {v}", { v: size(used) }), pct: null, subtitle: t(FOREVER),
        hint: `${t("本期流量")} ${bytes(used)} · ${t(FOREVER)}`,
      })
  }
  return rows
}
