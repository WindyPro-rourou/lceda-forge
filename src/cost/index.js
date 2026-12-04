/**
 * 成本估算：BOM → 物料 + 板费 + 贴片费区间。
 *
 * 定位：**不是精确报价**，而是「下单前心里有数」的量级估算。
 * 单价来自立创商城公开价位的经验区间（2026-12），用户可用 `--price` 覆盖。
 *
 * 关键真实知识：
 *  - 立创有 MOQ / 整盘包装：按需求数量下单会被按包装倍数取整
 *  - 基础库（Basic Part）贴片费便宜，扩展库（Extended Part）贵
 *  - 板费按面积 + 层数 + 工艺（沉金/喷锡）阶梯定价
 *  - 贴片费按「焊点数」计（每个焊盘一个点），不是按元件数
 */
import { extname } from 'node:path'
import { readTable } from '../format/table.js'
import { pickColumns, isValidLcsc, parseLcscCombo } from '../checks/bom.js'
import { parsePcbInfo } from '../format/pcbinfo.js'
import { scanFiles } from '../checks/deliverable.js'
import { readFileSync } from 'node:fs'

/**
 * 立创商城价位经验区间（元/件，2026-12 采样）。
 * 区间越窄越准，所以按「类别 + 细分特征」两级匹配。
 */
export const PRICE_HINTS = {
  resistor: { min: 0.005, max: 0.02, match: /^(R|RN|RP)\d+$/i, label: '电阻' },
  capacitor: { min: 0.01, max: 0.08, match: /^C\d+$/i, label: '电容' },
  inductor: { min: 0.05, max: 0.4, match: /^L\d+$/i, label: '电感' },
  led: { min: 0.03, max: 0.2, match: /^(LED|D)\d+$/i, label: 'LED/二极管' },
  ic: { min: 0.5, max: 8, match: /^U\d+$/i, label: 'IC' },
  transistor: { min: 0.1, max: 1, match: /^(Q|T)\d+$/i, label: '三极管/MOS' },
  connector: { min: 0.2, max: 3, match: /^(J|USB|CON|P)\d+$/i, label: '连接器' },
  crystal: { min: 0.3, max: 2, match: /^(Y|X)\d+$/i, label: '晶振' },
  other: { min: 0.1, max: 2, match: /./, label: '其它' },
}

/**
 * 按 MPN / 描述里的关键词收窄价格区间（比按位号粗分类准得多）。
 * 命中则覆盖 category 的默认区间。
 */
export const MPN_HINTS = [
  // 电源类 IC：贵
  { re: /\b(TPS|MP|TLV|LM2596|LM2576|XL\d|TM\d|SY\d|ETA\d|MP\d{3,})\w*/i, min: 0.8, max: 4, label: '电源IC' },
  // USB-C / Type-C 连接器
  { re: /TYPE-?C|USB-?C/i, min: 0.4, max: 1.5, label: 'Type-C' },
  // USB 芯片
  { re: /\b(CH340|CP210|FT232|CH9\d|USB\d{3,}|FSUSB)\w*/i, min: 1, max: 4, label: 'USB芯片' },
  // MCU
  { re: /\b(STM32|ESP32|ATMEGA|ATTINY|GD32|CH32|NXP|MSP430)\w*/i, min: 2, max: 12, label: 'MCU' },
  // 运放/比较器
  { re: /\b(LM3\d{2}|LM3\d{3}|TLV\d{3}|OPA\d{3}|MCP\d{3}|AD\d{3})\w*/i, min: 0.3, max: 2, label: '运放/比较器' },
  // LDO
  { re: /\b(AMS1117|AMS1117|LM1117|XC6206|ME6211|HT7333|RT9013|TPS7\d{2})\w*/i, min: 0.1, max: 0.6, label: 'LDO' },
  // 晶振
  { re: /\b(XTAL|CRYSTAL|\d+(\.\d+)?MHz|\d+(\.\d+)?MHZ)\b/i, min: 0.2, max: 1.5, label: '晶振' },
  // 排针/排母
  { re: /HDR-|PIN\s*HEADER|排针|排母|HEADER/i, min: 0.1, max: 0.8, label: '排针' },
  // 轻触开关
  { re: /SW-TH|TACT|轻触|按键/i, min: 0.1, max: 0.6, label: '开关' },
  // 保险丝
  { re: /FUSE|保险丝|PTC/i, min: 0.1, max: 0.8, label: '保险丝' },
  // 电解电容/钽电容
  { re: /ELECTROLYTIC|钽|TANTALUM|固态电容/i, min: 0.1, max: 0.8, label: '电解/钽电容' },
  // 大容量 MLCC
  { re: /\b(10uF|22uF|47uF|100uF|4\.7uF)\b/i, min: 0.03, max: 0.15, label: '大容量电容' },
]

