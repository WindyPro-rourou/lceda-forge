// 核实 0.079mm² 孤铜是否真实存在（WORDO 4L，DRC 全绿已量产）
import { readFileSync } from 'node:fs'
import { parseRecord, pcbRecords } from '../src/format/epcb2.js'
import { parsePourFills, copperComponents } from '../src/checks/island.js'

const recs = []
for (const line of readFileSync('F:/GPT-goal/WORDO_4L_LOWCOST_FINAL_20261122/source/PCB_WORDO_4L_LOWCOST_FINAL.epcb2', 'utf8').split('\n')) {
  const r = parseRecord(line)
  if (r) recs.push(r)
}
const pcb = pcbRecords(recs)

// 该孤铜所在的 POURED
const poured = pcb.filter((r) => r.type === 'POURED' && r.body)
for (const r of poured) {
  const faces = parsePourFills(r.body).filter((f) => f.fill && !f.degenerate)
  if (faces.length === 0) continue
  const comps = copperComponents(faces)
  const small = comps.filter((c) => c.areaMm2 < 1)
  if (small.length === 0) continue
  console.log(`\n=== POURED ${r.id} ===`)
  console.log('  分量数:', comps.length, '| 小于 1mm²:', small.length)
  for (const c of small) {
    console.log(`  孤铜 ${c.areaMm2}mm² · ${c.polys} 面 · ${c.vertices} 顶点 · ids=${c.ids.slice(0, 3).join(',')}`)
    // 找到对应的三角形看坐标
    for (const id of c.ids.slice(0, 2)) {
      const f = faces.find((x) => x.id === id)
      if (f) console.log(`    ${id}: pts=${JSON.stringify(f.pts.map((p) => [Math.round(p[0]), Math.round(p[1])]))} area=${f.areaMm2}mm²`)
    }
  }
  // 主铜皮有多大
  const main = comps[comps.length - 1]
  console.log(`  主铜皮: ${main.areaMm2}mm² · ${main.polys} 面 · ${main.vertices} 顶点`)
}

// 这个孤铜在哪个网络/层？POURED 记录本身没有 netName，需找对应的 POUR
console.log('\n=== POUR 列表 ===')
for (const r of pcb.filter((x) => x.type === 'POUR')) {
  console.log(`  id=${r.id} name=${r.body.name} net=${r.body.netName} layer=${r.body.layerId} keepIsland=${JSON.stringify(r.body.keepIsland)} pourType=${JSON.stringify(r.body.pourType)}`)
}

// POURED 的 id 与 POUR 的 id 关联？
console.log('\n=== POURED id ===')
for (const r of poured) console.log('  ', String(r.id))
