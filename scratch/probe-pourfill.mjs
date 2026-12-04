// 验证 POURED.pourFill 的单位与含义（是否为实际铜皮多边形）
import { readFileSync } from 'node:fs'
import { parseRecord, pcbRecords } from '../src/format/epcb2.js'

const recs = []
for (const line of readFileSync('F:/GPT-goal/WORDO_4L_LOWCOST_FINAL_20261122/source/PCB_WORDO_4L_LOWCOST_FINAL.epcb2', 'utf8').split('\n')) {
  const r = parseRecord(line)
  if (r) recs.push(r)
}
const pcb = pcbRecords(recs)

const poured = pcb.filter((r) => r.type === 'POURED')
console.log('POURED 总数:', poured.length)
const withFill = poured.filter((r) => Array.isArray(r.body?.pourFill) && r.body.pourFill.length > 0)
console.log('有 pourFill 的:', withFill.length)

for (const r of withFill) {
  const fills = r.body.pourFill
  console.log(`\n--- POURED ${r.id} · ${fills.length} 个多边形 ---`)
  for (const [i, f] of fills.entries()) {
    const path = f.path
    const inner = Array.isArray(path) && Array.isArray(path[0]) ? path[0] : path
    if (!Array.isArray(inner)) { console.log('  非数组 path:', typeof path); continue }
    const nums = inner.filter((v) => typeof v === 'number')
    const xs = []; const ys = []
    for (let k = 0; k + 1 < nums.length; k += 2) { xs.push(nums[k]); ys.push(nums[k + 1]) }
    if (xs.length === 0) continue
    console.log(`  [${i}] id=${f.id} fill=${f.fill} stroke=${f.strokeWidth} 点数=${xs.length}`)
    console.log(`      x: ${Math.min(...xs).toFixed(2)} ~ ${Math.max(...xs).toFixed(2)} | y: ${Math.min(...ys).toFixed(2)} ~ ${Math.max(...ys).toFixed(2)}`)
    // 若单位是 10mil：×10 得到 mil
    console.log(`      若 ×10 → mil: x ${(Math.min(...xs) * 10).toFixed(0)}~${(Math.max(...xs) * 10).toFixed(0)} y ${(Math.min(...ys) * 10).toFixed(0)}~${(Math.max(...ys) * 10).toFixed(0)}`)
  }
}

// 板框范围（mil）
const outline = pcb.filter((r) => r.type === 'POLY' && r.body && Number(r.body.layerId) === 11)
for (const o of outline) {
  const p = o.body.path
  const nums = p.filter((v) => typeof v === 'number')
  const xs = []; const ys = []
  for (let k = 0; k + 1 < nums.length; k += 2) { xs.push(nums[k]); ys.push(nums[k + 1]) }
  console.log(`\n板框(mil): x ${Math.min(...xs).toFixed(0)}~${Math.max(...xs).toFixed(0)} y ${Math.min(...ys).toFixed(0)}~${Math.max(...ys).toFixed(0)}`)
}

// POUR 的 keepIsland
console.log('\n=== POUR keepIsland / pourType ===')
for (const r of pcb.filter((x) => x.type === 'POUR')) {
  console.log(`  ${r.body.name} net=${r.body.netName} layer=${r.body.layerId} keepIsland=${JSON.stringify(r.body.keepIsland)} pourType=${JSON.stringify(r.body.pourType)} order=${r.body.order}`)
}