/** 按 MPN / 描述收窄区间。 */
export function refineByMpn(mpn, description = '') {
  const text = `${mpn} ${description}`
  for (const h of MPN_HINTS) {
    if (h.re.test(text)) return { min: h.min, max: h.max, label: h.label, refined: true }
  }
  return null
}

/** 板费经验区间（元）。 */
export const BOARD_PRICE = {
  // 每平方厘米（2 层，喷锡）
  perCm2: { min: 0.08, max: 0.15 },
  // 每增加 2 层
  perExtra2Layers: { min: 0.6, max: 1.2 },
  // 沉金加成（每 cm²）
  enig: { min: 0.15, max: 0.3 },
  // 工程费（固定）
  engineering: { min: 20, max: 60 },
}

/** 贴片费经验区间（元）。 */
export const SMT_PRICE = {
  // 每个焊点
  perPad: { min: 0.01, max: 0.03 },
  // 扩展库每个元件额外
  extendedPart: { min: 0.3, max: 1.0 },
  // 开机费
  setup: { min: 30, max: 80 },
}

/** 按位号猜器件类别。 */
export function categoryOf(ref) {
  for (const [name, spec] of Object.entries(PRICE_HINTS)) {
    if (name === 'other') continue
    if (spec.match.test(ref)) return name
  }
  return 'other'
}

/**
 * 估算 BOM 物料成本。
 * @param {object} table readTable 的结果
 * @param {object} opts { sets, priceOverrides: { C123: 单价 } }
 */
export function estimateBom(table, { sets = 1, priceOverrides = {} } = {}) {
  const cols = pickColumns(table.headers)
  if (cols.designator === null) throw new Error('BOM 缺位号列')
  const rows = []
  const warnings = []
  let totalMin = 0
  let totalMax = 0
  const byCategory = {}

  const mpnCol = cols.manufacturerPart ?? table.headers.find((h) => /manufacturer\s*part|厂商料号|MPN/i.test(h)) ?? null
  const commentCol = cols.comment ?? null
  for (const row of table.rows) {
    const refs = String(row[cols.designator] ?? '').split(/[,，;；\s]+/).filter(Boolean)
    if (refs.length === 0) continue
    const qtyRaw = cols.quantity === null ? '1' : String(row[cols.quantity] ?? '1')
    const qty = Number(qtyRaw)
    if (!Number.isFinite(qty) || qty <= 0) continue // DNP
    const lcsc = cols.supplierPart === null ? '' : String(row[cols.supplierPart] ?? '').trim()
    const mpn = mpnCol === null ? '' : String(row[mpnCol] ?? '').trim()
    const desc = commentCol === null ? '' : String(row[commentCol] ?? '').trim()
    const cat = categoryOf(refs[0])
    const hint = PRICE_HINTS[cat]
    // 优先用 MPN 细分（更准），否则用类别粗估
    const refined = refineByMpn(mpn, desc)
    const override = priceOverrides[lcsc]
    const unitMin = override !== undefined ? Number(override) : (refined?.min ?? hint.min)
    const unitMax = override !== undefined ? Number(override) : (refined?.max ?? hint.max)
    const label = refined?.label ?? hint.label
    const need = qty * sets
    const costMin = unitMin * need
    const costMax = unitMax * need
    totalMin += costMin
    totalMax += costMax
    byCategory[cat] = byCategory[cat] ?? { label: hint.label, refs: 0, qty: 0, min: 0, max: 0 }
    byCategory[cat].refs += refs.length
    byCategory[cat].qty += need
    byCategory[cat].min += costMin
    byCategory[cat].max += costMax
    rows.push({ refs, lcsc, mpn, qty: need, category: cat, label, refined: refined !== null, unitMin, unitMax, costMin, costMax })
    if (lcsc === '' || !isValidLcsc(lcsc)) warnings.push(`${refs.join(',')} 缺有效立创编号，无法核价`)
    const combo = parseLcscCombo(lcsc)
    if (combo !== null && combo.length > 1) {
      warnings.push(`${refs.join(',')} 是组合采购编号 ${lcsc}，需拆开分别核价`)
    }
  }

  return { rows, byCategory, totalMin, totalMax, warnings, sets }
}

