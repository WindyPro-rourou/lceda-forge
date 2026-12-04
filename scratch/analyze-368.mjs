// 分析 fuzz #368：网格版 groups=5 vs naive=6，谁对？
import { analyzeConnectivity } from '../src/format/connectivity.js'

const pads = [
  [521, 190, 24], [4, 689, 3], [420, 407, 18], [741, 649, 9], [155, 347, 13], [132, 323, 27],
].map(([x, y, hw], i) => ({ key: `P${i}`, ref: `U${i}`, num: '1', net: 'N', layer: 1, through: true, x, y, hw, hh: hw }))

const lines = [
  [492, 332, 422, 45], [655, 50, 311, 219], [607, 51, 635, 645], [164, 604, 560, 480],
  [238, 800, 711, 469], [439, 628, 159, 347], [454, 10, 287, 607], [755, 233, 214, 232],
  [690, 458, 707, 676], [782, 188, 243, 654], [526, 617, 73, 714],
].map(([x1, y1, x2, y2]) => ({ net: 'N', layer: 1, x1, y1, x2, y2, width: 10 }))

const geo = { pads, lines, vias: [], pours: [], nets: ['N'] }
const r = analyzeConnectivity(geo, { tolMil: 1 })
console.log('网格版 groups=' + r.nets[0].groups)
console.log('网格版各组:', JSON.stringify(r.nets[0].floating))

// naive 逐对找差异：哪一对 naive 认为连通而网格版没有
function psd2(px, py, x1, y1, x2, y2) {
  const vx = x2 - x1, vy = y2 - y1
  const len2 = vx * vx + vy * vy
  if (len2 === 0) return (px - x1) ** 2 + (py - y1) ** 2
  let t = ((px - x1) * vx + (py - y1) * vy) / len2
  t = Math.max(0, Math.min(1, t))
  return (px - (x1 + t * vx)) ** 2 + (py - (y1 + t * vy)) ** 2
}
const d2 = (ax, ay, bx, by) => (ax - bx) ** 2 + (ay - by) ** 2
const tol = 1

console.log('\n=== naive 会额外连通的线段对 ===')
for (let i = 0; i < lines.length; i++) {
  for (let j = i + 1; j < lines.length; j++) {
    const A = lines[i], B = lines[j]
    let hit = null
    for (const [ax, ay] of [[A.x1, A.y1], [A.x2, A.y2]]) {
      for (const [bx, by] of [[B.x1, B.y1], [B.x2, B.y2]]) {
        const dd = d2(ax, ay, bx, by)
        if (dd <= tol * tol) hit = `端点重合 (${ax},${ay})-(${bx},${by}) d=${Math.sqrt(dd).toFixed(3)}`
      }
      const ps = psd2(ax, ay, B.x1, B.y1, B.x2, B.y2)
      if (ps <= tol * tol) hit = `A端点落在B中段 (${ax},${ay}) d=${Math.sqrt(ps).toFixed(3)}`
    }
    for (const [bx, by] of [[B.x1, B.y1], [B.x2, B.y2]]) {
      const ps = psd2(bx, by, A.x1, A.y1, A.x2, A.y2)
      if (ps <= tol * tol) hit = `B端点落在A中段 (${bx},${by}) d=${Math.sqrt(ps).toFixed(3)}`
    }
    if (hit) console.log(`  seg${i} ↔ seg${j}: ${hit}`)
  }
}

console.log('\n=== 线段 × 焊盘（naive 额外连通）===')
for (const [li, l] of lines.entries()) {
  for (const p of pads) {
    const ps = psd2(p.x, p.y, l.x1, l.y1, l.x2, l.y2)
    const reach = Math.min(p.hw, p.hh) + tol
    if (ps <= reach * reach) {
      console.log(`  seg${li} 压到 ${p.ref}(${p.x},${p.y}) hw=${p.hw} d=${Math.sqrt(ps).toFixed(3)} reach=${reach}`)
    }
  }
}
