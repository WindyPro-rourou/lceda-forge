// 找 DEVICE 段 → FOOTPRINT 的关联字段
import { readFileSync } from 'node:fs'
import { parseRecord, splitSections } from '../src/format/epcb2.js'

const f = 'F:/GPT-goal/WORDO_4L_LOWCOST_FINAL_20261122/source/PCB_WORDO_4L_LOWCOST_FINAL.epcb2'
const records = []
for (const line of readFileSync(f, 'utf8').split('\n')) {
  const r = parseRecord(line)
  if (r !== null) records.push(r)
}
const sections = splitSections(records)
const devices = sections.filter((s) => s.docType === 'DEVICE')
const fps = sections.filter((s) => s.docType === 'FOOTPRINT')
console.log('DEVICE 段:', devices.length, '| FOOTPRINT 段:', fps.length)

const targetUuid = 'db05694338d4ef16' // 第一个 COMPONENT 的 DeviceName.uuid
const dev = devices.find((s) => s.uuid.startsWith(targetUuid.slice(0, 12)))
console.log('\n目标 DEVICE 段:', dev ? dev.uuid : '未找到')
if (dev) {
  const recs = dev.records.filter((r) => !r.tombstone)
  const byType = new Map()
  for (const r of recs) byType.set(r.type, (byType.get(r.type) ?? 0) + 1)
  console.log('  类型:', [...byType.entries()].map(([t, n]) => `${t}:${n}`).join(' '))
  for (const r of recs) {
    const s = JSON.stringify(r.body ?? {})
    if (/footprint|FOOTPRINT/i.test(s) || r.type === 'META') {
      console.log(`  ${r.type}:`, s.slice(0, 300))
    }
  }
}

// FOOTPRINT 的 uuid 是否出现在 DEVICE 里
console.log('\nFOOTPRINT uuid 在 DEVICE 段中的出现情况:')
const fpSet = new Set(fps.map((s) => s.uuid))
let hits = 0
for (const d of devices) {
  const text = d.records.map((r) => JSON.stringify(r.body ?? {})).join(' ')
  for (const u of fpSet) {
    if (text.includes(u)) { hits += 1; break }
  }
}
console.log(`  ${hits}/${devices.length} 个 DEVICE 段引用了某个 FOOTPRINT uuid`)

// FOOTPRINT 的 META.source 与 DEVICE 的关系
console.log('\nFOOTPRINT #0 META.source:', JSON.stringify(fps[0].records.find((r) => r.type === 'META')?.body?.source))
console.log('DEVICE #0 全部记录:')
const d0 = devices[0].records.filter((r) => !r.tombstone)
for (const r of d0.slice(0, 8)) console.log(`  ${r.type}:`, JSON.stringify(r.body ?? {}).slice(0, 200))