/**
 * 估算板费（按面积 + 层数 + 工艺）。
 * @param {object} pcbInfo parsePcbInfo 的结果
 * @param {object} opts { sets, finish: 'hasl'|'enig' }
 */
export function estimateBoard(pcbInfo, { sets = 1, finish = 'hasl' } = {}) {
  const w = Number(pcbInfo?.widthMm ?? 0)
  const h = Number(pcbInfo?.heightMm ?? 0)
  const layers = Number(pcbInfo?.copperLayers ?? 2)
  const areaCm2 = (w / 10) * (h / 10)
  if (!Number.isFinite(areaCm2) || areaCm2 <= 0) {
    return { available: false, reason: '缺少板框尺寸（PCBInfo）' }
  }
  const b = BOARD_PRICE
  const extraLayers = Math.max(0, (layers - 2) / 2)
  const min = (b.perCm2.min + b.perExtra2Layers.min * extraLayers + (finish === 'enig' ? b.enig.min : 0)) * areaCm2 + b.engineering.min
  const max = (b.perCm2.max + b.perExtra2Layers.max * extraLayers + (finish === 'enig' ? b.enig.max : 0)) * areaCm2 + b.engineering.max
  return {
    available: true, areaCm2: Math.round(areaCm2 * 100) / 100, layers, finish,
    perBoardMin: Math.round(min * 100) / 100, perBoardMax: Math.round(max * 100) / 100,
    totalMin: Math.round(min * sets * 100) / 100, totalMax: Math.round(max * sets * 100) / 100,
    // 批量折扣：板费随数量下降（经验：10 片 ≈ 5 片单价的 60%）
    note: '批量越大单价越低（10 片约 5 片单价的 60%）',
  }
}

/**
 * 估算贴片费（按焊点数 + 扩展库元件数）。
 * @param {object} pcbInfo
 * @param {object} bomEstimate
 * @param {object} opts { sets, extendedCount }
 */
export function estimateSmt(pcbInfo, bomEstimate, { sets = 1, extendedCount = 0 } = {}) {
  const pads = Number(pcbInfo?.pads ?? 0)
  const components = Number(pcbInfo?.components ?? 0)
  // PCBInfo 没焊盘数时按经验估：贴片件平均 2.5 个焊盘
  const padCount = pads > 0 ? pads : Math.round(components * 2.5)
  if (padCount <= 0) return { available: false, reason: '缺少焊盘/元件数（PCBInfo）' }
  const s = SMT_PRICE
  const min = padCount * s.perPad.min + extendedCount * s.extendedPart.min + s.setup.min
  const max = padCount * s.perPad.max + extendedCount * s.extendedPart.max + s.setup.max
  return {
    available: true, padCount, components, extendedCount,
    perBoardMin: Math.round(min * 100) / 100, perBoardMax: Math.round(max * 100) / 100,
    totalMin: Math.round(min * sets * 100) / 100, totalMax: Math.round(max * sets * 100) / 100,
    note: '按焊点数计费（不是元件数）；扩展库元件另加钱',
  }
}

/**
 * 完整成本估算。
 * @param {string} dir 交付/工程目录
 * @param {object} opts { sets, finish, priceOverrides }
 */
