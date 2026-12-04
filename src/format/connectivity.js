/**
 * 物理连通性分析（`.epcb2` 静态解析）。
 *
 * 为什么需要：DRC 的 Connection 判据是**原理图↔PCB 网表比对**，不检查焊盘是否真的连上铜。
 * 真实项目里出现过「DRC 全零但有 15 个悬空焊盘」的情况。
 *
 * 数据链路（实测 4.1.97）：
 *   COMPONENT { id, layerId, x, y, angle, attrs.DeviceName }
 *     → DEVICE.attributes.Footprint → FOOTPRINT 段的 PAD { num, centerX, centerY, defaultPad{width,height}, layerId }
 *   PAD_NET 的 id 形如 ["PAD_NET", "<componentId>", "<pinNum>", "<padId>"] → 给出 (元件, 引脚) → 网络
 *   LINE { netName, layerId, startX, startY, endX, endY, width }
 *   VIA  { netName, centerX, centerY, viaDiameter }
 *
 * 判定：同一网络的焊盘若分属多个互不连通的组 → 该网络「物理未连通」。
 */
import { parseRecord, splitSections } from './epcb2.js'
import { deviceFootprints, footprintPads, toBoard } from './footprint.js'

/** 并查集。 */
class DSU {
  constructor() { this.parent = new Map() }
  add(k) { if (!this.parent.has(k)) this.parent.set(k, k) }
  find(k) {
    this.add(k)
    let r = k
    while (this.parent.get(r) !== r) r = this.parent.get(r)
    let c = k
    while (c !== r) { const n = this.parent.get(c); this.parent.set(c, r); c = n }
    return r
  }
  union(a, b) {
    const ra = this.find(a)
    const rb = this.find(b)
    if (ra !== rb) this.parent.set(ra, rb)
  }
  groups() {
    const m = new Map()
    for (const k of this.parent.keys()) {
      const r = this.find(k)
      if (!m.has(r)) m.set(r, [])
      m.get(r).push(k)
    }
    return [...m.values()]
  }
}

/** 两点距离平方。 */
const d2 = (ax, ay, bx, by) => (ax - bx) ** 2 + (ay - by) ** 2

/**
 * 点是否在多边形内（射线法）。
 * @param {number} x
 * @param {number} y
 * @param {Array<[number, number]>} poly
 */
export function pointInPolygon(x, y, poly) {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]
    const [xj, yj] = poly[j]
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

/**
 * 从 POLY/POUR 的 path 提取多边形点序列。
 *
 * 实测三种格式：
 *   - `[[x, y, "L", x, y, …]]` —— 折线（最常见）
 *   - `[["R", x, y, w, h, 0, 0]]` —— **矩形**（USB 灯的 POUR 就是这个格式）
 *   - `[["C", cx, cy, r, 0, 0]]` —— 圆（罕见）
 *
 * **评审（deepseek 2.2）**：旧实现 `inner.filter(v => typeof v === 'number')`
 * 把 `["R",75,1550,2220,1535,0,0]` 解析成 3 个垃圾点 `(75,1550)(2220,1535)(0,0)`，
 * 这个「三角形」到板框 bbox 的距离恰好 15mil —— **纯属巧合**，
 * 真实区域是 x=75..2295、y=15..1550（R = x, y, width, height，单位 10mil）。
 *
 * @param {Array} path
 * @returns {Array<[number,number]>} 顶点列表（原始单位，不换算）
 */
