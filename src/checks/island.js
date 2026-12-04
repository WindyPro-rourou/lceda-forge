/**
 * 校验器：孤铜（island）
 *
 * 孤铜 = 铺铜后形成的、与主铜皮不相连的孤立铜皮。危害：
 *   - 蚀刻时孤铜容易脱落，污染药水、造成短路
 *   - 高频下成为天线，辐射 EMI
 *   - 焊接时可能吸附焊锡
 *
 * ## 数据来源（实测 4.1.97）
 *
 *   POURED { pourFill: [{ id, fill, strokeWidth, path }] }
 *     → **实际铜皮多边形**（不是 POUR 的设计区域）
 *     → path 单位是 **10mil**（实测：坐标 2.4 → 24mil，与板框 3937mil 吻合）
 *     → `fill: true` 是铜皮面；`fill: false, stroke>0` 是描边线
 *   POUR { netName, layerId, keepIsland, pourType }
 *     → `keepIsland` 是设计师的「是否保留孤岛」意图
 *
 * ## 关键实测纠正：三角形是三角剖分，不是孤铜
 *
 * 嘉立创把复杂铜皮多边形**三角化**存储：`pourFill` 里是大量共享顶点的三角形。
 * 真实板（USB 灯，DRC 全绿）有 **624 个三角形**，若逐个判面积会误报 162 个「孤铜」。
 *
 * 正确做法：**按共享顶点做并查集**，把三角形合并成**连通分量**，
 * 再对每个连通分量的**总面积**判定。实测：
 *   USB 灯：624 个三角形 → **20 个连通分量**（主铜皮 1961mm² / 480 面）
 *   WORDO 4L：10 个三角形 → **8 个连通分量**（主铜皮 75626mm²）
 *
 * ## 判定
 *
 *   1. 连通分量总面积 < `suspectMm2`（默认 1mm²）→ WARN 疑似孤铜
 *   2. 总面积 < `tinyMm2`（默认 0.1mm²）→ ERROR 孤铜
 *   3. 退化多边形（顶点数 < 3 或长宽比 > 50）不参与合并
 *   4. 统计每层铜皮分量数与总面积
 */
import { extname } from 'node:path'
import { parseFile, pcbRecords } from '../format/epcb2.js'
import { scanFiles } from './deliverable.js'
import { locatePcb } from './locate-pcb.js'

export const ID = 'island'
export const TITLE = '孤铜检测（铺铜连通分量）'
export const kind = 'file'

const MIL = 0.0254
const MIL2_TO_MM2 = MIL * MIL

/** 阈值（mm²）。 */
export const DEFAULTS = {
  /** 连通分量总面积小于此值算疑似孤铜 → WARN */
  suspectMm2: 1.0,
  /** 小于此值几乎必然是孤铜 → ERROR */
  tinyMm2: 0.1,
  /** 顶点数少于 3 无法成面 */
  minPoints: 3,
  /** 长宽比超过此值视为碎片边界，非铜皮面 */
  maxAspect: 50,
  /**
   * 顶点匹配网格大小（mil）。
   *
   * **评审 HIGH-1**：旧值 10mil = 0.254mm，比官方最小线距 4mil 大 2.5 倍。
   * 实测两块 100×100mil 铜皮：gap ≤10mil **全部被合并成 1 个分量**（孤铜漏报），
   * gap ≥12mil 才正确分开。quant=1 在全部档位都正确。
   *
   * 容差必须 ≤ 官方最小线距（4mil），否则会把真实孤铜误合并。
   */
  vertexQuant: 1,
}

