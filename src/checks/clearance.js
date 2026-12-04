/**
 * 校验器：安全间距（CLEARANCE）
 *
 * 阈值来自嘉立创官方 wiki「PCB设计中的安全间距」：
 *   https://wiki.lceda.cn/zh-hans/design-production/pcb-design/knowledge-point/safety-spacing.html
 *
 * 官方原文要点（2026-12 核对）：
 *  - 常规 2/4 层 + 1oz 铜厚：**最小线宽线距 4mil 或 3.5mil**；
 *    但「不应挑战工艺极限，通常 ≤6mil」→ 设计建议值 6mil
 *  - 常用过孔孔径：8/16、10/20、12/24、11.8/19.7、13.8/27.6、23.6/39.4 mil
 *    （工厂钻头有固定尺寸，非标尺寸切割会有误差）
 *  - **免费打样过孔应大于 11.8/17.7 mil**
 *  - 20H 规则：电源层相对地层内缩 ≥20mil（优先 40mil），或内缩 1mm
 *  - 各类间距：导线到导线、导线到焊盘、过孔到导线、过孔到焊盘、电源爬电距离、铜皮到板框
 *
 * 本检查做四件事（全部离线，从 `.epcb2` / Gerber / PCBInfo 量）：
 *   1. **线距**：Gerber 最小圆形光圈（线宽）不得低于官方 4mil 极限
 *   2. **过孔尺寸**：钻孔不得小于免费打样下限 11.8mil；并提示非标钻头尺寸
 *   3. **铜皮到板框**：铺铜多边形到板框的最小距离（防板边露铜）
 *   4. **20H 规则**：电源层（POUR 的 netName 是电源）内缩是否 ≥20mil
 *
 * 所有阈值可在 `config.expect` 覆盖。
 */
import { readFileSync } from 'node:fs'
import { extname } from 'node:path'
import { polygonOf } from '../format/connectivity.js'
import { parseFile, pcbRecords, BOARD_OUTLINE_LAYER, polyBBox } from '../format/epcb2.js'
import { parseApertures } from '../format/gerber.js'
import { scanFiles } from './deliverable.js'
import { locatePcb } from './locate-pcb.js'

export const ID = 'clearance'
export const TITLE = '安全间距（官方 wiki 阈值）'
export const kind = 'file'

const MIL = 0.0254
const mm = (mil) => Math.round(mil * MIL * 10000) / 10000
const milOf = (v) => Math.round((v / MIL) * 100) / 100

/** 官方 wiki 阈值（mil）。 */
export const WIKI = {
  /** 工艺极限：最小线宽线距 */
  minTraceMil: 4,
  /** 设计建议：不应挑战极限 */
  adviseTraceMil: 6,
  /** 免费打样过孔下限（孔径 / 外径） */
  freeSampleViaHoleMil: 11.8,
  freeSampleViaDiaMil: 17.7,
  /** 工厂标准钻头尺寸（孔径 mil） */
  standardViaHolesMil: [8, 10, 12, 11.8, 13.8, 23.6],
  /** 20H 规则：电源层内缩 */
  pullback20HMmil: 20,
  pullbackPreferMil: 40,
  /**
   * 铜皮到板框：**只报「零内缩」**。
   *
   * 实测纠正（重要）：POUR 记录的 path 是**设计区域**，实际铜皮会再按
   * 「安全间距」规则自动内缩避让板边。真实量产板（DRC 全绿）的 POUR
   * 多边形本身就画在 12mil 内缩处 —— 那是设计师按嘉立创默认规则留的，
   * 不是缺陷。所以只有内缩 < 3mil（几乎贴边）才判 FAIL，3~20mil 只给 info。
   */
  copperToEdgeFailMil: 3,
  copperToEdgeInfoMil: 20,
}