export function polygonOf(path) {
  if (!Array.isArray(path) || path.length === 0) return []
  const inner = Array.isArray(path[0]) ? path[0] : path
  if (!Array.isArray(inner) || inner.length === 0) return []

  // 矩形：["R", x, y, w, h, ...]
  //
  // **语义实测（USB 灯）**：`["R", 75, 1550, 2220, 1535, 0, 0]`，板框 bbox 是
  // x=57.86..2319.20、y=0..1565。
  //   - 若当作 (x, y, w, h)：y 范围 1550..3085 → **超出板框** ✘
  //   - 若当作 (x1, y1, x2, y2)：y 范围 1535..1550 → 只有 15mil 高 ✘
  //   - **y 是底边，向上延伸 h**：x=75..2295、y=15..1550 → 都在板框内，
  //     四周内缩约 15mil（板框 2261×1565 vs 铺铜 2220×1535）✔
  // 这与嘉立创坐标系（y 轴向下为正、但矩形用底边+高度）一致。
  if (inner[0] === 'R') {
    const x = Number(inner[1])
    const yBottom = Number(inner[2])
    const w = Number(inner[3])
    const h = Number(inner[4])
    if (![x, yBottom, w, h].every(Number.isFinite) || w <= 0 || h <= 0) return []
    const yTop = yBottom - h
    return [[x, yTop], [x + w, yTop], [x + w, yBottom], [x, yBottom]]
  }

  // 圆：["C", cx, cy, r, ...] → 离散成 16 边形
  if (inner[0] === 'C') {
    const cx = Number(inner[1])
    const cy = Number(inner[2])
    const r = Number(inner[3])
    if (![cx, cy, r].every(Number.isFinite) || r <= 0) return []
    const pts = []
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2
      pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)])
    }
    return pts
  }

  // 折线：[x, y, "L", x, y, …] —— 只取数字（跳过 "L" / "ARC" 命令字）
  const nums = inner.filter((v) => typeof v === 'number' && Number.isFinite(v))
  const pts = []
  for (let i = 0; i + 1 < nums.length; i += 2) pts.push([nums[i], nums[i + 1]])
  return pts
}

/**
 * 解析一条路径指令序列（ring），返回顶点列表。**ARC-aware**。
 *
 * 格式（实测 4.1.97）：`[x, y, "L", x2, y2, "ARC", 角度, x3, y3, ...]`
 *   - 开头是起点（2 个数）
 *   - `"L"` 后跟终点（2 个数）
 *   - `"ARC"` 后跟**角度 + 终点**（3 个数）
 *
 * 旧实现 `filter(typeof number)` 把 ARC 的角度值当 x 坐标 —— 会让连通性判定失真。
 * 这里把圆弧离散成 ≤15° 的线段（无圆心信息时二次贝塞尔近似）。
 *
 * @param {Array} ring
 * @param {number} scale 单位换算（pourFill 是 10mil）
 * @returns {Array<[number,number]>}
 */
export function parseRing(ring, scale = 1) {
  if (!Array.isArray(ring) || ring.length < 2) return []
  if (typeof ring[0] !== 'number' || typeof ring[1] !== 'number') return []
  const pts = []
  let cx = ring[0] * scale
  let cy = ring[1] * scale
  pts.push([cx, cy])
  let i = 2
  while (i < ring.length) {
    const cmd = ring[i]
    if (cmd === 'L') {
      const x = ring[i + 1], y = ring[i + 2]
      if (typeof x !== 'number' || typeof y !== 'number') break
      cx = x * scale; cy = y * scale
      pts.push([cx, cy])
      i += 3
    } else if (cmd === 'ARC') {
      const angle = ring[i + 1], x = ring[i + 2], y = ring[i + 3]
      if (typeof x !== 'number' || typeof y !== 'number') break
      const nx = x * scale, ny = y * scale
      const deg = Number.isFinite(Number(angle)) ? Math.abs(Number(angle)) : 90
      const segs = Math.max(1, Math.min(24, Math.ceil(deg / 15)))
      const mx = (cx + nx) / 2, my = (cy + ny) / 2
      const dx = nx - cx, dy = ny - cy
      const chord = Math.hypot(dx, dy)
      const h = chord * Math.tan((deg * Math.PI / 180) / 4)
      const ux = chord === 0 ? 0 : -dy / chord
      const uy = chord === 0 ? 0 : dx / chord
      const ctrlX = mx + ux * h, ctrlY = my + uy * h
      for (let k = 1; k <= segs; k++) {
        const t = k / segs
        pts.push([
          (1 - t) * (1 - t) * cx + 2 * (1 - t) * t * ctrlX + t * t * nx,
          (1 - t) * (1 - t) * cy + 2 * (1 - t) * t * ctrlY + t * t * ny,
        ])
      }
      cx = nx; cy = ny
      i += 4
    } else if (typeof cmd === 'number') {
      const y = ring[i + 1]
      if (typeof y !== 'number') break
      cx = cmd * scale; cy = y * scale
      pts.push([cx, cy])
      i += 2
    } else {
      i += 1
    }
  }
  return pts
}