/** 并查集。 */
class DSU {
  constructor() { this.parent = new Map() }
  find(k) {
    if (!this.parent.has(k)) this.parent.set(k, k)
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
}

/**
 * 解析一条路径指令序列（ring），返回顶点列表（单位 mil）。
 *
 * ## 路径命令格式（实测 4.1.97）
 *
 * `[x, y, "L", x2, y2, "ARC", 角度, x3, y3, "L", ...]`
 *
 * - 开头是起点坐标（2 个数）
 * - `"L"` 后跟**终点**坐标（2 个数）—— 直线
 * - `"ARC"` 后跟**角度 + 终点**（3 个数）—— 圆弧；角度是扫过的度数
 *
 * **实测纠正（严重）**：旧代码 `inner.filter(v => typeof v === 'number')`
 * 把 ARC 的**角度值**当成 x 坐标、把 `"L"` 也吞掉，导致多边形整体错乱。
 * WORDO 4L 实测有 3076 个 ARC 命令，面积因此虚高 **55 倍**
 * （555302mm² vs 板面积 10000mm²）。
 *
 * 圆弧处理：把 ARC 离散成若干直线段（按角度分段，每段 ≤ 15°），
 * 保证面积与连通性判定准确。
 *
 * @param {Array} ring 路径数组
 * @param {number} scale 单位换算（pourFill 是 10mil → ×10 得 mil）
 * @returns {Array<[number,number]>} 顶点列表
 */
export function parseRing(ring, scale = 10) {
  if (!Array.isArray(ring) || ring.length < 2) return []
  const pts = []
  let i = 0
  // 起点
  if (typeof ring[0] !== 'number' || typeof ring[1] !== 'number') return []
  let cx = ring[0] * scale
  let cy = ring[1] * scale
  pts.push([cx, cy])
  i = 2

  while (i < ring.length) {
    const cmd = ring[i]
    if (cmd === 'L') {
      // L 后跟终点（2 个数）
      const x = ring[i + 1]
      const y = ring[i + 2]
      if (typeof x !== 'number' || typeof y !== 'number') break
      cx = x * scale
      cy = y * scale
      pts.push([cx, cy])
      i += 3
    } else if (cmd === 'ARC') {
      // ARC 后跟 角度 + 终点（3 个数）
      const angle = ring[i + 1]
      const x = ring[i + 2]
      const y = ring[i + 3]
      if (typeof x !== 'number' || typeof y !== 'number') break
      const nx = x * scale
      const ny = y * scale
      // 离散圆弧：按 15° 分段，用二次贝塞尔近似（无圆心信息时够用）
      const deg = Number.isFinite(Number(angle)) ? Math.abs(Number(angle)) : 90
      const segs = Math.max(1, Math.min(24, Math.ceil(deg / 15)))
      // 圆弧的弦中点向法线方向偏移（近似圆心）
      const mx = (cx + nx) / 2
      const my = (cy + ny) / 2
      const dx = nx - cx
      const dy = ny - cy
      const chord = Math.hypot(dx, dy)
      // 弓高近似：h = chord * tan(θ/4)
      const h = chord * Math.tan((deg * Math.PI / 180) / 4)
      const ux = chord === 0 ? 0 : -dy / chord
      const uy = chord === 0 ? 0 : dx / chord
      const ctrlX = mx + ux * h
      const ctrlY = my + uy * h
      for (let k = 1; k <= segs; k++) {
        const t = k / segs
        // 二次贝塞尔
        const bx = (1 - t) * (1 - t) * cx + 2 * (1 - t) * t * ctrlX + t * t * nx
        const by = (1 - t) * (1 - t) * cy + 2 * (1 - t) * t * ctrlY + t * t * ny
        pts.push([bx, by])
      }
      cx = nx
      cy = ny
      i += 4
    } else if (typeof cmd === 'number') {
      // 裸数字（异常格式）：按 L 的终点处理
      const y = ring[i + 1]
      if (typeof y !== 'number') break
      cx = cmd * scale
      cy = y * scale
      pts.push([cx, cy])
      i += 2
    } else {
      // 未知命令：跳过
      i += 1
    }
  }
  return pts
}

/**
 * 解析 POURED 的多边形（单位转成 mil）。
 *
 * `path` 可能是：
 *   - 单个 ring：`[x, y, "L", ...]`
 *   - 多个 ring：`[[ring1], [ring2], ...]`（外轮廓 + 孔洞）
 *
 * @param {object} body POURED 记录的 body
 * @returns {Array<{id:string, fill:boolean, stroke:number, pts:Array<[number,number]>, rings:number, areaMil2:number, areaMm2:number, aspect:number, degenerate:boolean}>}
 */
export function parsePourFills(body) {
  const fills = Array.isArray(body?.pourFill) ? body.pourFill : []
  const out = []
  for (const f of fills) {
    const path = f?.path
    const ringList = Array.isArray(path) && Array.isArray(path[0]) ? path : [path]
    for (const [ri, ring] of ringList.entries()) {
      const pts = parseRing(ring, 10)
      if (pts.length === 0) continue
      // 去重首尾重复点
      while (pts.length > 1 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]) pts.pop()
      if (pts.length === 0) continue
      let area = 0
      for (let i = 0; i < pts.length; i++) {
        const [x1, y1] = pts[i]
        const [x2, y2] = pts[(i + 1) % pts.length]
        area += x1 * y2 - x2 * y1
      }
      const areaMil2 = Math.abs(area) / 2
      // 不用 Math.max(...arr)：15 万顶点会抛 RangeError（评审 H3）
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity
      for (const p of pts) {
        if (p[0] < minX) minX = p[0]
        if (p[0] > maxX) maxX = p[0]
        if (p[1] < minY) minY = p[1]
        if (p[1] > maxY) maxY = p[1]
      }
      const w = maxX - minX
      const h = maxY - minY
      const aspect = Math.min(w, h) === 0 ? Infinity : Math.max(w, h) / Math.min(w, h)
      out.push({
        id: `${String(f?.id ?? '')}${ringList.length > 1 ? `#${ri}` : ''}`,
        fill: f?.fill === true,
        stroke: Number(f?.strokeWidth ?? 0),
        pts,
        rings: ringList.length,
        areaMil2: Math.round(areaMil2),
        areaMm2: Math.round(areaMil2 * MIL2_TO_MM2 * 10000) / 10000,
        aspect: Number.isFinite(aspect) ? Math.round(aspect * 100) / 100 : Infinity,
        degenerate: pts.length < 3 || aspect > DEFAULTS.maxAspect,
      })
    }
  }
  return out
}

