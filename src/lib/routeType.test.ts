import { describe, expect, it } from 'vitest'
import { extractServerRoutes, getRouteTier, normalizeRouteLabel } from './routeType'

describe('routeType utility', () => {
  it('normalizes labels by stripping control chars and angle brackets, collapsing whitespace, and capping at 32 chars', () => {
    expect(normalizeRouteLabel(undefined)).toBe('')
    expect(normalizeRouteLabel(null)).toBe('')
    expect(normalizeRouteLabel('')).toBe('')
    expect(normalizeRouteLabel('  <CN2\t\n GIA>\u0007  ')).toBe('CN2 GIA')
    expect(normalizeRouteLabel('A'.repeat(40))).toBe('A'.repeat(32))
  })

  it('classifies route tiers in strict precedence order', () => {
    expect(getRouteTier('CN2 GIA')).toBe('premium')
    expect(getRouteTier('gia')).toBe('premium')
    expect(getRouteTier('AS9929')).toBe('premium')
    expect(getRouteTier('CMIN2')).toBe('premium')
    expect(getRouteTier('IEPL 专线')).toBe('premium')
    expect(getRouteTier('CTGNet')).toBe('premium')

    expect(getRouteTier('CN2 GT')).toBe('optimized')
    expect(getRouteTier('CN2')).toBe('optimized')
    expect(getRouteTier('4837')).toBe('optimized')
    expect(getRouteTier('CMI')).toBe('optimized')
    expect(getRouteTier('BGP')).toBe('optimized')

    expect(getRouteTier('163')).toBe('standard')
    expect(getRouteTier('AS4134 普通线路')).toBe('standard')
    expect(getRouteTier('NTT 绕路')).toBe('standard')
    expect(getRouteTier('Cogent')).toBe('standard')

    expect(getRouteTier('自定义线路')).toBe('default')
    expect(getRouteTier('')).toBe('default')
  })

  it('extracts only non-empty routes using custom carrier labels with fallbacks', () => {
    expect(extractServerRoutes({ route_ct: '', route_cu: '   ', route_cm: undefined })).toEqual([])

    const routes = extractServerRoutes(
      {
        route_ct: 'CN2 GIA',
        route_cu: '4837',
        route_cm: '<\u0000>',
      },
      { custom_ct_name: '电信专线', custom_cu_name: '联通', custom_cm_name: '移动' },
    )
    expect(routes).toEqual([
      { key: 'ct', field: 'route_ct', label: '电信专线', value: 'CN2 GIA', tier: 'premium' },
      { key: 'cu', field: 'route_cu', label: '联通', value: '4837', tier: 'optimized' },
    ])

    const fallbackRoutes = extractServerRoutes(
      {
        route_ct: 'CN2 GIA',
        route_cu: '9929',
        sysConfig: { custom_ct_name: '电信回落', custom_cu_name: '' },
      },
      { ct: '', custom_ct_name: '', custom_cu_name: '' },
    )
    expect(fallbackRoutes.map((r) => [r.key, r.label])).toEqual([
      ['ct', '电信回落'],
      ['cu', '联通'],
    ])
  })

  it('uses only return routes for labels and tiers and omits outbound-only carriers', () => {
    const routes = extractServerRoutes({
      route_ct: 'CN2 GIA',
      route_go_ct: '163',
      route_cu: '9929',
      route_go_cu: '9929',
      route_go_cm: 'CMI',
      route_go_meta: JSON.stringify({ ct: { route: '163', city: 'Shanghai', asn: 4134 } }),
    })
    expect(routes.map((r) => [r.key, r.value, r.tier])).toEqual([
      ['ct', 'CN2 GIA', 'premium'],
      ['cu', '9929', 'premium'],
    ])
    expect(extractServerRoutes({ route_go_ct: '163' })).toEqual([])

    // Older hubs send no outbound fields; a malformed meta is ignored.
    expect(extractServerRoutes({ route_ct: 'CN2 GT', route_go_meta: '{oops' })).toEqual([
      { key: 'ct', field: 'route_ct', label: '电信', value: 'CN2 GT', tier: 'optimized' },
    ])
  })
})
