import { afterEach, describe, expect, it } from 'vitest'
import { availableProbes, buildNodeProbeLines } from '@/components/CardPing'
import type { HistoryMetricRow, PingNames, Server } from '@/types/cfsm'
import { getCfsmCarriers, mapHistoryToGlyphscape, serverToNode } from './cfsmAdapter'
import { mergeServerMetrics, preserveLiveLatencyWindow } from './cfsmWs'
import { setLang } from './i18n'
import { liveSample, withLive } from './liveHistory'

const site = Object.freeze({
  custom_ct_name: '湖南电信', custom_cu_name: '湖南联通', custom_cm_name: '湖南移动',
  custom_bd_name: 'BGP', node_1_name: '一', node_2_name: '二', node_3_name: '三', node_4_name: '四',
})
const names = Object.freeze({
  custom_ct: '广东电信', custom_cu: '广东联通', custom_cm: '广东移动', custom_bd: '广西电信',
  node_1: '入口', node_2: '落地', node_3: '北京移动', node_4: '上海电信',
})
function server(id: string, ping_names?: PingNames): Server {
  return {
    id, last_updated: Date.now(), timestamp: Date.now(), ping_names,
    ping_ct: 22, ping_cu: 32, ping_cm: 29, ping_bd: 1, loss_ct: 12,
    ping_node_1: 0, ping_node_2: null, ping_node_3: 11, ping_node_4: 12,
    route_ct: 'CTGNet', route_cu: '4837', route_cm: 'CMI',
  } as Server
}
const lines = (s: Server) => buildNodeProbeLines(serverToNode(s, site), '*')

describe('per-server ping names', () => {
  afterEach(() => setLang('zh'))

  it('keeps A, B and C independent, including routes and the shared probe picker', () => {
    const nodes = [server('A', names), server('B'), server('C', { custom_ct: '专线' })].map(s => serverToNode(s, site))
    const expected = [Object.values(names), Object.values(site), ['专线', ...Object.values(site).slice(1)]]
    nodes.forEach((node, i) => {
      expect(buildNodeProbeLines(node, '*').map(p => p.name)).toEqual(expected[i])
      expect(node.routes.map(r => r.label)).toEqual(expected[i].slice(0, 3))
    })
    expect(availableProbes(nodes).map(p => p.name)).toEqual(Object.values(site))
    expect(buildNodeProbeLines(nodes[0], '湖南联通,入口,ct').map(p => p.key)).toEqual(['cu', 'node_1', 'ct'])
    const other = serverToNode(server('A'), { custom_ct_name: '另一站点' })
    expect(buildNodeProbeLines(other, 'ct')[0].name).toBe('另一站点')
  })

  it('falls back on blank or absent overrides and translates only defaults', () => {
    const empty = { custom_ct: '  ', custom_cu: null, custom_cm: undefined, custom_bd: '', node_1: '\t' }
    expect(lines(server('C', empty)).map(p => p.name)).toEqual(Object.values(site))
    setLang('en')
    expect(getCfsmCarriers({ custom_ct_name: '电信' }, null)[0].name).toBe('CT')
    expect(getCfsmCarriers({}, { custom_ct: ' 电信 ', node_1: 'Node 1' })[0].name).toBe('电信')
    expect(getCfsmCarriers({}, { node_1: '😀'.repeat(33) })[4].name).toBe('😀'.repeat(32))
  })

  it('preserves IDs, losses, timeouts and routes when names collide', () => {
    const s = server('A', { ...names, custom_ct: '同名', custom_cu: '同名' })
    const node = serverToNode(s, site)
    const history = mapHistoryToGlyphscape([s as unknown as HistoryMetricRow], node)
    const sample = liveSample(node)!
    expect(Object.values(history.probes)).toEqual(lines(s).map(p => p.name))
    expect(sample.probes.map(p => p.name)).toEqual(Object.values(history.probes))
    expect(history.ping.map(p => p.task_id)).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
    expect(history.ping.map(p => p.latency)).toEqual([22, 32, 29, 1, 0, null, 11, 12])
    expect(history.loss?.[1]).toBe(12)
    expect(lines(s).slice(0, 2).map(p => p.route?.value)).toEqual(['CTGNet', '4837'])
    expect(lines({ ...s, ping_cu: false, loss_cu: false }).some(p => p.key === 'cu')).toBe(false)
  })

  it('keeps names across live metrics, replaces sparse REST maps and clears on a fresh list', () => {
    const s = server('A', names)
    const live = mergeServerMetrics(s, { ping_ct: 15 }, Date.now())
    expect(live.ping_names).toBe(names)
    const patch = mergeServerMetrics(live, { ping_names: { custom_ct: '更新' } }, Date.now())
    expect(patch.ping_names).toEqual({ ...names, custom_ct: '更新' })
    const detail = mergeServerMetrics(patch, { ping_names: { custom_cu: '保留' } })
    expect(lines(detail).slice(0, 3).map(p => p.name)).toEqual(['湖南电信', '保留', '湖南移动'])
    const fresh = preserveLiveLatencyWindow(detail, server('A'))
    expect(lines(fresh).map(p => p.name)).toEqual(Object.values(site))
    const history = mapHistoryToGlyphscape([], serverToNode(s, site))
    expect(withLive(history, [liveSample(serverToNode(fresh, site))!], 1).probes[1]).toBe('湖南电信')
  })
})