/**
 * 铜层文件扩展名。
 *
 * **必须含 `g\d+`**（内层铜 `.G1` / `.G2` 是嘉立创常见命名）。
 * 评审 C5：`dfm.js` 原本漏了 `g\d+`，导致同一块板 `dfm` pass 而 `clearance` fail。
 * 四个检查器（clearance / dfm / design-rule / gerber-geom）统一引用此常量。
 */
export const COPPER_EXT_RE = /\.(gtl|gbl|g\d+|gl\d+|gp\d+)$/i

/**
 * 计算点集的包围盒。
 *
 * **不用 `Math.min(...pts.map(...))`**：15 万顶点的多边形会抛
 * `RangeError: Maximum call stack size exceeded`（评审 H3 实测）。
 */
export function bboxOf(pts) {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity
  for (const p of pts) {
    if (p[0] < minX) minX = p[0]
    if (p[0] > maxX) maxX = p[0]
    if (p[1] < minY) minY = p[1]
    if (p[1] > maxY) maxY = p[1]
  }
  return { minX, maxX, minY, maxY }
}

/** 电源网络名判定（用于 20H 规则）。 */
// `\b` 会漏判带后缀的网络名（GND_A / VCC_3V3 / 3V3_A），改用 (?![A-Za-z])
const POWER_NET = /^(VCC|VDD|VBUS|VIN|\+?\d+V\d*|VBAT|VSYS|VPP)(?![A-Za-z])/i
const GND_NET = /^(GND|AGND|DGND|PGND|VSS)(?![A-Za-z])/i

/**
 * 线段到多边形边界的最小距离（近似：算线段两个端点到多边形各边的最小距离）。
 */
function distPointSeg(px, py, x1, y1, x2, y2) {
  const vx = x2 - x1
  const vy = y2 - y1
  const len2 = vx * vx + vy * vy
  if (len2 === 0) return Math.hypot(px - x1, py - y1)
  let t = ((px - x1) * vx + (py - y1) * vy) / len2
  t = Math.max(0, Math.min(1, t))
  return Math.hypot(px - (x1 + t * vx), py - (y1 + t * vy))
}

