// 分析真实 .epcb2 的 LAYER 记录结构（为什么算出 262 层）
import { readFileSync } from 'node:fs'
import { parseRecord } from '../src/format/epcb2.js'

const f = 'F:/GPT-goal/WORDO_4L_LOWCOST_FINAL_20261122/source/PCB_WORDO_4L_LOWCOST_FINAL.epcb2'
const lines = readFileSync(f, 'utf8').split('\n')
const layers = []
for (const line of lines) {
  const r = parseRecord(line)
  if (r === null || r.type !== 'LAYER') continue
  layers.push(r)
}
console.log('LAYER 记录数:', layers.length)
console.log('墓碑:', layers.filter((r) => r.tombstone).length, '| 实体:', layers.filter((r) => !r.tombstone).length)

// 字段分布
const keys = new Map()
for (const r of layers) {
  if (r.body === null) continue
  for (const k of Object.keys(r.body)) keys.set(k, (keys.get(k) ?? 0) + 1)
}
console.log('\n字段频次:')
for (const [k, n] of [...keys.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15)) console.log(`  ${k}: ${n}`)

const byLayerId = new Map()
for (const r of layers) {
  if (r.body === null) continue
  const id = r.body.layerId
  if (!byLayerId.has(id)) byLayerId.set(id, [])
  byLayerId.get(id).push(r)
}
console.log('\n不同 layerId 数:', byLayerId.size)
console.log('layerId 样例（前 30）:', [...byLayerId.keys()].slice(0, 30).join(', '))
console.log('\n前 5 条实体 LAYER 记录:')
for (const r of layers.filter((x) => !x.tombstone).slice(0, 5)) {
  console.log('  id=' + r.id.slice(0, 30), '|', JSON.stringify(r.body).slice(0, 160))
}
// 看最高 ticket 的那些（最终状态）
const sorted = layers.filter((x) => !x.tombstone).sort((a, b) => (b.ticket ?? 0) - (a.ticket ?? 0))
console.log('\nticket 最高的 5 条:')
for (const r of sorted.slice(0, 5)) console.log('  ticket=' + r.ticket, '|', JSON.stringify(r.body).slice(0, 160))
