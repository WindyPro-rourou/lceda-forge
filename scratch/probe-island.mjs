// 探查孤铜检测的数据可行性：POURED / POUR / REGION 记录结构
import { readFileSync } from 'node:fs'
import { parseRecord, pcbRecords } from '../src/format/epcb2.js'

const recs = []
for (const line of readFileSync('F:/GPT-goal/WORDO_4L_LOWCOST_FINAL_20261122/source/PCB_WORDO_4L_LOWCOST_FINAL.epcb2', 'utf8').split('\n')) {
  const r = parseRecord(line)
  if (r) recs.push(r)
}
const pcb = pcbRecords(recs)

for (const t of ['POURED', 'REGION', 'POUR', 'PRIMITIVE']) {
  const list = pcb.filter((r) => r.type === t)
  console.log(`\n=== ${t} (${list.length}) ===`)
  for (const r of list.slice(0, 3)) {
    const b = r.body ?? {}
    console.log('  id=' + String(r.id).slice(0, 60))
    console.log('  keys=' + Object.keys(b).join(','))
    for (const [k, v] of Object.entries(b)) {
      if (Array.isArray(v)) console.log(`    ${k}: 数组 len=${v.length} 头=${JSON.stringify(v.slice(0, 3)).slice(0, 200)}`)
      else if (typeof v === 'object' && v !== null) console.log(`    ${k}: 对象 ${JSON.stringify(v).slice(0, 200)}`)
      else console.log(`    ${k}: ${JSON.stringify(v)}`)
    }
  }
}

// POURED 的 pourFill 是什么
const poured = pcb.filter((r) => r.type === 'POURED')
console.log('\n=== POURED pourFill 详情 ===')
for (const r of poured.slice(0, 2)) {
  const pf = r.body?.pourFill
  console.log('  pourFill 类型:', Array.isArray(pf) ? `数组 len=${pf.length}` : typeof pf)
  if (Array.isArray(pf) && pf.length > 0) {
    console.log('  第一项:', JSON.stringify(pf[0]).slice(0, 400))
  }
  console.log('  全部字段:', JSON.stringify(r.body).slice(0, 300))
}

// PRIMITIVE（可能是铺铜的实际铜皮）
const prims = pcb.filter((r) => r.type === 'PRIMITIVE')
console.log('\n=== PRIMITIVE (前 3) ===')
for (const r of prims.slice(0, 3)) console.log('  ', JSON.stringify(r.body).slice(0, 300))