export async function run(ctx = {}) {
  const cwd = ctx.cwd ?? process.cwd()
  const config = ctx.config ?? {}
  const limits = { ...WIKI, ...(config.expect ?? {}) }
  const files = scanFiles(cwd)
  // **评审 HIGH-4**：locatePcb 的 others（未被分析的其它 .epcb2）写进 evidence，
  // 让用户看到「还有另一份没分析」。
  const otherPcbFiles = locatePcb(cwd, config?.pcbFile, files)?.others ?? []
  const findings = []
  const evidence = { limits, trace: null, vias: null, pours: null, pullback: null, otherPcbFiles }

  // ── 1) 线宽/线距：Gerber 最小圆形光圈 ──
  const copper = files.filter((f) => COPPER_EXT_RE.test(f.name))
  let minTrace = null
  let minTraceFile = ''
  for (const f of copper) {
    let aps = []
    try { aps = parseApertures(readFileSync(f.path, 'utf8')) } catch { continue }
    for (const a of aps) {
      if (a.shape !== 'C') continue
      if (minTrace === null || a.a < minTrace) { minTrace = a.a; minTraceFile = f.name }
    }
  }
  if (minTrace !== null) {
    const mil = milOf(minTrace)
    evidence.trace = { minMm: minTrace, minMil: mil, file: minTraceFile }
    if (mil < limits.minTraceMil) {
      findings.push({
        level: 'error',
        message: `最小线宽 ${mil}mil（${minTrace}mm）低于官方工艺极限 ${limits.minTraceMil}mil —— 板厂可能做不出来`,
        detail: minTraceFile,
      })
    } else if (mil < limits.adviseTraceMil) {
      findings.push({
        level: 'warn',
        message: `最小线宽 ${mil}mil 处于工艺极限区（官方建议 ≤${limits.adviseTraceMil}mil）—— 量产次品率风险`,
        detail: minTraceFile,
      })
    }
  }

  // ── 2) 过孔尺寸 ──
  const pcbFiles = (() => { const p = locatePcb(cwd, config?.pcbFile, files); return p === null ? [] : [p]; })()
  let viaCount = 0
  let minHole = null
  const nonStandard = new Map()
  const pourInfo = []
  let outline = null
  for (const f of pcbFiles) {
    let recs
    try { recs = pcbRecords(parseFile(f.path)) } catch { continue }
    for (const r of recs) {
      if (r.type === 'VIA' && r.body) {
        const hole = Number(r.body.holeDiameter)
        const dia = Number(r.body.viaDiameter)
        if (!Number.isFinite(hole)) continue
        viaCount += 1
        const holeMil = milOf(hole * MIL)
        if (minHole === null || holeMil < minHole) minHole = holeMil
        if (holeMil < limits.freeSampleViaHoleMil) {
          findings.push({
            level: 'error',
            message: `过孔孔径 ${holeMil}mil 低于免费打样下限 ${limits.freeSampleViaHoleMil}mil —— 免费打样做不了`,
            detail: `${f.name} net=${r.body.netName ?? '?'}`,
          })
        }
        // 非标钻头：不在工厂标准尺寸表里（容差 0.3mil）
        const isStd = limits.standardViaHolesMil.some((s) => Math.abs(s - holeMil) <= 0.3)
        if (!isStd) nonStandard.set(holeMil, (nonStandard.get(holeMil) ?? 0) + 1)
      }
      if (r.type === 'POLY' && r.body && Number(r.body.layerId) === BOARD_OUTLINE_LAYER) {
        const box = polyBBox(r.body.path)
        if (box !== null) {
          outline = outline === null ? box : {
            minX: Math.min(outline.minX, box.minX), minY: Math.min(outline.minY, box.minY),
            maxX: Math.max(outline.maxX, box.maxX), maxY: Math.max(outline.maxY, box.maxY),
          }
        }
      }
      if (r.type === 'POUR' && r.body) {
        // **评审 deepseek 2.2**：旧实现在这里重复实现了 polygonOf（只认 L 路径），
        // 把 `["R",75,1550,2220,1535,0,0]`（USB 灯的矩形铺铜）解析成 3 个垃圾点
        // (75,1550)(2220,1535)(0,0) —— 这个「三角形」到板框 bbox 的距离恰好 15mil，
        // **纯属巧合**；真实区域是 x=75..2295、y=15..1550。
        // 统一引用 connectivity.js 的 polygonOf（支持 R 矩形 / C 圆 / L 折线）。
        const pts = polygonOf(r.body.path)
        if (pts.length >= 3) {
          pourInfo.push({
            net: String(r.body.netName ?? ''),
            layer: Number(r.body.layerId ?? 0),
            name: String(r.body.name ?? ''),
            pts,
            // 不用 Math.min/max(...arr)：15 万顶点会抛 RangeError（评审 H3）
            ...bboxOf(pts),
          })
        }
      }
    }
  }
  if (viaCount > 0) {
    evidence.vias = { count: viaCount, minHoleMil: minHole, nonStandard: Object.fromEntries(nonStandard) }
    if (nonStandard.size > 0) {
      const list = [...nonStandard.entries()].map(([h, n]) => `${h}mil×${n}`).join(', ')
      findings.push({
        level: 'warn',
        message: `${nonStandard.size} 种非标过孔孔径（${list}）—— 工厂钻头是固定尺寸，非标会有切割误差`,
        detail: `标准：${limits.standardViaHolesMil.join(' / ')} mil`,
      })
    }
  }

  // ── 3) 铜皮到板框 ──
  if (outline !== null && pourInfo.length > 0) {
    let minEdge = null
    let minEdgeNet = ''
    for (const p of pourInfo) {
      for (let i = 0; i < p.pts.length; i++) {
        const a = p.pts[i]
        const b = p.pts[(i + 1) % p.pts.length]
        // 板框四边
        const edges = [
          [outline.minX, outline.minY, outline.maxX, outline.minY],
          [outline.maxX, outline.minY, outline.maxX, outline.maxY],
          [outline.maxX, outline.maxY, outline.minX, outline.maxY],
          [outline.minX, outline.maxY, outline.minX, outline.minY],
        ]
        for (const [x1, y1, x2, y2] of edges) {
          const d = Math.min(distPointSeg(a[0], a[1], x1, y1, x2, y2), distPointSeg(b[0], b[1], x1, y1, x2, y2))
          if (minEdge === null || d < minEdge) { minEdge = d; minEdgeNet = p.net }
        }
      }
    }
    if (minEdge !== null) {
      const mil = milOf(minEdge * MIL)
      evidence.pours = { count: pourInfo.length, minToEdgeMil: mil, net: minEdgeNet }
      if (mil < limits.copperToEdgeFailMil) {
        findings.push({
          level: 'error',
          message: `铺铜区域几乎贴板框（内缩仅 ${mil}mil）—— 板边会露铜/短路`,
          detail: `net=${minEdgeNet}`,
        })
      } else if (mil < limits.copperToEdgeInfoMil) {
        findings.push({
          level: 'info',
          message: `铺铜区域到板框 ${mil}mil（设计区域边界；实际铜皮会按安全间距规则再内缩）`,
          detail: `net=${minEdgeNet} · 官方建议 ${limits.copperToEdgeInfoMil}mil 以上`,
        })
      }
    }
  }

  // ── 4) 20H 规则：电源层内缩 ──
  const powerPours = pourInfo.filter((p) => POWER_NET.test(p.net) && !GND_NET.test(p.net))
  const gndPours = pourInfo.filter((p) => GND_NET.test(p.net))
  if (outline !== null && powerPours.length > 0 && gndPours.length > 0) {
    let worst = null
    let worstNet = ''
    for (const p of powerPours) {
      const d = Math.min(
        p.minX - outline.minX, outline.maxX - p.maxX,
        p.minY - outline.minY, outline.maxY - p.maxY,
      )
      if (worst === null || d < worst) { worst = d; worstNet = p.net }
    }
    if (worst !== null) {
      const mil = milOf(worst * MIL)
      evidence.pullback = { minMil: mil, net: worstNet, powerPours: powerPours.length, gndPours: gndPours.length }
      // 20H 是**建议**而非强制：官方 wiki 说「内缩 1mm 或 ≥20mil，优先 40mil」，
      // 且「必须建立在内缩后 GND 平面仍然完整的前提下」。真实量产板用 12mil 内缩
      // （保证 GND 完整），所以只给 info，不阻断。
      if (mil < limits.pullback20HMmil) {
        findings.push({
          level: 'info',
          message: `电源层内缩 ${mil}mil < 20H 建议值 ${limits.pullback20HMmil}mil —— 边缘电场会外泄（官方建议 ${limits.pullbackPreferMil}mil；前提是内缩后 GND 平面仍完整）`,
          detail: `net=${worstNet}`,
        })
      }
    }
  }

  const errors = findings.filter((f) => f.level === 'error').length
  const warns = findings.filter((f) => f.level === 'warn').length
  const parts = []
  if (evidence.trace !== null) parts.push(`线宽 ${evidence.trace.minMil}mil`)
  if (evidence.vias !== null) parts.push(`过孔 ${evidence.vias.count} 个（最小孔 ${evidence.vias.minHoleMil}mil）`)
  if (evidence.pours !== null) parts.push(`铜皮到板框 ${evidence.pours.minToEdgeMil}mil`)
  if (evidence.pullback !== null) parts.push(`电源内缩 ${evidence.pullback.minMil}mil`)
  return {
    id: ID,
    title: TITLE,
    status: errors === 0 ? 'pass' : 'fail',
    summary: errors === 0
      ? `${parts.join(' · ')}${warns > 0 ? ` · ${warns} 条提示` : ''}`
      : `${errors} 项间距违规${warns > 0 ? ` · ${warns} 条提示` : ''}`,
    findings,
    evidence,
  }
}
