// 查 RULE 记录里线宽规则的确切结构
import { readFileSync } from 'node:fs'
import { parseRecord, pcbRecords } from '../src/format/epcb2.js'

const recs = []
for (const line of readFileSync('F:/GPT-goal/WORDO_4L_LOWCOST_FINAL_20261122/source/PCB_WORDO_4L_LOWCOST_FINAL.epcb2', 'utf8').split('\n')) {
  const r = parseRecord(line)
  if (r) recs.push(r)
}
const pcb = pcbRecords(recs)
const rules = pcb.filter((r) => r.type === 'RULE')
console.log('RULE 记录数:', rules.length)

for (const r of rules) {
  const rc = r.body?.ruleContext ?? {}
  const keys = Object.keys(rc)
  // 找含线宽信息的规则
  if (keys.includes('track') || keys.includes('trackPhysics')) {
    console.log(`\nid=${r.id}  unit=${rc.unit}`)
    console.log('  ruleContext 键:', keys.join(','))
    console.log('  完整 JSON:', JSON.stringify(rc).slice(0, 500))
  }
}

console.log('\n=== 所有 RULE 的 ruleContext 键 ===')
for (const r of rules) {
  const rc = r.body?.ruleContext ?? {}
  console.log(`  ${String(r.id).padEnd(46)} ${Object.keys(rc).join(',')}`)
}
