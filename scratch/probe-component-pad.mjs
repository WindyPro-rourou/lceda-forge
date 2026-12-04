// 探查 .epcb2 里 COMPONENT / PAD / PRIMITIVE 记录，为 courtyard 检查做准备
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
console.log('PCB 实体记录:', recs.length)

const byType = new Map()
for (const r of recs) byType.set(r.type, (byType.get(r.type) ?? 0) + 1)
console.log('\n类型分布:')
for (const [t, n] of [...byType.entries()].sort((a, b) => b[1] - a[1]).slice(0, 20)) console.log(`  ${t}: ${n}`)

for (const type of ['COMPONENT', 'PAD', 'PRIMITIVE', 'VIA', 'LINE', 'POUR', 'POURED', 'NET']) {
  const sample = recs.filter((r) => r.type === type).slice(0, 2)
  console.log(`\n=== ${type} 样例 ===`)
  for (const r of sample) {
    console.log('  id=' + String(r.id).slice(0, 40))
    console.log('  body=' + JSON.stringify(r.body).slice(0, 420))
  }
}
