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

export interface RouteLabelConfig {
  ct?: string
  cu?: string
  cm?: string
  custom_ct_name?: string
  custom_cu_name?: string
  custom_cm_name?: string
}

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
  customKey: 'custom_ct_name' | 'custom_cu_name' | 'custom_cm_name'
}> = [
  { key: 'ct', field: 'route_ct', customKey: 'custom_ct_name' },
  { key: 'cu', field: 'route_cu', customKey: 'custom_cu_name' },
  { key: 'cm', field: 'route_cm', customKey: 'custom_cm_name' },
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
    const label = carrierName(
      def.key,
      normalizeRouteLabel(labels?.[def.key]) ||
        normalizeRouteLabel(labels?.[def.customKey]) ||
        normalizeRouteLabel(server.sysConfig?.[def.customKey]),
    )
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
