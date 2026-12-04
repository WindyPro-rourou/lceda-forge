// 探查 FOOTPRINT 段：能否拿到封装本体尺寸（用于 courtyard 检查）
import { readFileSync } from 'node:fs'
import { parseRecord, splitSections } from '../src/format/epcb2.js'

const f = 'F:/GPT-goal/WORDO_4L_LOWCOST_FINAL_20261122/source/PCB_WORDO_4L_LOWCOST_FINAL.epcb2'
const records = []
for (const line of readFileSync(f, 'utf8').split('\n')) {
  const r = parseRecord(line)
  if (r !== null) records.push(r)
}
const sections = splitSections(records)
const fps = sections.filter((s) => s.docType === 'FOOTPRINT')
console.log('FOOTPRINT 段数:', fps.length)

for (const [i, s] of fps.slice(0, 3).entries()) {
  const recs = s.records.filter((r) => !r.tombstone)
  const byType = new Map()
  for (const r of recs) byType.set(r.type, (byType.get(r.type) ?? 0) + 1)
  console.log(`\n=== FOOTPRINT #${i} uuid=${s.uuid.slice(0, 12)} 记录 ${recs.length} ===`)
  console.log('  类型:', [...byType.entries()].map(([t, n]) => `${t}:${n}`).join(' '))
  // META 里的名称
  const meta = recs.find((r) => r.type === 'META')
  if (meta) console.log('  META:', JSON.stringify(meta.body).slice(0, 200))
  // 几何图元
  for (const t of ['RECT', 'POLY', 'CIRCLE', 'ARC', 'LINE', 'PAD', 'STRING']) {
    const sample = recs.filter((r) => r.type === t).slice(0, 1)
    for (const r of sample) console.log(`  ${t}:`, JSON.stringify(r.body).slice(0, 220))
  }
  // 是否有 BBOX
  const bbox = recs.find((r) => r.body && Array.isArray(r.body.BBOX))
  if (bbox) console.log('  BBOX 记录:', bbox.type, JSON.stringify(bbox.body.BBOX))
}

// COMPONENT 里的 DeviceName uuid 与 FOOTPRINT uuid 的对应
const pcb = sections.find((s) => s.docType === 'PCB')
const comps = pcb.records.filter((r) => r.type === 'COMPONENT' && !r.tombstone)
console.log('\n=== COMPONENT → DeviceName ===')
const fpUuids = new Set(fps.map((s) => s.uuid))
let matched = 0
for (const c of comps.slice(0, 6)) {
  const dn = c.body?.attrs?.DeviceName
  let uuid = ''
  try { uuid = JSON.parse(dn).uuid ?? '' } catch { /* not json */ }
  console.log(`  comp ${c.id.slice(0, 12)} layer=${c.body?.layerId} x=${c.body?.x} y=${c.body?.y} angle=${c.body?.angle} deviceUuid=${uuid.slice(0, 12)} inFootprints=${fpUuids.has(uuid)}`)
}
for (const c of comps) {
  let uuid = ''
  try { uuid = JSON.parse(c.body?.attrs?.DeviceName ?? '{}').uuid ?? '' } catch { /* ignore */ }
  if (fpUuids.has(uuid)) matched += 1
}
console.log(`\n能对应到 FOOTPRINT 段的元件: ${matched}/${comps.length}`)
