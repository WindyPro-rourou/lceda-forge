// 分析 .epcb2 的 DOCHEAD 分布与文档分段
import { readFileSync } from 'node:fs'
import { parseRecord } from '../src/format/epcb2.js'

const f = 'F:/GPT-goal/WORDO_4L_LOWCOST_FINAL_20261122/source/PCB_WORDO_4L_LOWCOST_FINAL.epcb2'
const lines = readFileSync(f, 'utf8').split('\n')

const sections = []
let cur = null
for (const [i, line] of lines.entries()) {
  const r = parseRecord(line)
  if (r === null) continue
  if (r.type === 'DOCHEAD') {
    cur = { docType: r.body?.docType ?? '?', uuid: String(r.body?.uuid ?? '').slice(0, 12), startLine: i + 1, count: 0, types: new Map() }
    sections.push(cur)
    continue
  }
  if (cur !== null) {
    cur.count += 1
    cur.types.set(r.type, (cur.types.get(r.type) ?? 0) + 1)
  }
}
console.log('DOCHEAD 段数:', sections.length)
const byType = new Map()
for (const s of sections) byType.set(s.docType, (byType.get(s.docType) ?? 0) + 1)
console.log('\ndocType 分布:')
for (const [t, n] of [...byType.entries()].sort((a, b) => b[1] - a[1])) console.log(`  ${t}: ${n} 段`)

const pcb = sections.filter((s) => s.docType === 'PCB')
console.log('\nPCB 段数:', pcb.length)
for (const s of pcb) {
  console.log(`  uuid=${s.uuid} startLine=${s.startLine} records=${s.count}`)
  const top = [...s.types.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12)
  console.log('    types:', top.map(([t, n]) => `${t}:${n}`).join(' '))
  const layerN = s.types.get('LAYER') ?? 0
  const polyN = s.types.get('POLY') ?? 0
  console.log(`    LAYER=${layerN} POLY=${polyN}`)
}
