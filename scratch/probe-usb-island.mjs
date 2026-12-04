// 核查 USB 板的 pourFill：为什么有 179 个"极小孤铜"
import { readFileSync } from 'node:fs'
import { parseRecord, pcbRecords } from '../src/format/epcb2.js'
import { parsePourFills } from '../src/checks/island.js'

const recs = []
for (const line of readFileSync('F:/GPT-goal/USB_LIGHT_SENSOR_DELIVERY/source/USB_5V光控小夜灯_前置工程/pcb/PCB_USB_LIGHT_NIGHT.epcb2', 'utf8').split('\n')) {
  const r = parseRecord(line)
  if (r) recs.push(r)
}
const pcb = pcbRecords(recs)

const poured = pcb.filter((r) => r.type === 'POURED' && r.body)
console.log('POURED 记录数:', poured.length)

let allFills = []
for (const r of poured) {
  const fills = parsePourFills(r.body)
  allFills.push(...fills.map((f) => ({ ...f, pouredId: String(r.id) })))
}
console.log('多边形总数:', allFills.length)
console.log('  fill:true :', allFills.filter((f) => f.fill).length)
console.log('  fill:false:', allFills.filter((f) => !f.fill).length)

// 面积分布
const faces = allFills.filter((f) => f.fill && f.pts.length >= 3)
const sorted = [...faces].sort((a, b) => a.areaMil2 - b.areaMil2)
console.log('\nfill:true 且点数>=3 的面积分布:')
console.log('  最小 5 个:')
for (const f of sorted.slice(0, 5)) console.log(`    ${f.id} 点数${f.pts.length} ${f.areaMil2}mil² = ${f.areaMm2}mm²`)
console.log('  最大 3 个:')
for (const f of sorted.slice(-3)) console.log(`    ${f.id} 点数${f.pts.length} ${f.areaMil2}mil² = ${f.areaMm2}mm²`)

// 点数分布 —— 4 个点的是什么形状？
const byPts = new Map()
for (const f of faces) byPts.set(f.pts.length, (byPts.get(f.pts.length) ?? 0) + 1)
console.log('\n点数分布:', [...byPts.entries()].sort((a, b) => a[0] - b[0]).map(([p, n]) => `${p}点×${n}`).join(' '))

// 看几个 4 点的小多边形实际坐标
console.log('\n4 点小多边形样例（mil）:')
for (const f of sorted.filter((x) => x.pts.length === 4).slice(0, 4)) {
  console.log(`  ${f.id} ${f.areaMm2}mm²:`, JSON.stringify(f.pts.map((p) => [Math.round(p[0]), Math.round(p[1])])))
}

// 这些小多边形是否形状相同（同一尺寸重复 = 可能是焊盘/过孔的铜皮，不是孤铜）
const shapes = new Map()
for (const f of faces) {
  if (f.pts.length !== 4) continue
  const xs = f.pts.map((p) => p[0]); const ys = f.pts.map((p) => p[1])
  const w = Math.round(Math.max(...xs) - Math.min(...xs))
  const h = Math.round(Math.max(...ys) - Math.min(...ys))
  const key = `${w}x${h}`
  shapes.set(key, (shapes.get(key) ?? 0) + 1)
}
console.log('\n4 点多边形的尺寸分布（宽x高 mil）:')
for (const [k, n] of [...shapes.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10)) console.log(`  ${k}: ${n} 个`)
