// 探查 ATTR 记录（位号）与 POUR/POURED 记录（铺铜连通）
import { readFileSync } from 'node:fs'
import { parseRecord, splitSections } from '../src/format/epcb2.js'

const f = 'F:/GPT-goal/WORDO_4L_LOWCOST_FINAL_20261122/source/PCB_WORDO_4L_LOWCOST_FINAL.epcb2'
const records = []
for (const line of readFileSync(f, 'utf8').split('\n')) {
  const r = parseRecord(line)
  if (r !== null) records.push(r)
}
const pcb = splitSections(records).find((s) => s.docType === 'PCB')
const recs = pcb.records.filter((r) => !r.tombstone)

// ATTR
const attrs = recs.filter((r) => r.type === 'ATTR')
console.log('ATTR 记录:', attrs.length)
const keys = new Map()
for (const r of attrs) keys.set(String(r.body?.key ?? '?'), (keys.get(String(r.body?.key ?? '?')) ?? 0) + 1)
console.log('ATTR key 分布:', [...keys.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, n]) => `${k}:${n}`).join(' '))
const des = attrs.filter((r) => r.body?.key === 'Designator')
console.log('\nDesignator ATTR 样例:')
for (const r of des.slice(0, 3)) console.log('  ', JSON.stringify(r.body).slice(0, 220))
console.log('Designator ATTR 数:', des.length)

// POUR / POURED
for (const t of ['POUR', 'POURED']) {
  const list = recs.filter((r) => r.type === t)
  console.log(`\n=== ${t} (${list.length}) ===`)
  for (const r of list.slice(0, 2)) {
    const b = r.body ?? {}
    console.log('  net=' + b.netName, 'layer=' + b.layerId, 'name=' + b.name, 'keys=' + Object.keys(b).join(','))
    for (const k of Object.keys(b)) {
      const v = b[k]
      if (Array.isArray(v)) console.log(`    ${k}: 数组 len=${v.length} 头=${JSON.stringify(v.slice(0, 8))}`)
    }
  }
}
