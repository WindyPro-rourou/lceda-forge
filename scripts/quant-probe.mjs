// 测试量化精度对连通分量的影响
import { readFileSync } from 'node:fs'
import { parseRecord, pcbRecords } from '../src/format/epcb2.js'
import { parsePourFills, copperComponents } from '../src/checks/island.js'

const recs = []
for (const line of readFileSync('F:/GPT-goal/WORDO_4L_LOWCOST_FINAL_20261122/source/PCB_WORDO_4L_LOWCOST_FINAL.epcb2', 'utf8').split('\n')) {
  const r = parseRecord(line)
  if (r) recs.push(r)
}
const pcb = pcbRecords(recs)
const poured = pcb.filter((r) => r.type === 'POURED' && r.body)
const all = []
for (const r of poured) all.push(...parsePourFills(r.body))
const faces = all.filter((f) => f.fill && !f.degenerate)
console.log('face 数:', faces.length)

for (const q of [1, 10, 100, 1000]) {
  const comps = copperComponents(faces, q)
  const total = comps.reduce((s, c) => s + c.areaMm2, 0)
  const small = comps.filter((c) => c.areaMm2 < 1).length
  const biggest = comps[comps.length - 1]
  console.log(`  quant=${String(q).padEnd(5)} 分量=${String(comps.length).padEnd(5)} 总面积=${total.toFixed(0).padEnd(8)} 小于1mm²=${String(small).padEnd(4)} 最大分量=${biggest.areaMm2.toFixed(0)}mm²(${biggest.polys}面)`)
}
