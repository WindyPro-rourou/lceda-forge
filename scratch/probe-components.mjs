// 验证：三角形是同一铜皮的三角剖分（共享顶点）→ 用连通分量判定孤铜
import { readFileSync } from 'node:fs'
import { parseRecord, pcbRecords } from '../src/format/epcb2.js'
import { parsePourFills } from '../src/checks/island.js'

const recs = []
for (const line of readFileSync('F:/GPT-goal/USB_LIGHT_SENSOR_DELIVERY/source/USB_5V光控小夜灯_前置工程/pcb/PCB_USB_LIGHT_NIGHT.epcb2', 'utf8').split('\n')) {
  const r = parseRecord(line)
  if (r) recs.push(r)
}
const pcb = pcbRecords(recs)
const poured = pcb.filter((r) => r.type === 'POURED' && r.body)

// 并查集：按共享顶点合并三角形
class DSU {
  constructor() { this.p = new Map() }
  find(k) { if (!this.p.has(k)) this.p.set(k, k); let r = k; while (this.p.get(r) !== r) r = this.p.get(r); let c = k; while (c !== r) { const n = this.p.get(c); this.p.set(c, r); c = n } return r }
  union(a, b) { const ra = this.find(a), rb = this.find(b); if (ra !== rb) this.p.set(ra, rb) }
  groups() { const m = new Map(); for (const k of this.p.keys()) { const r = this.find(k); if (!m.has(r)) m.set(r, []); m.get(r).push(k) } return [...m.values()] }
}

function analyze(name, recs) {
  const poured = recs.filter((r) => r.type === 'POURED' && r.body)
  console.log(`\n=== ${name} ===`)
  for (const r of poured) {
    const fills = parsePourFills(r.body).filter((f) => f.fill && !f.degenerate)
    if (fills.length === 0) continue
    const dsu = new DSU()
    const keyOf = (p) => `${Math.round(p[0] * 10)}:${Math.round(p[1] * 10)}`
    for (const f of fills) {
      const keys = f.pts.map(keyOf)
      for (let i = 1; i < keys.length; i++) dsu.union(keys[0], keys[i])
    }
    // 每个多边形归属哪个组
    const groupOf = new Map()
    for (const f of fills) groupOf.set(f.id, dsu.find(keyOf(f.pts[0])))
    const comps = new Map()
    for (const f of fills) {
      const g = groupOf.get(f.id)
      if (!comps.has(g)) comps.set(g, { polys: 0, area: 0, pts: 0 })
      const c = comps.get(g)
      c.polys += 1; c.area += f.areaMm2; c.pts += f.pts.length
    }
    const list = [...comps.values()].sort((a, b) => a.area - b.area)
    console.log(`  POURED ${r.id}: ${fills.length} 个三角形 → ${list.length} 个连通分量`)
    console.log(`    最小 5 个分量:`, list.slice(0, 5).map((c) => `${c.area.toFixed(4)}mm²(${c.polys}面)`).join(' '))
    console.log(`    最大 3 个分量:`, list.slice(-3).map((c) => `${c.area.toFixed(2)}mm²(${c.polys}面)`).join(' '))
    const small = list.filter((c) => c.area < 1)
    console.log(`    小于 1mm² 的分量: ${small.length} 个`)
  }
}

analyze('USB 灯', recs)

const recs2 = []
for (const line of readFileSync('F:/GPT-goal/WORDO_4L_LOWCOST_FINAL_20261122/source/PCB_WORDO_4L_LOWCOST_FINAL.epcb2', 'utf8').split('\n')) {
  const r = parseRecord(line)
  if (r) recs2.push(r)
}
analyze('WORDO 4L', recs2)
