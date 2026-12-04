// 调试 PAD_NET → 网络 的映射
import { readFileSync } from 'node:fs'
import { parseRecord, splitSections } from '../src/format/epcb2.js'
import { deviceFootprints, footprintPads } from '../src/format/footprint.js'

const f = 'F:/GPT-goal/WORDO_4L_LOWCOST_FINAL_20261122/source/PCB_WORDO_4L_LOWCOST_FINAL.epcb2'
const records = []
for (const line of readFileSync(f, 'utf8').split('\n')) {
  const r = parseRecord(line)
  if (r !== null) records.push(r)
}
const pcb = splitSections(records).find((s) => s.docType === 'PCB')
const recs = pcb.records.filter((r) => !r.tombstone)
const padNets = recs.filter((r) => r.type === 'PAD_NET')
console.log('PAD_NET 实体记录:', padNets.length)
console.log('\n前 5 条:')
for (const r of padNets.slice(0, 5)) {
  console.log('  id=' + String(r.id).slice(0, 70))
  console.log('  body=' + JSON.stringify(r.body).slice(0, 300))
}

// 键分布
const keys = new Map()
for (const r of padNets) for (const k of Object.keys(r.body ?? {})) keys.set(k, (keys.get(k) ?? 0) + 1)
console.log('\nbody 字段频次:', [...keys.entries()].map(([k, n]) => `${k}:${n}`).join(' '))

// id 数组结构
const shapes = new Map()
for (const r of padNets) {
  let arr = null
  try { arr = JSON.parse(r.id) } catch { /* not json */ }
  const s = Array.isArray(arr) ? `len${arr.length}:${arr[0]}` : 'not-array'
  shapes.set(s, (shapes.get(s) ?? 0) + 1)
}
console.log('id 形状:', [...shapes.entries()].map(([k, n]) => `${k}=${n}`).join(' '))

// COMPONENT id 与 PAD_NET 里的 componentId 是否一致
const comps = recs.filter((r) => r.type === 'COMPONENT')
const compIds = new Set(comps.map((c) => String(c.id)))
let matched = 0
for (const r of padNets) {
  let arr = null
  try { arr = JSON.parse(r.id) } catch { /* ignore */ }
  if (Array.isArray(arr) && compIds.has(String(arr[1]))) matched += 1
}
console.log(`\nPAD_NET 的 arr[1] 命中 COMPONENT id: ${matched}/${padNets.length}`)
console.log('样例 COMPONENT id:', [...compIds].slice(0, 3).join(', '))
const firstArr = JSON.parse(padNets[0].id)
console.log('样例 PAD_NET arr:', JSON.stringify(firstArr))

// FOOTPRINT pad 的 num
const devToFp = deviceFootprints(records)
const padsByFp = footprintPads(records)
const c0 = comps[0]
let dev = ''
try { dev = JSON.parse(c0.body.attrs.DeviceName).uuid } catch { /* ignore */ }
const fp = devToFp.get(dev)
console.log('\nCOMPONENT', c0.id, 'device', dev, 'footprint', fp)
const pads = padsByFp.get(fp)
console.log('footprint pads:', pads ? pads.slice(0, 5).map((p) => `${p.num}@(${p.cx.toFixed(1)},${p.cy.toFixed(1)}) L${p.layerId}`).join(' | ') : 'none')
