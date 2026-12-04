// 复现评审发现的 H2 缺陷：T 型连接被漏判
import { analyzeConnectivity } from '../src/format/connectivity.js'

const lines = [
  { net: 'N', layer: 1, x1: 280, y1: 240, x2: 330, y2: 190, width: 10 }, // seg0 起点落在 seg1 上
  { net: 'N', layer: 1, x1: 400, y1: 360, x2: 120, y2: 80, width: 10 }, // seg1 主走线
]
const pads = [
  { key: 'PA', ref: 'U1', num: '1', net: 'N', layer: 1, x: 330, y: 190, hw: 10, hh: 10, through: false },
  { key: 'PB', ref: 'U2', num: '1', net: 'N', layer: 1, x: 120, y: 80, hw: 10, hh: 10, through: false },
]

const r = analyzeConnectivity({ pads, lines, vias: [], pours: [], nets: ['N'] }, { tolMil: 1 })
console.log('=== 顺序 1（seg0 在前）===')
console.log('  groups=' + r.nets[0].groups + '  floating=' + JSON.stringify(r.nets[0].floating))
console.log('  期望 groups=1（U1 与 U2 通过 T 型连接连通）')

// 对调顺序
const r2 = analyzeConnectivity({ pads, lines: [lines[1], lines[0]], vias: [], pours: [], nets: ['N'] }, { tolMil: 1 })
console.log('\n=== 顺序 2（对调）===')
console.log('  groups=' + r2.nets[0].groups + '  floating=' + JSON.stringify(r2.nets[0].floating))
console.log('  → 同一块板仅因记录顺序不同就得出不同结论 = 不稳定判据')

// 验证 seg0 起点确实在 seg1 上
function pointSegDist2(px, py, x1, y1, x2, y2) {
  const vx = x2 - x1, vy = y2 - y1
  const len2 = vx * vx + vy * vy
  if (len2 === 0) return (px - x1) ** 2 + (py - y1) ** 2
  let t = ((px - x1) * vx + (py - y1) * vy) / len2
  t = Math.max(0, Math.min(1, t))
  return (px - (x1 + t * vx)) ** 2 + (py - (y1 + t * vy)) ** 2
}
const d = Math.sqrt(pointSegDist2(280, 240, 400, 360, 120, 80))
console.log(`\nseg0 起点 (280,240) 到 seg1 的距离: ${d.toFixed(6)} mil（0 = 精确落在上面）`)
