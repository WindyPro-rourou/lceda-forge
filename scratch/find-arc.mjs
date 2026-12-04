// 找 pourFill 里的 ARC / R 命令
import { readFileSync } from 'node:fs'
import { parseRecord, pcbRecords } from '../src/format/epcb2.js'

const recs = []
for (const line of readFileSync('F:/GPT-goal/WORDO_4L_LOWCOST_FINAL_20261122/source/PCB_WORDO_4L_LOWCOST_FINAL.epcb2', 'utf8').split('\n')) {
  const r = parseRecord(line)
  if (r) recs.push(r)
}
const pcb = pcbRecords(recs)
const pouredList = pcb.filter((x) => x.type === 'POURED' && x.body)

const cmds = new Map()
let totalRings = 0
let arcSample = null
let ringLens = []

for (const rec of pouredList) {
  for (const f of rec.body.pourFill ?? []) {
    const p = f.path
    const rings = Array.isArray(p) && Array.isArray(p[0]) ? p : [p]
    totalRings += rings.length
    for (const ring of rings) {
      if (!Array.isArray(ring)) continue
      ringLens.push(ring.length)
      for (const v of ring) {
        if (typeof v === 'string') {
          cmds.set(v, (cmds.get(v) ?? 0) + 1)
          if (v === 'ARC' && arcSample === null) arcSample = ring
        }
      }
    }
  }
}

console.log('总 ring 数:', totalRings)
console.log('路径命令分布:', JSON.stringify([...cmds.entries()]))
console.log('ring 长度分布（最小/最大/平均）:', Math.min(...ringLens), Math.max(...ringLens), Math.round(ringLens.reduce((a, b) => a + b, 0) / ringLens.length))
if (arcSample !== null) {
  console.log('\n含 ARC 的 ring 前 30 元素:')
  console.log(JSON.stringify(arcSample.slice(0, 30)))
} else {
  console.log('\n没有 ARC 命令')
}

// POUR 的 path 是什么格式（clearance 用）
console.log('\n=== POUR.path 格式 ===')
for (const rec of pcb.filter((x) => x.type === 'POUR')) {
  const p = rec.body.path
  const inner = Array.isArray(p) && Array.isArray(p[0]) ? p[0] : p
  const strs = Array.isArray(inner) ? inner.filter((v) => typeof v === 'string') : []
  console.log(`  ${rec.body.name}: 首元素=${JSON.stringify(Array.isArray(inner) ? inner.slice(0, 8) : inner)}`)
  console.log(`     命令: ${[...new Set(strs)].join(', ')}`)
}
