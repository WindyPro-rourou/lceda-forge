// 核查 USB 板「3 顶点小多边形」的真实形状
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

const all = []
for (const r of poured) all.push(...parsePourFills(r.body))
const faces = all.filter((f) => f.fill)
const nonDegen = faces.filter((f) => !f.degenerate)
console.log('fill:true 总数:', faces.length, '| 非退化:', nonDegen.length, '| 退化:', faces.filter((f) => f.degenerate).length)

// 3 顶点的
const tri = nonDegen.filter((f) => f.pts.length === 3)
console.log('\n3 顶点非退化:', tri.length)
console.log('样例（mil）:')
for (const f of tri.slice(0, 6)) {
  const xs = f.pts.map((p) => p[0]); const ys = f.pts.map((p) => p[1])
  const w = Math.max(...xs) - Math.min(...xs)
  const h = Math.max(...ys) - Math.min(...ys)
  console.log(`  ${f.id} ${f.areaMm2}mm² aspect=${f.aspect} bbox=${Math.round(w)}x${Math.round(h)}`)
  console.log(`    pts:`, JSON.stringify(f.pts.map((p) => [Math.round(p[0]), Math.round(p[1])])))
}

// 按 POURED 分组看：同一个 POURED 里的多边形是不是同一层同一网络
console.log('\n=== 按 POURED 分组 ===')
for (const r of poured) {
  const fills = parsePourFills(r.body)
  const f2 = fills.filter((f) => f.fill && !f.degenerate)
  const small = f2.filter((f) => f.areaMm2 < 1)
  console.log(`  ${r.id} 全部=${fills.length} 铜皮面=${f2.length} 小于1mm²=${small.length} 总面积=${Math.round(f2.reduce((s, f) => s + f.areaMm2, 0))}mm²`)
}

// 关键：这些小三角形是不是「铺铜被走线切开的缝」—— 看它们是否成对出现（互补）
console.log('\n=== 面积分布直方图（mm²）===')
const buckets = [0, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 100, 10000]
for (let i = 0; i + 1 < buckets.length; i++) {
  const n = nonDegen.filter((f) => f.areaMm2 >= buckets[i] && f.areaMm2 < buckets[i + 1]).length
  if (n > 0) console.log(`  ${buckets[i]}~${buckets[i + 1]}: ${n} 个`)
}
