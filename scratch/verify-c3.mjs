// 验证 C3：island 的 pourFill 解析是否支持 ARC / R 路径
import { readFileSync } from 'node:fs'
import { parseRecord, pcbRecords } from '../src/format/epcb2.js'
import { parsePourFills } from '../src/checks/island.js'

const recs = []
for (const line of readFileSync('F:/GPT-goal/WORDO_4L_LOWCOST_FINAL_20261122/source/PCB_WORDO_4L_LOWCOST_FINAL.epcb2', 'utf8').split('\n')) {
  const r = parseRecord(line)
  if (r) recs.push(r)
}
const pcb = pcbRecords(recs)
const poured = pcb.filter((r) => r.type === 'POURED' && r.body)

console.log('=== pourFill 的 path 结构 ===')
for (const r of poured.slice(0, 3)) {
  const fills = r.body.pourFill ?? []
  console.log(`\nPOURED ${r.id}: ${fills.length} 个 fill`)
  for (const f of fills.slice(0, 2)) {
    const p = f.path
    console.log('  path 是数组:', Array.isArray(p), '| 第一层是数组:', Array.isArray(p?.[0]))
    const inner = Array.isArray(p) && Array.isArray(p[0]) ? p[0] : p
    console.log('  inner 长度:', Array.isArray(inner) ? inner.length : 'N/A')
    if (Array.isArray(inner)) {
      console.log('  inner 前 20 元素:', JSON.stringify(inner.slice(0, 20)))
      const kinds = inner.filter((v) => typeof v === 'string')
      console.log('  字符串元素（路径命令）:', [...new Set(kinds)].join(', '))
      const nums = inner.filter((v) => typeof v === 'number')
      console.log('  数字元素数:', nums.length)
    }
  }
}

// 当前解析结果
const all = []
for (const r of poured) all.push(...parsePourFills(r.body))
const faces = all.filter((f) => f.fill && !f.degenerate)
const totalArea = faces.reduce((s, f) => s + f.areaMm2, 0)
console.log(`\n=== 当前解析 ===`)
console.log('  fill:true 数:', all.filter((f) => f.fill).length)
console.log('  非退化 face:', faces.length)
console.log('  总面积:', totalArea.toFixed(2), 'mm²')
console.log('  板面积: 10000 mm²（100×100mm）')
console.log('  虚高倍数:', (totalArea / 10000).toFixed(1), '倍')
