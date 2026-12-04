// fuzz 验证：网格索引版 vs naive O(n²) 参考实现（评审用同样方法发现 8/400 不一致）
import { analyzeConnectivity } from '../src/format/connectivity.js'

/** naive O(n²) 参考实现：线段两两全量比较。 */
function naiveGroups(geo, tolMil) {
  const tol2 = tolMil * tolMil
  const dsu = new Map()
  const find = (k) => { while (dsu.get(k) !== k) { dsu.set(k, dsu.get(dsu.get(k))); k = dsu.get(k) } return k }
  const union = (a, b) => { const ra = find(a), rb = find(b); if (ra !== rb) dsu.set(ra, rb) }
  const add = (k) => { if (!dsu.has(k)) dsu.set(k, k) }
  const d2 = (ax, ay, bx, by) => (ax - bx) ** 2 + (ay - by) ** 2
  const psd2 = (px, py, x1, y1, x2, y2) => {
    const vx = x2 - x1, vy = y2 - y1
    const len2 = vx * vx + vy * vy
    if (len2 === 0) return d2(px, py, x1, y1)
    let t = ((px - x1) * vx + (py - y1) * vy) / len2
    t = Math.max(0, Math.min(1, t))
    return d2(px, py, x1 + t * vx, y1 + t * vy)
  }

  for (const p of geo.pads) add(p.key)
  const segs = geo.lines.map((l, i) => ({ l, a: `S${i}a`, b: `S${i}b` }))
  for (const s of segs) { add(s.a); add(s.b); union(s.a, s.b) }

  // 线段 × 焊盘：端点矩形判定 + 中段距离判定（与实现一致）
  for (const s of segs) {
    for (const p of geo.pads) {
      if (p.layer !== s.l.layer && !p.through) continue
      // 端点矩形判定（实现里有，naive 原来漏了）
      for (const [ex, ey] of [[s.l.x1, s.l.y1], [s.l.x2, s.l.y2]]) {
        if (Math.abs(ex - p.x) <= p.hw + tolMil && Math.abs(ey - p.y) <= p.hh + tolMil) { union(s.a, p.key); break }
      }
      // 中段距离判定
      if (psd2(p.x, p.y, s.l.x1, s.l.y1, s.l.x2, s.l.y2) <= (Math.min(p.hw, p.hh) + tolMil) ** 2) union(s.a, p.key)
    }
    for (const v of geo.vias) {
      if (psd2(v.x, v.y, s.l.x1, s.l.y1, s.l.x2, s.l.y2) <= (v.r + tolMil) ** 2) union(s.a, `V${v.x}:${v.y}`)
    }
  }
  // 线段 × 线段（全量）
  for (let i = 0; i < segs.length; i++) {
    for (let j = i + 1; j < segs.length; j++) {
      const A = segs[i].l, B = segs[j].l
      if (A.layer !== B.layer) continue
      for (const [ax, ay] of [[A.x1, A.y1], [A.x2, A.y2]]) {
        for (const [bx, by] of [[B.x1, B.y1], [B.x2, B.y2]]) {
          if (d2(ax, ay, bx, by) <= tol2) union(segs[i].a, segs[j].a)
        }
        if (psd2(ax, ay, B.x1, B.y1, B.x2, B.y2) <= tol2) union(segs[i].a, segs[j].a)
      }
      for (const [bx, by] of [[B.x1, B.y1], [B.x2, B.y2]]) {
        if (psd2(bx, by, A.x1, A.y1, A.x2, A.y2) <= tol2) union(segs[i].a, segs[j].a)
      }
    }
  }
  // 铺铜
  for (const pour of geo.pours.filter((p) => p.actual === true)) {
    const inside = []
    for (const p of geo.pads) {
      if (p.layer !== pour.layer && !p.through) continue
      if (pointInPoly(p.x, p.y, pour.poly)) inside.push(p.key)
    }
    for (const s of segs) {
      if (s.l.layer !== pour.layer) continue
      if (pointInPoly(s.l.x1, s.l.y1, pour.poly)) inside.push(s.a)
      if (pointInPoly(s.l.x2, s.l.y2, pour.poly)) inside.push(s.b)
    }
    for (let i = 1; i < inside.length; i++) union(inside[0], inside[i])
  }

  const padRoots = new Map()
  for (const p of geo.pads) {
    const r = find(p.key)
    if (!padRoots.has(r)) padRoots.set(r, [])
    padRoots.get(r).push(`${p.ref}-${p.num}`)
  }
  return [...padRoots.values()]
}

function pointInPoly(x, y, poly) {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j]
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

// 伪随机生成器（固定种子，可复现）
let seed = 12345
const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff }

let diffs = 0
const N = 400
for (let t = 0; t < N; t++) {
  const nPads = 2 + Math.floor(rnd() * 6)
  const nLines = 2 + Math.floor(rnd() * 10)
  const pads = []
  const lines = []
  const vias = []
  for (let i = 0; i < nPads; i++) {
    const hw = 3 + rnd() * 30
    pads.push({ key: `P${i}`, ref: `U${i}`, num: '1', net: 'N', layer: 1, through: rnd() < 0.5, x: rnd() * 800, y: rnd() * 800, hw, hh: hw })
  }
  for (let i = 0; i < nLines; i++) {
    lines.push({ net: 'N', layer: 1, x1: rnd() * 800, y1: rnd() * 800, x2: rnd() * 800, y2: rnd() * 800, width: 10 })
  }
  if (rnd() < 0.3) vias.push({ net: 'N', x: rnd() * 800, y: rnd() * 800, r: 5 + rnd() * 20 })

  const geo = { pads, lines, vias, pours: [], nets: ['N'] }
  const fast = analyzeConnectivity(geo, { tolMil: 1 })
  const fastGroups = fast.nets[0]?.groups ?? 0
  const naive = naiveGroups(geo, 1)
  if (fastGroups !== naive.length) {
    diffs += 1
    if (diffs <= 5) {
      console.log(`  ✘ #${t}: 网格版 groups=${fastGroups} vs naive=${naive.length}`)
      console.log(`     pads=${JSON.stringify(pads.map((p) => [Math.round(p.x), Math.round(p.y), Math.round(p.hw)]))}`)
      console.log(`     lines=${JSON.stringify(lines.map((l) => [Math.round(l.x1), Math.round(l.y1), Math.round(l.x2), Math.round(l.y2)]))}`)
    }
  }
}

console.log(`\n=== fuzz ${N} 例 ===`)
console.log(`  不一致: ${diffs} 例  ${diffs === 0 ? '✔ 网格版与 naive 完全一致' : '✘ 有差异'}`)
