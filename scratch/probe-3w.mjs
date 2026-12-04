// 探查 3W 规则的可行性：需要同层相邻走线的线距数据
import { readFileSync } from 'node:fs'
import { parseRecord, pcbRecords } from '../src/format/epcb2.js'

const recs = []
for (const line of readFileSync('F:/GPT-goal/WORDO_4L_LOWCOST_FINAL_20261122/source/PCB_WORDO_4L_LOWCOST_FINAL.epcb2', 'utf8').split('\n')) {
  const r = parseRecord(line)
  if (r) recs.push(r)
}
const pcb = pcbRecords(recs)

// LINE 记录：走线
const lines = pcb.filter((r) => r.type === 'LINE' && r.body)
console.log('LINE 记录数:', lines.length)
const byLayer = new Map()
for (const l of lines) byLayer.set(l.body.layerId, (byLayer.get(l.body.layerId) ?? 0) + 1)
console.log('按层分布:', JSON.stringify([...byLayer.entries()]))

const widths = new Map()
for (const l of lines) widths.set(l.body.width, (widths.get(l.body.width) ?? 0) + 1)
console.log('线宽分布(mil):', [...widths.entries()].sort((a, b) => a[0] - b[0]).map(([w, n]) => `${w}×${n}`).join(' '))

console.log('\nLINE 字段:', Object.keys(lines[0].body).join(','))
console.log('样例:', JSON.stringify(lines[0].body))

// 高速网络识别：差分对 / 时钟 / USB
const nets = new Set(lines.map((l) => l.body.netName).filter(Boolean))
console.log('\n网络数:', nets.size)
const fast = [...nets].filter((n) => /^(USB|D[PM]|CLK|CLK_.*|XTAL|.*_CLK|.*CLK.*|HS|.*_P|.*_N|DIFF)/i.test(n))
console.log('疑似高速网络:', fast.sort().join(', '))

// 计算同层平行线对的间距（只算平行且重叠的）
const byL = new Map()
for (const l of lines) {
  if (!byL.has(l.body.layerId)) byL.set(l.body.layerId, [])
  byL.get(l.body.layerId).push(l.body)
}
console.log('\n=== 同层相邻走线间距（平行且投影重叠）===')
for (const [layer, ls] of byL) {
  let pairs = 0
  let violations = 0
  const samples = []
  for (let i = 0; i < ls.length; i++) {
    for (let j = i + 1; j < ls.length; j++) {
      const a = ls[i]
      const b = ls[j]
      const aH = a.startY === a.endY
      const aV = a.startX === a.endX
      const bH = b.startY === b.endY
      const bV = b.startX === b.endX
      // 只比平行同向
      if (aH !== bH || aV !== bV) continue
      if (!aH && !aV) continue
      if (aH) {
        const aMin = Math.min(a.startX, a.endX); const aMax = Math.max(a.startX, a.endX)
        const bMin = Math.min(b.startX, b.endX); const bMax = Math.max(b.startX, b.endX)
        const overlap = Math.min(aMax, bMax) - Math.max(aMin, bMin)
        if (overlap <= 0) continue
        const gap = Math.abs(a.startY - b.startY) - (a.width + b.width) / 2
        pairs += 1
        if (gap < 3 * Math.max(a.width, b.width)) {
          violations += 1
          if (samples.length < 3) samples.push(`${a.netName}↔${b.netName} gap=${gap.toFixed(1)}mil w=${a.width}mil`)
        }
      } else {
        const aMin = Math.min(a.startY, a.endY); const aMax = Math.max(a.startY, a.endY)
        const bMin = Math.min(b.startY, b.endY); const bMax = Math.max(b.startY, b.endY)
        const overlap = Math.min(aMax, bMax) - Math.max(aMin, bMin)
        if (overlap <= 0) continue
        const gap = Math.abs(a.startX - b.startX) - (a.width + b.width) / 2
        pairs += 1
        if (gap < 3 * Math.max(a.width, b.width)) {
          violations += 1
          if (samples.length < 3) samples.push(`${a.netName}↔${b.netName} gap=${gap.toFixed(1)}mil w=${a.width}mil`)
        }
      }
    }
  }
  console.log(`  层 ${layer}: ${ls.length} 条走线 · 平行对 ${pairs} · 违反 3W ${violations}`)
  for (const s of samples) console.log('      ', s)
}
