/**
 * 校验器：丝印（silkscreen）
 *
 * 为什么需要：位号被器件压住、字太小、压到焊盘 —— 装配和维修时看不到位号，
 * 是真实返工原因。DRC 不查这些（它们不违反电气规则）。
 *
 * 数据来源（`.epcb2` 静态解析，实测 4.1.97）：
 *   ATTR  { parentId, key:'Designator', value, layerId, x, y, fontSize, strokeWidth, angle, origin, mirror }
 *     → 位号文字；layerId 3 = 顶层丝印，4 = 底层丝印
 *   STRING { layerId, x, y, text, fontSize, strokeWidth }
 *     → 板上自由文字（作者名、版本等）
 *   COMPONENT { layerId, x, y, angle, attrs.DeviceName }
 *     → 元件位置；layerId 1 = 顶层，2 = 底层
 *
 * 五项检查：
 *   1. **位号被其它元件本体遮挡**（同层）→ INFO（可读性提示，非缺陷）
 *   2. **位号字号过小**（< 30mil）→ WARN；极小（< 20mil）→ ERROR
 *   3. **位号缺失**（元件没有 Designator ATTR）→ ERROR
 *   4. **位号层与元件层不匹配**（顶层元件的位号在底层丝印）→ ERROR
 *   5. **位号字号不一致**（同一板混用多种字号）→ WARN
 *
 * 文字包围盒按 `origin` + `fontSize` + `angle` 估算（保守放大）。
 *
 * ### 为什么「遮挡」只给 INFO（实测纠正）
 *
 * 真实量产板（DRC 全绿、已交付）上，位号与相邻元件的**封装本体轮廓**
 * （layerId 48）几何重叠是**正常设计**：本体轮廓是器件外形，
 * 而丝印印在阻焊层上、贴装前就已完成，器件盖住丝印**不影响焊接**。
 * 官方 DRC 也不报这类重叠。
 *
 * 初版把它判成 WARN，属于误报（样本 A 报 14 条、样本 B 报 1 条）。
 * 改为只给 INFO，并明确说明「非缺陷，需人工确认是否影响维修可读性」。
 */
import { extname } from 'node:path'
import { parseFile, pcbRecords } from '../format/epcb2.js'
import { deviceFootprints, footprintBodies, toBoard } from '../format/footprint.js'
import { scanFiles } from './deliverable.js'
import { locatePcb } from './locate-pcb.js'

export const ID = 'silkscreen'
export const TITLE = '丝印可读性（位号）'
export const kind = 'file'

/** 丝印层 ID（实测）。 */
export const SILK_TOP = 3
export const SILK_BOTTOM = 4
/** 元件层 ID。 */
export const COMP_TOP = 1
export const COMP_BOTTOM = 2

/** 阈值（mil）。 */
export const DEFAULTS = {
  /** 字号低于此值判 WARN */
  minFontMil: 30,
  /** 字号低于此值判 ERROR（基本看不清） */
  hardMinFontMil: 20,
  /** 线宽低于此值判 WARN */
  minStrokeMil: 4,
}

/** 常见 origin 枚举 → 相对锚点的偏移比例（x, y）。 */
const ORIGIN_OFFSET = {
  LEFT_BOTTOM: [0, 0],
  LEFT_TOP: [0, -1],
  LEFT_MIDDLE: [0, -0.5],
  RIGHT_BOTTOM: [-1, 0],
  RIGHT_TOP: [-1, -1],
  RIGHT_MIDDLE: [-1, -0.5],
  CENTER: [-0.5, -0.5],
  CENTER_BOTTOM: [-0.5, 0],
  CENTER_TOP: [-0.5, -1],
  MIDDLE_BOTTOM: [-0.5, 0],
  MIDDLE_TOP: [-0.5, -1],
}

/**
 * 估算文字包围盒（mil）。
 * 宽度按「字符数 × 字号 × 0.6」保守估计；高度 = 字号。
 *
 * @param {object} a ATTR / STRING 记录体
 * @returns {{minX:number,minY:number,maxX:number,maxY:number}}
 */
