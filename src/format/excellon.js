/**
 * Excellon（.DRL）钻孔文件解析 —— 纯文本、零依赖。
 *
 * 用途：核对「PTH 全孔文件」与「Via 单独文件」是否包含**同一批坐标**。
 * 真实事故：三个交付包的 Gerber 同时含 `Drill_PTH_Through.DRL` 与
 * `Drill_PTH_Through_Via.DRL`，PTH 文件里已经包含过孔，Via 文件再列一遍 →
 * 板厂会**重复钻同一批孔**（WORDO 4L 重复 111 孔、wordmachine 279 孔）。
 *
 * 支持：
 *   - 单位：METRIC / INCH（含 LZ/TZ 忽略）
 *   - 格式：%FSLAX46Y46*% / %FSLAX24Y24*% 等（取小数位）
 *   - 坐标：X123Y456（可带前导零/负号）
 *   - 刀具：T01C0.30 定义、T01 选择
 */

const UNIT_MM = { metric: 1, mm: 1 }
const UNIT_INCH = { inch: 25.4, mil: 0.0254 }

/**
 * @param {string} text
 * @returns {{unit:string, scale:number, dec:number, holes:Array<{x:number,y:number,tool:string}>, tools:Object}}
 */
export function parseExcellon(text) {
  const src = String(text ?? '')
  let unit = 'mm'
  let scale = 1
  let dec = 3
  /** 头部是否声明了小数点格式（`METRIC,LZ,0000.00000`） */
  let decimalPoint = false
  const holes = []
  const tools = {}
  let currentTool = ''

  const lines = src.split(/\r?\n/)
  for (const raw of lines) {
    const line = raw.trim()
    if (line === '') continue

    if (/^METRIC/i.test(line)) {
      unit = 'mm'
      if (!/INCH/i.test(line)) scale = UNIT_MM.metric
      // 嘉立创 EDA 导出格式：`METRIC,LZ,0000.00000`（小数点格式，4 整数 + 5 小数）
      // 坐标串本身带小数点 → 不需要任何 10^n 缩放。
      // 记录声明的整数/小数位数，供「无小数点坐标」时使用。
      const decl = /(\d+)\.(\d+)/.exec(line)
      if (decl !== null) {
        dec = Number(decl[2])
        decimalPoint = true
      }
      continue
    }
    if (/^INCH/i.test(line)) {
      unit = 'inch'
      scale = UNIT_INCH.inch
      const decl = /(\d+)\.(\d+)/.exec(line)
      if (decl !== null) {
        dec = Number(decl[2])
        decimalPoint = true
      }
      continue
    }
    // 格式声明：%FSLAX46Y46*% —— 整数格式（坐标串无小数点，需按 dec 缩放）
    const fs = /%?FSLAX(\d)(\d)Y(\d)(\d)\*?%?/i.exec(line)
    if (fs !== null) {
      dec = Number(fs[2])
      decimalPoint = false
      continue
    }
    // 刀具定义：T01C0.30（也接受科学计数法与负号）
    const toolDef = /^T(\d+)C(-?\d*\.?\d+(?:[eE][-+]?\d+)?)/i.exec(line)
    if (toolDef !== null) {
      const d = Number(toolDef[2])
      if (Number.isFinite(d) && d > 0) tools[toolDef[1]] = d
      continue
    }
    // 选刀：T01
    const toolSel = /^T(\d+)\s*$/i.exec(line)
    if (toolSel !== null) {
      currentTool = toolSel[1]
      continue
    }
    // 坐标行：X123Y456 或 X44.63796Y24.90978（可能有多个，取第一对）
    const c = /X(-?\d+(?:\.\d+)?)Y(-?\d+(?:\.\d+)?)/i.exec(line)
    if (c !== null) {
      // **关键**：坐标串含小数点 → 已是最终单位值，不缩放。
      // 实测纠正：嘉立创 DRL 头部是 `METRIC,LZ,0000.00000`（小数点格式），
      // 旧代码对所有坐标一律 `/ 10^dec`（dec 默认 3），把 44.63796mm 压成 0.045mm，
      // 导致不同孔塌缩成同一坐标 → drill-dedup 假报「内部重复」。
      const hasDot = c[1].includes('.') || c[2].includes('.')
      const k = hasDot ? 1 : Math.pow(10, dec)
      const x = Number(c[1]) / k * scale
      const y = Number(c[2]) / k * scale
      if (Number.isFinite(x) && Number.isFinite(y)) holes.push({ x: round3(x), y: round3(y), tool: currentTool })
    }
  }

  return { unit, scale, dec, holes, tools }
}

/** 坐标集合（用于交集比较）；同一坐标出现多次只算一个。 */
export function coordSet(holes) {
  const set = new Set()
  for (const h of holes) set.add(`${h.x},${h.y}`)
  return set
}

/** 两个孔集合的交集。 */
export function intersect(a, b) {
  const out = []
  const small = a.size <= b.size ? a : b
  const big = a.size <= b.size ? b : a
  for (const k of small) if (big.has(k)) out.push(k)
  return out
}

/** 统计槽孔（G85）数量（用于和 PCBInfo 对账）。 */
export function countSlots(text) {
  return (String(text ?? '').match(/G85/gi) ?? []).length
}

const round3 = (n) => Math.round(n * 1000) / 1000