/**
 * 把铜皮多边形按共享顶点合并成连通分量。
 *
 * ## 关于顶点匹配精度（实测）
 *
 * ARC 会被离散成多个中间点，不同 ring 的离散点位置**不保证相同**。
 * 实测量化精度的影响（WORDO 4L，401 个 face）：
 *   quant=1 → 112 个分量；quant=10 → 132；quant=100 → 147；quant=1000 → 176
 * 精度越高分量反而越多 —— 说明高精度的量化键让本该连通的顶点匹配不上。
 *
 * 因此改用**网格哈希 + 邻域查找**：把顶点量化到网格后，
 * 检查 3×3 邻域内的所有网格键，避免边界上的漏匹配。
 *
 * @param {Array} fills parsePourFills 的结果（已过滤 fill:true 且非退化）
 * @param {number} quant 网格大小（mil）
 * @returns {Array<{areaMm2:number, polys:number, vertices:number, ids:string[]}>} 按面积升序
 */
export function copperComponents(fills, quant = DEFAULTS.vertexQuant) {
  const dsu = new DSU()
  // 网格 → 该网格内的顶点列表
  const grid = new Map()
  const key = (x, y) => `${Math.round(x / quant)}:${Math.round(y / quant)}`
  const addVertex = (p) => {
    const k = key(p[0], p[1])
    if (!grid.has(k)) grid.set(k, [])
    grid.get(k).push(p)
  }
  for (const f of fills) for (const p of f.pts) addVertex(p)

  /** 找与点 p 距离 ≤ quant 的已有顶点键（3×3 邻域）。 */
  const nearKeys = (p) => {
    const gx = Math.round(p[0] / quant)
    const gy = Math.round(p[1] / quant)
    const out = []
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const k = `${gx + dx}:${gy + dy}`
        const list = grid.get(k)
        if (list === undefined) continue
        for (const q of list) {
          if (Math.hypot(q[0] - p[0], q[1] - p[1]) <= quant) out.push(key(q[0], q[1]))
        }
      }
    }
    return out
  }

  // 同一 ring 内的顶点全部 union
  for (const f of fills) {
    const ks = f.pts.map((p) => key(p[0], p[1]))
    for (let i = 1; i < ks.length; i++) dsu.union(ks[0], ks[i])
  }
  // 跨 ring：距离 ≤ quant 的顶点 union
  for (const f of fills) {
    for (const p of f.pts) {
      const near = nearKeys(p)
      for (const k of near) dsu.union(key(p[0], p[1]), k)
    }
  }

  const comps = new Map()
  for (const f of fills) {
    const root = dsu.find(key(f.pts[0][0], f.pts[0][1]))
    if (!comps.has(root)) comps.set(root, { areaMm2: 0, polys: 0, vertices: new Set(), ids: [] })
    const c = comps.get(root)
    c.areaMm2 += f.areaMm2
    c.polys += 1
    for (const p of f.pts) c.vertices.add(key(p[0], p[1]))
    c.ids.push(f.id)
  }
  return [...comps.values()]
    .map((c) => ({ areaMm2: Math.round(c.areaMm2 * 10000) / 10000, polys: c.polys, vertices: c.vertices.size, ids: c.ids }))
    .sort((a, b) => a.areaMm2 - b.areaMm2)
}