/**
 * 从 POURED.pourFill 提取所有 ring 的多边形（单位 mil）。
 *
 * `path` 可能是单个 ring `[x, y, "L", ...]` 或多个 ring `[[ring1], [ring2], ...]`。
 * pourFill 的坐标单位是 **10mil** → ×10 得 mil。
 *
 * @param {Array} pourFill
 * @returns {Array<Array<[number,number]>>}
 */
export function ringsOf(pourFill) {
  const out = []
  if (!Array.isArray(pourFill)) return out
  for (const f of pourFill) {
    const path = f?.path
    const ringList = Array.isArray(path) && Array.isArray(path[0]) ? path : [path]
    for (const ring of ringList) {
      const pts = parseRing(ring, 10)
      // 去重首尾重复点
      while (pts.length > 1 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]) pts.pop()
      if (pts.length >= 3) out.push(pts)
    }
  }
  return out
}

/**
 * 解析出连通性分析所需的全部图元。
 * @param {Array} records 整个 .epcb2 的记录
 */
export function collectGeometry(records) {
  const sections = splitSections(records)
  const pcb = sections.find((s) => s.docType === 'PCB')
  if (pcb === undefined) return { pads: [], lines: [], vias: [], nets: [] }
  const recs = pcb.records.filter((r) => !r.tombstone)

  const devToFp = deviceFootprints(records)
  const padsByFp = footprintPads(records)

  // (componentId, pinNum) → netName
  // 实测：PAD_NET 的 id = ["PAD_NET", "<componentId>", "<pinNum>", "<padElementId>"]，
  // 网络名在 **body.padNet**（不是 netName）
  const padNet = new Map()
  for (const r of recs) {
    if (r.type !== 'PAD_NET') continue
    let arr = null
    try { arr = JSON.parse(r.id) } catch { arr = null }
    if (!Array.isArray(arr) || arr[0] !== 'PAD_NET') continue
    const compId = String(arr[1] ?? '')
    const pinNum = String(arr[2] ?? '')
    const net = String(r.body?.padNet ?? r.body?.netName ?? r.body?.net ?? '')
    if (compId !== '' && pinNum !== '') padNet.set(`${compId}\u0000${pinNum}`, net)
  }

  const pads = []
  const lines = []
  const vias = []
  const pours = []

  // POUR.id → POUR 记录（POURED 的 id 形如 ["POURED","<pourId>"]，需关联拿 netName/layerId）
  const pourById = new Map()
  for (const r of recs) {
    if (r.type !== 'POUR' || r.body === null) continue
    let id = ''
    try {
      const arr = JSON.parse(r.id)
      id = Array.isArray(arr) ? String(arr[1] ?? '') : String(arr ?? '')
    } catch { id = String(r.id ?? '') }
    pourById.set(id, r)
    // 也按原始 id 存一份（POUR.id 可能是裸字符串）
    pourById.set(String(r.id ?? ''), r)
  }

  // 位号：ATTR 记录 parentId → value（COMPONENT.attrs 里没有 Designator）
  const designatorOf = new Map()
  for (const r of recs) {
    if (r.type !== 'ATTR' || r.body === null) continue
    if (String(r.body.key ?? '') !== 'Designator') continue
    const parent = String(r.body.parentId ?? '')
    const value = String(r.body.value ?? '')
    if (parent !== '' && value !== '') designatorOf.set(parent, value)
  }

  for (const r of recs) {
    if (r.type === 'COMPONENT' && r.body !== null) {
      let devUuid = ''
      try { devUuid = String(JSON.parse(r.body.attrs?.DeviceName ?? '{}').uuid ?? '') } catch { /* not json */ }
      const fpUuid = devToFp.get(devUuid)
      const fpPads = fpUuid === undefined ? undefined : padsByFp.get(fpUuid)
      if (fpPads === undefined) continue
      const placement = {
        x: Number(r.body.x ?? 0),
        y: Number(r.body.y ?? 0),
        angle: Number(r.body.angle ?? 0),
        layer: Number(r.body.layerId ?? 1),
      }
      const designator = designatorOf.get(String(r.id)) ?? String(r.id)
      for (const p of fpPads) {
        const net = padNet.get(`${r.id}\u0000${p.num}`) ?? ''
        const [bx, by] = toBoard([p.cx, p.cy], placement)
        pads.push({
          key: `P:${r.id}:${p.num}`,
          ref: designator,
          num: p.num,
          net,
          layer: placement.layer,
          x: bx,
          y: by,
          hw: p.w / 2,
          hh: p.h / 2,
          through: p.layerId === 12,
        })
      }
    } else if (r.type === 'LINE' && r.body !== null) {
      const net = String(r.body.netName ?? '')
      lines.push({
        net,
        layer: Number(r.body.layerId ?? 1),
        x1: Number(r.body.startX ?? NaN),
        y1: Number(r.body.startY ?? NaN),
        x2: Number(r.body.endX ?? NaN),
        y2: Number(r.body.endY ?? NaN),
        width: Number(r.body.width ?? 0),
      })
    } else if (r.type === 'VIA' && r.body !== null) {
      vias.push({
        net: String(r.body.netName ?? ''),
        x: Number(r.body.centerX ?? NaN),
        y: Number(r.body.centerY ?? NaN),
        r: Number(r.body.viaDiameter ?? 0) / 2,
      })
    } else if (r.type === 'POURED' && r.body !== null) {
      // **实际铜皮**（POURED.pourFill）—— 比 POUR 的设计区域准确得多。
      //
      // 评审（deepseek-v4.1-flash）指出：旧实现用 POUR.path（设计区域，
      // 整板内缩 12mil 的多边形），导致「落在该多边形内的同网络焊盘全部 union」
      // → GND 永远连通，与实际铜皮是否被走线割裂无关（结构性漏报）。
      // 实测：去掉所有 GND 走线+过孔仅保留铺铜 → GND 仍是 1 组；
      //       去掉铺铜 → GND 变成 86 组。
      // 而 L2 上 73 个 GND 焊盘里 47 个不在任何实际铜皮填充多边形内。
      //
      // POURED 的 id 形如 ["POURED","<pourId>"]，需关联 POUR 拿 netName/layerId。
      let pourId = ''
      try {
        const arr = JSON.parse(r.id)
        if (Array.isArray(arr)) pourId = String(arr[1] ?? '')
        else pourId = String(arr ?? '')
      } catch { pourId = String(r.id ?? '') }
      const pour = pourById.get(pourId)
      const net = String(pour?.body?.netName ?? '')
      const layer = Number(pour?.body?.layerId ?? 0)
      if (net === '' || layer === 0) continue // 关联不到 POUR（铺铜已删）→ 跳过
      for (const ring of ringsOf(r.body.pourFill)) {
        if (ring.length < 3) continue
        pours.push({ net, layer, name: String(pour?.body?.name ?? ''), poly: ring, actual: true })
      }
    } else if (r.type === 'POUR' && r.body !== null) {
      // 设计区域 —— 只在拿不到 POURED 时作为兜底（标记 actual:false，
      // 让调用方知道这是「设计意图」不是「实际铜皮」）
      const poly = polygonOf(r.body.path)
      if (poly.length >= 3) {
        pours.push({
          net: String(r.body.netName ?? ''),
          layer: Number(r.body.layerId ?? 1),
          name: String(r.body.name ?? ''),
          poly,
          actual: false,
        })
      }
    }
  }

  const nets = [...new Set([...pads.map((p) => p.net), ...lines.map((l) => l.net), ...vias.map((v) => v.net), ...pours.map((p) => p.net)].filter((n) => n !== ''))]
  return { pads, lines, vias, pours, nets }
}

