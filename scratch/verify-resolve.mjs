// 验证「按 type+id 取最高 ticket + 丢弃墓碑」后能得到正确的层数/板框
import { readFileSync } from 'node:fs'
import { parseRecord } from '../src/format/epcb2.js'

const f = 'F:/GPT-goal/WORDO_4L_LOWCOST_FINAL_20261122/source/PCB_WORDO_4L_LOWCOST_FINAL.epcb2'
const lines = readFileSync(f, 'utf8').split('\n')

// 1) 分段
let inPcb = false
const pcb = []
for (const line of lines) {
  const r = parseRecord(line)
  if (r === null) continue
  if (r.type === 'DOCHEAD') { inPcb = r.body?.docType === 'PCB'; continue }
  if (inPcb) pcb.push(r)
}
console.log('PCB 段记录:', pcb.length)

// 2) 按 type+id 取最高 ticket
const latest = new Map()
for (const r of pcb) {
  const key = r.type + '\u0000' + r.id
  const cur = latest.get(key)
  if (cur === undefined || (r.ticket ?? 0) > (cur.ticket ?? 0)) latest.set(key, r)
}
const resolved = [...latest.values()]
console.log('去重后:', resolved.length)
console.log('其中墓碑:', resolved.filter((r) => r.tombstone).length)

// 3) 层
const layers = resolved.filter((r) => r.type === 'LAYER' && !r.tombstone)
const layerIds = new Map()
for (const r of layers) {
  let id = r.body?.layerId
  if (id === undefined) {
    // id 形如 ["LAYER", 1]
    try { const arr = JSON.parse(r.id); if (Array.isArray(arr) && arr[0] === 'LAYER') id = arr[1] } catch { /* ignore */ }
  }
  if (id === undefined || id === null) continue
  if (!layerIds.has(id)) layerIds.set(id, r.body?.layerName ?? r.body?.layerType ?? '')
}
console.log('\n去重后层数:', layerIds.size)
console.log('层清单:', [...layerIds.entries()].map(([id, n]) => `${id}:${n}`).join(' | '))

// 4) 板框
const polys = resolved.filter((r) => r.type === 'POLY' && !r.tombstone)
console.log('\nPOLY 实体:', polys.length)
for (const p of polys) console.log('  layerId=' + p.body?.layerId, 'path 长度=' + (Array.isArray(p.body?.path) ? p.body.path.length : 'n/a'))
