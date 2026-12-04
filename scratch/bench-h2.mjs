// 测 H2 优化效果：单网络大规模时的耗时
import { analyzeConnectivity } from '../src/format/connectivity.js'

function mkGeo(n) {
  const pads = []
  const lines = []
  for (let i = 0; i < n; i++) {
    const x = (i % 100) * 20
    const y = Math.floor(i / 100) * 20
    pads.push({ key: `P${i}`, ref: 'U1', num: String(i), net: 'GND', layer: 1, through: true, x, y, hw: 5, hh: 5 })
    // 每条线段连接相邻焊盘（形成长链）
    lines.push({ net: 'GND', layer: 1, x1: x, y1: y, x2: x + 20, y2: y })
  }
  return { pads, lines, vias: [], pours: [], nets: ['GND'] }
}

console.log('单网络 GND，焊盘数 = 线段数：')
console.log('  n      耗时')
for (const n of [400, 800, 1600, 3200, 6400]) {
  const geo = mkGeo(n)
  const t0 = Date.now()
  const r = analyzeConnectivity(geo, { tolMil: 1 })
  const ms = Date.now() - t0
  const g = r[0] ?? r.nets?.[0]
  console.log(`  ${String(n).padEnd(6)} ${String(ms).padStart(6)}ms  组数=${g?.groups?.length ?? '?'}`)
}