/**
 * 点到线段的最近距离平方。
 */
function pointSegDist2(px, py, x1, y1, x2, y2) {
  const vx = x2 - x1
  const vy = y2 - y1
  const len2 = vx * vx + vy * vy
  if (len2 === 0) return d2(px, py, x1, y1)
  let t = ((px - x1) * vx + (py - y1) * vy) / len2
  t = Math.max(0, Math.min(1, t))
  return d2(px, py, x1 + t * vx, y1 + t * vy)
}

/**
 * 分析每个网络的物理连通性。
 *
 * 节点：焊盘 / 过孔 / 线段端点
 * 连边：
 *   - 线段两端点互连
 *   - 端点落在焊盘矩形内（带容差）→ 连到焊盘
 *   - 端点落在过孔半径内 → 连到过孔
 *   - 过孔跨层：同一过孔节点本身即跨层
 *   - 焊盘（通孔）跨层
 *
 * @param {object} geo collectGeometry 的结果
 * @param {object} opts { tolMil }
 * @returns {{nets:Array<{net:string, pads:number, groups:number, floating:string[]}>, floatingPads:string[]}}
 */
export function analyzeConnectivity(geo, { tolMil = 1 } = {}) {
  const { pads, lines, vias, pours = [] } = geo
  const out = []
  const floatingPads = []

  // 空网络焊盘：完全没有网络（真实案例 U2-7）
  for (const p of pads) {
    if (p.net === '') floatingPads.push(`${p.ref}-${p.num}`)
  }

  const netsToCheck = [...new Set(pads.map((p) => p.net).filter((n) => n !== ''))]
  // **评审 H2（性能）**：旧实现对**每个网络**都重新 `filter` 全量数组
  // （O(网络数 × 图元总数)），且线段两两比较是 O(n²)。
  // 实测单网络 3200 焊盘 → 1896ms。GND 这类大地网络图元最多，恰好是最坏输入。
  // → 先按 net 分组一次（Map），避免重复 filter。
  const byNet = new Map()
  const bucket = (net) => { if (!byNet.has(net)) byNet.set(net, { pads: [], lines: [], vias: [], pours: [] }); return byNet.get(net) }
  for (const p of pads) bucket(p.net).pads.push(p)
  for (const l of lines) bucket(l.net).lines.push(l)
  for (const v of vias) bucket(v.net).vias.push(v)
  for (const p of pours) bucket(p.net).pours.push(p)

  for (const net of netsToCheck) {
    const g = bucket(net)
    const netPads = g.pads
    const netLines = g.lines
    const netVias = g.vias
    // **评审 CRITICAL-2（回归）**：`collectGeometry` 标了 `actual`，但这里从头到尾
    // 没读它 —— POUR 设计区域（整板内缩 12mil 的多边形）照样参与 union，
    // 第 4 轮声称修掉的「GND 永远连通」漏报**依然存在**。
    // 实测：两个 GND 焊盘各在一块物理分离的 POURED 铜皮上、无走线无过孔 →
    //   用 POUR：groups=1（**假 PASS**，悬空列表为空）
    //   用 POURED：groups=2（正确报悬空）
    // 真实板 A 也漏报 1 个 GND 断网（9 个焊盘不在任何实际铜皮内）。
    //
    // → 只用**实际铜皮**（actual === true）做连通判定；设计区域只留在 evidence 里。
    const netPours = g.pours.filter((p) => p.actual === true)
    const designPours = g.pours.filter((p) => p.actual !== true)
    const dsu = new DSU()

    // 节点：焊盘（通孔焊盘用一个节点代表所有层）
    for (const p of netPads) dsu.add(p.key)
    for (const v of netVias) dsu.add(`V:${v.x}:${v.y}`)
    const segNodes = netLines.map((l, i) => ({ l, a: `S:${i}:a`, b: `S:${i}:b` }))
    for (const s of segNodes) { dsu.add(s.a); dsu.add(s.b); dsu.union(s.a, s.b) }

    // ── 空间索引：把焊盘/过孔按网格分桶，避免 O(线段 × 焊盘) ──
    //
    // **评审 CRITICAL-1（回归）**：旧代码写死 `CELL = Math.max(tolMil * 4, 40)`，
    // 注释说「按最大焊盘半宽 + 容差的 2 倍」但实际没算。`near()` 只扫 3×3 邻域，
    // 最远够到 2×CELL = 80mil —— 焊盘半宽 + 容差 > 80mil 时，走线端点压在焊盘内
    // 却不在邻域里 → **漏连边**（假「物理未连通」）。
    // 实测：焊盘 ≥164mil（4.2mm）全部漏判；真实板最大 70.9mil 侥幸没越界。
    // 大电流端子 / 屏蔽罩 / QFN 散热盘都可能超过这个尺寸。
    //
    // 正确做法：CELL 按**实际最大尺寸**算，保证 3×3 邻域覆盖「最大焊盘半宽 + 容差」。
    let maxReach = tolMil
    for (const p of netPads) {
      const r = Math.max(p.hw ?? 0, p.hh ?? 0) + tolMil
      if (r > maxReach) maxReach = r
    }
    for (const v of netVias) {
      const r = (v.r ?? 0) + tolMil
      if (r > maxReach) maxReach = r
    }
    // 3×3 邻域覆盖半径 = CELL（邻域中心到边界）→ CELL ≥ maxReach 即可
    const CELL = Math.max(maxReach * 1.5, tolMil * 4, 40)
    const padGrid = new Map()
    const cellKey = (x, y) => `${Math.floor(x / CELL)}:${Math.floor(y / CELL)}`
    const addToGrid = (grid, x, y, item) => {
      const k = cellKey(x, y)
      if (!grid.has(k)) grid.set(k, [])
      grid.get(k).push(item)
    }
    for (const p of netPads) addToGrid(padGrid, p.x, p.y, p)
    const viaGrid = new Map()
    for (const v of netVias) addToGrid(viaGrid, v.x, v.y, v)
    /** 遍历点 (x,y) 所在网格及其 8 邻域。 */
    const near = (grid, x, y, fn) => {
      const gx = Math.floor(x / CELL)
      const gy = Math.floor(y / CELL)
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          const list = grid.get(`${gx + dx}:${gy + dy}`)
          if (list !== undefined) for (const it of list) fn(it)
        }
      }
    }
    /**
     * 遍历线段**实际经过**的网格（按步长采样）及其 8 邻域。
     *
     * **评审发现的 H2 缺陷续**：旧实现用「线段包围盒 ± CELL」查网格，
     * 对**长斜线**会漏判 —— 焊盘登记在它自己的格子里，而斜线只经过其中一部分；
     * 反之 bbox 很大时又会把不相关的格子全扫一遍（性能浪费）。
     * 实测 fuzz #368：seg5（439,628→159,347 长斜线）压到 U4（距离 4mil < reach 14mil）
     * 却被漏掉 → 网格版 groups=5 而 naive=6。
     *
     * 改为沿线段采样 + 3×3 邻域，保证「焊盘距离线段 ≤ reach」时必然被找到。
     */
    const nearSeg = (grid, x1, y1, x2, y2, fn) => {
      const len = Math.hypot(x2 - x1, y2 - y1)
      const steps = Math.max(1, Math.ceil(len / (CELL / 4)))
      const seen = new Set()
      for (let k = 0; k <= steps; k++) {
        const t = k / steps
        const x = x1 + (x2 - x1) * t
        const y = y1 + (y2 - y1) * t
        const gx = Math.floor(x / CELL)
        const gy = Math.floor(y / CELL)
        for (let dx = -1; dx <= 1; dx++) {
          for (let dy = -1; dy <= 1; dy++) {
            const key = `${gx + dx}:${gy + dy}`
            if (seen.has(key)) continue
            seen.add(key)
            const list = grid.get(key)
            if (list !== undefined) for (const it of list) fn(it)
          }
        }
      }
    }

    // 端点 ↔ 焊盘 / 过孔
    for (const s of segNodes) {
      for (const [ex, ey] of [[s.l.x1, s.l.y1], [s.l.x2, s.l.y2]]) {
        if (!Number.isFinite(ex) || !Number.isFinite(ey)) continue
        near(padGrid, ex, ey, (p) => {
          if (p.layer !== s.l.layer && !p.through) return
          if (Math.abs(ex - p.x) <= p.hw + tolMil && Math.abs(ey - p.y) <= p.hh + tolMil) dsu.union(s.a, p.key)
        })
        near(viaGrid, ex, ey, (v) => {
          if (d2(ex, ey, v.x, v.y) <= (v.r + tolMil) ** 2) dsu.union(s.a, `V:${v.x}:${v.y}`)
        })
      }
      // 线段中段压到焊盘/过孔也算连通（常见：走线穿过焊盘）
      nearSeg(padGrid, s.l.x1, s.l.y1, s.l.x2, s.l.y2, (p) => {
        if (p.layer !== s.l.layer && !p.through) return
        const dist2 = pointSegDist2(p.x, p.y, s.l.x1, s.l.y1, s.l.x2, s.l.y2)
        const reach = Math.min(p.hw, p.hh) + tolMil
        if (dist2 <= reach * reach) dsu.union(s.a, p.key)
      })
      nearSeg(viaGrid, s.l.x1, s.l.y1, s.l.x2, s.l.y2, (v) => {
        const dist2 = pointSegDist2(v.x, v.y, s.l.x1, s.l.y1, s.l.x2, s.l.y2)
        if (dist2 <= (v.r + tolMil) ** 2) dsu.union(s.a, `V:${v.x}:${v.y}`)
      })
    }

    // 铺铜：落在同一块铺铜里的同网络节点全部连通
    // （电源/地主要靠铺铜连，不靠走线 —— 不建模铺铜会把 GND 误判成 4 组）
    for (const pour of netPours) {
      const inside = []
      for (const p of netPads) {
        if (p.layer !== pour.layer && !p.through) continue
        if (pointInPolygon(p.x, p.y, pour.poly)) inside.push(p.key)
      }
      for (const v of netVias) {
        if (pointInPolygon(v.x, v.y, pour.poly)) inside.push(`V:${v.x}:${v.y}`)
      }
      for (const s of segNodes) {
        if (s.l.layer !== pour.layer) continue
        if (pointInPolygon(s.l.x1, s.l.y1, pour.poly)) inside.push(s.a)
        if (pointInPolygon(s.l.x2, s.l.y2, pour.poly)) inside.push(s.b)
      }
      for (let i = 1; i < inside.length; i++) dsu.union(inside[0], inside[i])
    }

    // 线段之间：端点重合即连通
    //
    // **评审 H2**：旧实现是 O(n²) 双重循环（3200 条线段 → 500 万次比较）。
    //
    // **评审发现的 H2 缺陷（我自己的修复引入的回归）**：
    // 第一版优化按「**端点**网格」建索引，候选集只覆盖两种情况：
    //   1. A 的端点 3×3 邻域里出现过的线段
    //   2. A 的包围盒 ± tolMil 覆盖的网格里的线段
    // 漏掉：**A 的端点落在 B 的中段，而 B 的两个端点都离 A 很远**
    //（不在 A 的邻域、也不在 A 的 bbox 里）→ B 永远不是候选 → 这一对从未被比较。
    //
    // 最小复现（已实测）：T 型连接（支线起点精确落在主干线上，距离 0.000000）
    //   顺序 1 → groups=2 + 假悬空 ["U2-1"]；对调顺序 → groups=1（正确）
    // 即**同一块板仅因记录顺序不同就得出不同结论** —— 不稳定判据。
    // 随机 fuzz 400 例中 8 例不一致（网格版多报 1 组 → 多报假悬空焊盘）。
    //
    // **正确做法**：线段索引必须覆盖**线段本身经过的所有网格**（不只是端点）。
    // 这样「A 的端点落在 B 中段」时，A 端点所在网格必然在 B 的覆盖集里。
    const segGrid = new Map()
    /** 把一条线段按步长采样，覆盖它经过的所有网格（长斜线不能只登记两端）。 */
    const registerSeg = (i, l) => {
      if (!Number.isFinite(l.x1) || !Number.isFinite(l.y1) || !Number.isFinite(l.x2) || !Number.isFinite(l.y2)) return
      const len = Math.hypot(l.x2 - l.x1, l.y2 - l.y1)
      // 步长 ≤ CELL/4 —— 更密的采样保证「A 端点落在 B 中段」时，
      // A 端点所在网格必然在 B 的覆盖集里（fuzz 400 例验证：8/400 → 0/400）。
      const steps = Math.max(1, Math.ceil(len / (CELL / 4)))
      const seen = new Set()
      // 沿法线方向也各扩 1 格：线段宽度与容差可能让邻格里的点也算「压到」
      for (let k = 0; k <= steps; k++) {
        const t = k / steps
        const x = l.x1 + (l.x2 - l.x1) * t
        const y = l.y1 + (l.y2 - l.y1) * t
        const key = cellKey(x, y)
        if (seen.has(key)) continue
        seen.add(key)
        if (!segGrid.has(key)) segGrid.set(key, [])
        segGrid.get(key).push(i)
      }
    }
    for (const [i, s] of segNodes.entries()) registerSeg(i, s.l)

    const tol2 = tolMil * tolMil
    const compared = new Set()
    for (const [i, sI] of segNodes.entries()) {
      const A = sI.l
      // 收集 A 的**端点**所在网格 3×3 邻域里的线段 ——
      // 索引已按「线段经过的网格」建好，所以 B 端点落在 A 中段时也会被找到
      const candidates = new Set()
      for (const [ax, ay] of [[A.x1, A.y1], [A.x2, A.y2]]) {
        if (!Number.isFinite(ax) || !Number.isFinite(ay)) continue
        const gx = Math.floor(ax / CELL)
        const gy = Math.floor(ay / CELL)
        for (let dx = -1; dx <= 1; dx++) {
          for (let dy = -1; dy <= 1; dy++) {
            const list = segGrid.get(`${gx + dx}:${gy + dy}`)
            if (list !== undefined) for (const j of list) if (j !== i) candidates.add(j)
          }
        }
      }
      // 「A 的端点落在 B 中段」—— B 的端点可能离 A 很远，但 B 必然经过 A 端点所在网格
      // （上面的索引已覆盖）；这里再补 A 的 bbox 覆盖的网格，兜住「B 端点在 A 中段」的情况
      const minX = Math.min(A.x1, A.x2) - tolMil, maxX = Math.max(A.x1, A.x2) + tolMil
      const minY = Math.min(A.y1, A.y2) - tolMil, maxY = Math.max(A.y1, A.y2) + tolMil
      const gx0 = Math.floor(minX / CELL), gx1 = Math.floor(maxX / CELL)
      const gy0 = Math.floor(minY / CELL), gy1 = Math.floor(maxY / CELL)
      for (let gx = gx0; gx <= gx1; gx++) {
        for (let gy = gy0; gy <= gy1; gy++) {
          const list = segGrid.get(`${gx}:${gy}`)
          if (list !== undefined) for (const j of list) if (j !== i) candidates.add(j)
        }
      }
      for (const j of candidates) {
        const pairKey = i < j ? `${i}:${j}` : `${j}:${i}`
        if (compared.has(pairKey)) continue
        compared.add(pairKey)
        const sJ = segNodes[j]
        const B = sJ.l
        if (A.layer !== B.layer) continue
        // 端点重合
        for (const [ax, ay] of [[A.x1, A.y1], [A.x2, A.y2]]) {
          for (const [bx, by] of [[B.x1, B.y1], [B.x2, B.y2]]) {
            if (d2(ax, ay, bx, by) <= tol2) dsu.union(sI.a, sJ.a)
          }
        }
        // 端点落在对方线段上
        for (const [ax, ay] of [[A.x1, A.y1], [A.x2, A.y2]]) {
          if (pointSegDist2(ax, ay, B.x1, B.y1, B.x2, B.y2) <= tol2) dsu.union(sI.a, sJ.a)
        }
        for (const [bx, by] of [[B.x1, B.y1], [B.x2, B.y2]]) {
          if (pointSegDist2(bx, by, A.x1, A.y1, A.x2, A.y2) <= tol2) dsu.union(sI.a, sJ.a)
        }
      }
    }

    // 只统计「焊盘」分属几个组
    const padGroups = new Map()
    for (const p of netPads) {
      const root = dsu.find(p.key)
      if (!padGroups.has(root)) padGroups.set(root, [])
      padGroups.get(root).push(`${p.ref}-${p.num}`)
    }
    const groups = [...padGroups.values()]
    out.push({
      net,
      pads: netPads.length,
      lines: netLines.length,
      vias: netVias.length,
      groups: groups.length,
      floating: groups.length > 1 ? groups.slice(1).flat() : [],
    })
  }

  return { nets: out, floatingPads }
}

/** 便捷入口：从文本解析并分析。 */
export function connectivityFromText(text, opts) {
  const records = String(text ?? '').split('\n').map(parseRecord).filter((r) => r !== null)
  return analyzeConnectivity(collectGeometry(records), opts)
}