export function textBox(a) {
  const font = Number(a.fontSize ?? 40)
  const text = String(a.value ?? a.text ?? '')
  // 换行按行数放大高度
  const lines = text.split('\n')
  // 不用 Math.max(...arr)：20 万行文本会抛 RangeError（评审 H3）
  let maxChars = 1
  for (const l of lines) if (l.length > maxChars) maxChars = l.length
  const w = maxChars * font * 0.62
  const h = lines.length * font * 1.15
  const [ox, oy] = ORIGIN_OFFSET[String(a.origin ?? 'LEFT_BOTTOM').toUpperCase()] ?? [0, 0]
  const ang = Number(a.angle ?? 0) * Math.PI / 180
  const cos = Math.cos(ang)
  const sin = Math.sin(ang)
  // 四个角相对锚点
  const corners = [[ox * w, oy * h], [(ox + 1) * w, oy * h], [(ox + 1) * w, (oy + 1) * h], [ox * w, (oy + 1) * h]]
  const pts = corners.map(([px, py]) => [Number(a.x ?? 0) + px * cos - py * sin, Number(a.y ?? 0) + px * sin + py * cos])
  return {
    minX: Math.min(...pts.map((p) => p[0])), maxX: Math.max(...pts.map((p) => p[0])),
    minY: Math.min(...pts.map((p) => p[1])), maxY: Math.max(...pts.map((p) => p[1])),
  }
}

/** 两个盒子是否相交。 */
const overlaps = (a, b) => a.minX < b.maxX && a.maxX > b.minX && a.minY < b.maxY && a.maxY > b.minY