export function estimateCost(dir, opts = {}) {
  const sets = Number(opts.sets ?? 1) || 1
  const files = scanFiles(dir)
  const bomFile = files.find((f) => /bom/i.test(f.name) && ['.xlsx', '.csv', '.tsv'].includes(extname(f.name).toLowerCase()))
  if (bomFile === undefined) return { available: false, reason: '没有 BOM 文件' }
  let table
  try { table = readTable(bomFile.path) } catch (error) {
    return { available: false, reason: `BOM 读取失败：${error?.message ?? error}` }
  }
  const bom = estimateBom(table, { sets, priceOverrides: opts.priceOverrides ?? {} })

  const infoFile = files.find((f) => /pcb_?info/i.test(f.name))
  let pcbInfo = null
  if (infoFile !== undefined) {
    try { pcbInfo = parsePcbInfo(readFileSync(infoFile.path, 'utf8')) } catch { pcbInfo = null }
  }
  const board = pcbInfo === null ? { available: false, reason: '没有 PCBInfo' } : estimateBoard(pcbInfo, { sets, finish: opts.finish ?? 'hasl' })

  // 扩展库元件数：JLCPCB Part Class 列
  const cols = pickColumns(table.headers)
  const classCol = table.headers.find((h) => /JLCPCB\s*Part\s*Class|part\s*class|元件类型|基础库/i.test(h)) ?? null
  let extendedCount = 0
  if (classCol !== null) {
    for (const row of table.rows) {
      if (/extended/i.test(String(row[classCol] ?? ''))) extendedCount += 1
    }
  }
  const smt = pcbInfo === null ? { available: false, reason: '没有 PCBInfo' } : estimateSmt(pcbInfo, bom, { sets, extendedCount })

  const totalMin = bom.totalMin + (board.available ? board.totalMin : 0) + (smt.available ? smt.totalMin : 0)
  const totalMax = bom.totalMax + (board.available ? board.totalMax : 0) + (smt.available ? smt.totalMax : 0)

  return {
    available: true,
    sets,
    bom, board, smt,
    total: { min: Math.round(totalMin * 100) / 100, max: Math.round(totalMax * 100) / 100, perBoardMin: Math.round(totalMin / sets * 100) / 100, perBoardMax: Math.round(totalMax / sets * 100) / 100 },
    warnings: bom.warnings,
    disclaimer: '区间估算，非立创官方报价；实际价格以商城与下单页为准（受 MOQ/整盘包装/批量折扣影响）',
  }
}

/** 文本渲染。 */
export function renderCostText(r) {
  if (!r.available) return `\n  ✘ 无法估算：${r.reason}\n`
  const lines = []
  const fmt = (n) => `¥${Number(n).toFixed(2)}`
  lines.push('')
  lines.push(`  lceda-forge · 成本估算（${r.sets} 套）`)
  lines.push('  ────────────────────────────────────────────────────────')
  lines.push(`  物料：${fmt(r.bom.totalMin)} ~ ${fmt(r.bom.totalMax)}`)
  for (const [, c] of Object.entries(r.bom.byCategory)) {
    lines.push(`      ${c.label.padEnd(12)} ${String(c.qty).padStart(5)} 件  ${fmt(c.min)} ~ ${fmt(c.max)}`)
  }
  if (r.board.available) {
    lines.push(`  板费：${fmt(r.board.totalMin)} ~ ${fmt(r.board.totalMax)}（${r.board.areaCm2}cm² · ${r.board.layers} 层 · ${r.board.finish}）`)
  } else {
    lines.push(`  板费：无法估算（${r.board.reason}）`)
  }
  if (r.smt.available) {
    lines.push(`  贴片：${fmt(r.smt.totalMin)} ~ ${fmt(r.smt.totalMax)}（${r.smt.padCount} 焊点 · 扩展库 ${r.smt.extendedCount} 个）`)
  } else {
    lines.push(`  贴片：无法估算（${r.smt.reason}）`)
  }
  lines.push('  ────────────────────────────────────────────────────────')
  lines.push(`  合计：${fmt(r.total.min)} ~ ${fmt(r.total.max)}（单板 ${fmt(r.total.perBoardMin)} ~ ${fmt(r.total.perBoardMax)}）`)
  for (const w of r.warnings.slice(0, 5)) lines.push(`  ⚠ ${w}`)
  lines.push(`  注：${r.disclaimer}`)
  return lines.join('\n') + '\n'
}
