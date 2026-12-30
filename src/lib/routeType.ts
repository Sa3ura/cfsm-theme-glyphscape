import type { PingKey, PingNameKey, PingNames } from '@/types/cfsm'
import { t, tk } from './i18n'

export type RouteKey = 'ct' | 'cu' | 'cm'
export type RouteField = 'route_ct' | 'route_cu' | 'route_cm'
export type RouteTier = 'premium' | 'optimized' | 'standard' | 'default'

/** A carrier's return route (node → China). */
export interface RouteEntry {
  key: RouteKey
  field: RouteField
  label: string
  value: string
  tier: RouteTier
}

type PingLabelConfig = Partial<Record<`${PingNameKey}_name`, string>>
export type RouteLabelConfig = PingLabelConfig & Partial<Record<RouteKey, string>>

const ROUTE_LIMIT = 32
const PREMIUM_RE = /CN2\s*GIA|\bGIA\b|9929|CMIN2|AS4809|AS9929|AS58807|CTGNet|IEPL|IPLC/i
const OPTIMIZED_RE = /CN2\s*GT|\bCN2\b|4837|\bCMI\b|\bCUG\b|AS4837|AS58453|\bBGP\b/i
const STANDARD_RE = /\b163\b|AS4134|普通|绕路|\bNTT\b|\bHE\b|Cogent/i

/** Strip control chars and angle brackets, collapse whitespace, trim, and cap at 32 characters. */
export function normalizeRouteLabel(value: unknown): string {
  if (value === null || value === undefined || value === false) return ''
  const cleaned = String(value)
    .replace(/[\u0000-\u001f\u007f<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (!cleaned) return ''
  return Array.from(cleaned).slice(0, ROUTE_LIMIT).join('').trim()
}

/** Classify normalized route label into tier for badge styling. */
export function getRouteTier(label: unknown): RouteTier {
  const normalized = normalizeRouteLabel(label)
  if (!normalized) return 'default'
  if (PREMIUM_RE.test(normalized)) return 'premium'
  if (OPTIMIZED_RE.test(normalized)) return 'optimized'
  if (STANDARD_RE.test(normalized)) return 'standard'
  return 'default'
}

const ROUTE_DEFS: ReadonlyArray<{
  key: RouteKey
  field: RouteField
}> = [
  { key: 'ct', field: 'route_ct' },
  { key: 'cu', field: 'route_cu' },
  { key: 'cm', field: 'route_cm' },
]

// The names the admin panel stores by default (upstream seeds custom_*_name with
// 电信 / 联通 / 移动), in either script. A site still on these gets the UI
// language's name for the carrier (CT / CU / CM outside Simplified Chinese);
// a name the operator typed is shown as typed.
const DEFAULT_CARRIER_NAMES: Record<RouteKey, { key: string; seeded: readonly string[] }> = {
  ct: { key: tk('电信'), seeded: ['电信', '電信'] },
  cu: { key: tk('联通'), seeded: ['联通', '聯通'] },
  cm: { key: tk('移动'), seeded: ['移动', '移動'] },
}

/** A carrier's display name: the configured one, unless it is missing or still the seeded default. */
export function carrierName(key: RouteKey, configured?: unknown): string {
  const name = normalizeRouteLabel(configured)
  const def = DEFAULT_CARRIER_NAMES[key]
  return !name || def.seeded.includes(name) ? t(def.key) : name
}

/** Only site defaults are translated. A server override is always a literal label. */
export function resolvePingName(
  key: PingKey,
  config?: PingLabelConfig | null,
  names?: PingNames | null,
) {
  const field: PingNameKey = key === 'ct' || key === 'cu' || key === 'cm' || key === 'bd' ? `custom_${key}` : key
  const configured = String(config?.[`${field}_name`] ?? '').trim()
  let globalName: string
  if (key === 'ct' || key === 'cu' || key === 'cm') {
    globalName = carrierName(key, configured)
  } else if (key === 'bd') {
    globalName = configured || 'BGP'
  } else {
    const n = Number(key.slice(-1))
    globalName = !configured || configured === `Node ${n}` ? t('节点 {n}', { n }) : configured
  }
  const local = names?.[field]
  const override = typeof local === 'string' ? Array.from(local.trim()).slice(0, 32).join('').trim() : ''
  return { globalName, name: override || globalName }
}

/**
 * The short form of a route for tight spots (the 2 × 2 latency grid): drops the
 * `CN2` before GIA/GT and the `AS` before an AS number, so `CN2 GIA` reads `GIA`
 * and `AS4837` reads `4837`. The tier colour still tells the class apart.
 */
export function shortRouteLabel(value: string): string {
  const short = value
    .replace(/\bCN2[\s-]*(?=GIA\b|GT\b)/gi, '')
    .replace(/\bAS(?=\d{4,})/gi, '')
    .trim()
  return short || value
}

export function extractServerRoutes(
  server: {
    ping_names?: PingNames | null
    route_ct?: unknown
    route_cu?: unknown
    route_cm?: unknown
    route_go_ct?: unknown
    route_go_cu?: unknown
    route_go_cm?: unknown
    route_go_meta?: unknown
    sysConfig?: { custom_ct_name?: string; custom_cu_name?: string; custom_cm_name?: string }
  } | null | undefined,
  labels?: RouteLabelConfig | null,
): RouteEntry[] {
  if (!server) return []
  const routes: RouteEntry[] = []
  for (const def of ROUTE_DEFS) {
    const back = normalizeRouteLabel(server[def.field])
    if (!back) continue
    const field = `custom_${def.key}_name` as const
    const configured = normalizeRouteLabel(labels?.[def.key]) ||
      normalizeRouteLabel(labels?.[field]) || server.sysConfig?.[field]
    const { name: label } = resolvePingName(def.key, { [field]: configured }, server.ping_names)
    routes.push({
      key: def.key,
      field: def.field,
      label,
      value: back,
      tier: getRouteTier(back),
    })
  }
  return routes
}