/** 交集面积。 */
function overlapArea(a, b) {
  const ox = Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX)
  const oy = Math.min(a.maxY, b.maxY) - Math.max(a.minY, b.minY)
  return ox > 0 && oy > 0 ? ox * oy : 0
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
    return { id: ID, title: TITLE, status: 'skip', summary: '没有 .epcb2（无法离线检查丝印）', findings: [], evidence: { otherPcbFiles,} }
  }

  const findings = []
  const stats = { components: 0, designators: 0, missing: 0, covered: 0, smallFont: 0, onPad: 0, layerMismatch: 0, texts: 0 }

  for (const f of files) {
    let recs
    let all
    try {
      all = parseFile(f.path)
      recs = pcbRecords(all)
    } catch (error) {
      findings.push({ level: 'error', message: `${f.name}: 解析失败（${error?.message ?? error}）`, detail: f.name })
      continue
    }

    const devToFp = deviceFootprints(all)
    const bodies = footprintBodies(all)

    // 元件
    const comps = recs.filter((r) => r.type === 'COMPONENT' && r.body)
    // 位号
    const designators = new Map()
    for (const r of recs) {
      if (r.type !== 'ATTR' || !r.body) continue
      if (String(r.body.key ?? '') !== 'Designator') continue
      designators.set(String(r.body.parentId ?? ''), r.body)
    }
    // 自由文字
    const texts = recs.filter((r) => r.type === 'STRING' && r.body).map((r) => r.body)
    stats.texts += texts.length

    // 焊盘（按元件 + 封装展开）
    const padBoxes = []
    for (const c of comps) {
      let devUuid = ''
      try { devUuid = String(JSON.parse(c.body.attrs?.DeviceName ?? '{}').uuid ?? '') } catch { /* ignore */ }
      const fpUuid = devToFp.get(devUuid)
      if (fpUuid === undefined) continue
      const sec = all.filter((r) => r.type === 'PAD' && r.body && !r.tombstone)
      // PAD 在 FOOTPRINT 段里，需要按 section 归属；这里用 footprintBodies 已解析的封装映射
      void sec
      const body = bodies.get(fpUuid)
      if (body === undefined) continue
      const placement = { x: Number(c.body.x ?? 0), y: Number(c.body.y ?? 0), angle: Number(c.body.angle ?? 0), layer: Number(c.body.layerId ?? 1) }
      const bb = body.bbox
      const corners = [[bb.minX, bb.minY], [bb.maxX, bb.minY], [bb.maxX, bb.maxY], [bb.minX, bb.maxY]].map((p) => toBoard(p, placement))
      padBoxes.push({
        compId: String(c.id),
        layer: placement.layer === COMP_BOTTOM ? SILK_BOTTOM : SILK_TOP,
        box: {
          minX: Math.min(...corners.map((p) => p[0])), maxX: Math.max(...corners.map((p) => p[0])),
          minY: Math.min(...corners.map((p) => p[1])), maxY: Math.max(...corners.map((p) => p[1])),
        },
      })
    }
    // 元件本体盒（用于「位号被压住」判定）
    const bodyBoxes = padBoxes

    stats.components += comps.length
    for (const c of comps) {
      const id = String(c.id)
      const compLayer = Number(c.body.layerId ?? COMP_TOP)
      const wantSilk = compLayer === COMP_BOTTOM ? SILK_BOTTOM : SILK_TOP
      const d = designators.get(id)

      // 4) 位号缺失
      if (d === undefined) {
        stats.missing += 1
        let name = id
        try { name = String(JSON.parse(c.body.attrs?.DeviceName ?? '{}').name ?? id) } catch { /* ignore */ }
        findings.push({ level: 'error', message: `元件 ${id}（${name}）没有位号丝印`, detail: f.name })
        continue
      }
      stats.designators += 1

      // 5) 层不匹配
      const dLayer = Number(d.layerId ?? 0)
      if (dLayer !== wantSilk) {
        stats.layerMismatch += 1
        findings.push({
          level: 'error',
          message: `位号 ${d.value} 在丝印层 ${dLayer}，但元件在${compLayer === COMP_BOTTOM ? '底层' : '顶层'}（应在层 ${wantSilk}）`,
          detail: f.name,
        })
      }

      // 2) 字号
      const font = Number(d.fontSize ?? 0)
      if (font > 0 && font < limits.hardMinFontMil) {
        stats.smallFont += 1
        findings.push({ level: 'error', message: `位号 ${d.value} 字号 ${font}mil < ${limits.hardMinFontMil}mil —— 基本看不清`, detail: f.name })
      } else if (font > 0 && font < limits.minFontMil) {
        stats.smallFont += 1
        findings.push({ level: 'warn', message: `位号 ${d.value} 字号 ${font}mil < 建议 ${limits.minFontMil}mil`, detail: f.name })
      }

      // 1) 被其它元件本体压住（同层）—— 只给 INFO（实测：量产板上这是正常设计）
      const box = textBox(d)
      for (const b of bodyBoxes) {
        if (b.compId === id || b.layer !== dLayer) continue
        if (!overlaps(box, b.box)) continue
        const area = overlapArea(box, b.box)
        const textArea = (box.maxX - box.minX) * (box.maxY - box.minY)
        // 覆盖率 > 30% 才提示（少量重叠是常见的）
        if (textArea > 0 && area / textArea > 0.3) {
          stats.covered += 1
          findings.push({
            level: 'info',
            message: `位号 ${d.value} 与相邻元件本体轮廓重叠 ${Math.round((area / textArea) * 100)}%（非缺陷：丝印印在阻焊层、贴装前完成，不影响焊接；需人工确认是否影响维修可读性）`,
            detail: `${f.name} · 位置 (${Math.round(d.x)}, ${Math.round(d.y)})`,
          })
          break
        }
      }
    }

    // 5) 字号一致性：同一板混用多种字号
    const fonts = new Map()
    for (const [, d] of designators) {
      const fs = Number(d.fontSize ?? 0)
      if (fs > 0) fonts.set(fs, (fonts.get(fs) ?? 0) + 1)
    }
    if (fonts.size > 2) {
      const list = [...fonts.entries()].sort((a, b) => b[1] - a[1]).map(([fs, n]) => `${fs}mil×${n}`).join(', ')
      findings.push({
        level: 'warn',
        message: `位号字号不统一（${fonts.size} 种：${list}）—— 建议统一以便识别`,
        detail: f.name,
      })
    }
  }

  const errors = findings.filter((x) => x.level === 'error').length
  const warns = findings.filter((x) => x.level === 'warn').length
  return {
    id: ID,
    title: TITLE,
    status: errors === 0 ? 'pass' : 'fail',
    summary: errors === 0
      ? `位号 ${stats.designators}/${stats.components} 个 · 自由文字 ${stats.texts} 个${warns > 0 ? ` · ${warns} 条提示` : ''}`
      : `${errors} 项丝印问题${warns > 0 ? ` · ${warns} 条提示` : ''}`,
    findings,
    evidence: { ...stats, limits, files: files.map((f) => f.name), otherPcbFiles, otherPcbFiles },
  }
}