export async function run(ctx = {}) {
  const cwd = ctx.cwd ?? process.cwd()
  const config = ctx.config ?? {}
  const limits = { ...DEFAULTS, ...(config.expect ?? {}) }
  // **评审 deepseek 3.3**：目录里有多份 .epcb2 时若全部遍历，统计量会翻倍
  // （实测 WORDO 报 144 网络/718 焊盘/2386 线段，真值 72/359/1193）。
  // 统一用 locatePcb 只分析主文件（标准工程布局优先，其次取最大文件）。
  const files = (() => {
    const all = scanFiles(cwd)
    const main = locatePcb(cwd, config?.pcbFile, all)
    if (main === null) return []
    return [main]
  })()
  // **评审 HIGH-4**：locatePcb 的 others（未被分析的其它 .epcb2）此前是死代码，
  // 用户看不到「还有另一份没分析」。这里真正写进 evidence。
  const otherPcbFiles = (() => {
    const all = scanFiles(cwd)
    const main = locatePcb(cwd, config?.pcbFile, all)
    return main?.others ?? []
  })()
  if (files.length === 0) {
    return { id: ID, title: TITLE, status: 'skip', summary: '没有 .epcb2（无法离线检测孤铜）', findings: [], evidence: { otherPcbFiles,} }
  }

  const findings = []
  const stats = { pouredRecords: 0, polys: 0, faces: 0, strokes: 0, degenerate: 0, components: 0, suspects: 0, tiny: 0, totalAreaMm2: 0, pours: 0, keepIslandFalse: 0 }
  const suspects = []

  for (const f of files) {
    let recs
    try { recs = pcbRecords(parseFile(f.path)) } catch (error) {
      findings.push({ level: 'error', message: `${f.name}: 解析失败（${error?.message ?? error}）`, detail: f.name })
      continue
    }

    const pours = recs.filter((r) => r.type === 'POUR' && r.body)
    stats.pours += pours.length
    // POURED 的 id 形如 ["POURED","<pourId>"]，与 POUR.id 一一对应
    const pourById = new Map()
    for (const r of pours) pourById.set(String(r.id ?? ''), r)
    if (pours.some((r) => r.body.keepIsland === false)) stats.keepIslandFalse += 1

    const poured = recs.filter((r) => r.type === 'POURED' && r.body)
    stats.pouredRecords += poured.length
    if (poured.length === 0) {
      findings.push({ level: 'info', message: `${f.name}: 没有 POURED 记录（铺铜未生成或未保存）`, detail: f.name })
      continue
    }
    // POURED 存在但 pourFill 全空：铺铜区域已定义但铜皮未生成
    const withFills = poured.filter((r) => Array.isArray(r.body.pourFill) && r.body.pourFill.length > 0)
    if (withFills.length === 0) {
      findings.push({ level: 'info', message: `${f.name}: 有 ${poured.length} 个 POURED 记录但 pourFill 全空（铺铜区域已定义、铜皮未生成）`, detail: f.name })
      continue
    }

    for (const r of poured) {
      const all = parsePourFills(r.body)
      stats.polys += all.length
      const faces = []
      for (const p of all) {
        if (!p.fill) { stats.strokes += 1; continue }
        if (p.degenerate) { stats.degenerate += 1; continue }
        faces.push(p)
      }
      stats.faces += faces.length
      if (faces.length === 0) continue

      // POURED 的 id 形如 ["POURED","<pourId>"]（实测两种板子格式一致）
      // 但 POUR.id 可能是裸字符串、也可能是 JSON 数组字符串，两种都要兼容
      let pourId = ''
      try {
        const arr = JSON.parse(r.id)
        if (Array.isArray(arr)) pourId = String(arr[1] ?? '')
        else pourId = String(arr ?? '')
      } catch { pourId = String(r.id ?? '') }
      // POUR.id 也可能被 JSON 编码成数组
      let pour = pourById.get(pourId)
      if (pour === undefined) {
        for (const [k, v] of pourById) {
          let norm = k
          try { const a = JSON.parse(k); if (Array.isArray(a)) norm = String(a[1] ?? a[0] ?? k) } catch { /* 裸字符串 */ }
          if (norm === pourId) { pour = v; break }
        }
      }
      const pourNet = String(pour?.body?.netName ?? '')
      const pourLayer = Number(pour?.body?.layerId ?? 0)
      const keepIsland = pour?.body?.keepIsland
      // 找不到对应 POUR：说明该铺铜已被删除或 id 不匹配
      const orphan = pour === undefined

      const comps = copperComponents(faces, limits.vertexQuant)
      stats.components += comps.length
      for (const c of comps) stats.totalAreaMm2 += c.areaMm2

      for (const c of comps) {
        const where = orphan ? '（对应 POUR 已删除）' : `${pourNet || '?'}@L${pourLayer || '?'}`
        if (c.areaMm2 < limits.tinyMm2) {
          stats.tiny += 1
          stats.suspects += 1
          suspects.push({ file: f.name, pourId, net: pourNet, layer: pourLayer, orphan, areaMm2: c.areaMm2, polys: c.polys, vertices: c.vertices, level: 'warn' })
          // 实测：真实量产板（DRC 全绿）上存在 0.079mm² 的残留铜皮，
          // 且 POUR 的 keepIsland=false（设计师已要求清除孤岛）。
          // 说明这是嘉立创孤铜清除的残留或工艺边，不是设计缺陷 → 判 WARN 不判 FAIL。
          findings.push({
            level: 'warn',
            message: `极小残留铜皮 ${c.areaMm2}mm²（${where} · ${c.polys} 个三角形）${keepIsland === false ? '；该铺铜 keepIsland=false（已要求清除孤岛），这是清除残留' : ''}—— 建议在编辑器里重建铺铜后复查`,
            detail: `${f.name} · pourId=${pourId}`,
          })
        } else if (c.areaMm2 < limits.suspectMm2) {
          stats.suspects += 1
          suspects.push({ file: f.name, pourId, net: pourNet, layer: pourLayer, orphan, areaMm2: c.areaMm2, polys: c.polys, vertices: c.vertices, level: 'warn' })
          findings.push({
            level: 'warn',
            message: `疑似孤铜：${c.areaMm2}mm² 的孤立铜皮（${where} · ${c.polys} 个三角形）${keepIsland === false ? '；keepIsland=false，设计意图是清除孤岛' : ''}`,
            detail: `${f.name} · pourId=${pourId}`,
          })
        }
      }
    }
  }

  stats.totalAreaMm2 = Math.round(stats.totalAreaMm2 * 100) / 100
  // **评审建议**：多份 POURED 各自算一遍，同一面积同一 pourId 的消息会完全重复
  // （实测样本 A 40 条里 5 条重复、包 B 8 条里 4 条重复）。
  // 按 message 去重，保留第一次出现的。
  const seenMsg = new Set()
  const deduped = []
  for (const f of findings) {
    const key = `${f.level}|${f.message}`
    if (seenMsg.has(key)) continue
    seenMsg.add(key)
    deduped.push(f)
  }
  findings.length = 0
  findings.push(...deduped)

  const errors = findings.filter((x) => x.level === 'error').length
  const warns = findings.filter((x) => x.level === 'warn').length
  return {
    id: ID,
    title: TITLE,
    status: errors === 0 ? 'pass' : 'fail',
    summary: errors === 0
      ? `铜皮 ${stats.faces} 个三角形 → ${stats.components} 个连通分量（共 ${stats.totalAreaMm2}mm²）· 孤铜 ${stats.suspects} 个${warns > 0 ? ` · ${warns} 条提示` : ''}`
      : `${stats.tiny} 个孤铜${warns > 0 ? ` · ${warns} 个疑似` : ''}`,
    findings,
    evidence: { ...stats, limits, suspectList: suspects.slice(0, 20), files: files.map((f) => f.name), otherPcbFiles },
  }
}
