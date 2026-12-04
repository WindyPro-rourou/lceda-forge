/**
 * 校验器：BOM ↔ PnP 器件名对账（BOM-PNP-NAME）
 *
 * 真实事故：成品 PnP 里有 35 条 Device ≠ BOM MPN，其中 3 条是真错：
 *   L1 `SMS0650-680MT` vs `SMS0650-1R0M`
 *   R1 `0805W8F3400T5E` vs `0805W8F4300T5E`
 *   R3 `0805W8F5101T5E` vs `0805W8F1002T5E`
 * SMT 厂按 PnP 的 Device 核对物料，对不上会拒收/贴错。
 *
 * 规则：
 *   - 按位号逐一对账（BOM 的 Designator 是逗号分隔的多位号）
 *   - PnP Device 与 BOM Manufacturer Part 必须一致
 *   - 允许 `_C12345` 形式的立创后缀归一化（EasyEDA 有时把 C 号拼进 Device）
 *   - 位号在 BOM 有、PnP 无（或反之）→ 报告（DNP 场景需人工确认）
 */
import { extname } from 'node:path'
import { pickColumns, splitLine } from './bom.js'
import { readTable, SHEET_EXT } from '../format/table.js'
import { scanFiles } from './deliverable.js'

export const ID = 'bom-pnp'
export const TITLE = 'BOM ↔ PnP 器件名对账'
export const kind = 'file'

/** 归一化器件名：去掉 `_C123` 后缀与空白。 */
export function normalizePart(name) {
  return String(name ?? '').trim().replace(/_C\d+$/i, '')
}

/** 解析 PnP CSV（EasyEDA 导出：Designator, Device, Footprint, Mid X, Mid Y ...）。 */
export function parsePnpCsv(text) {
  const clean = String(text ?? '').replace(/^\uFEFF/, '')
  const lines = clean.split(/\r?\n/).filter((l) => l.trim() !== '')
  if (lines.length === 0) return { headers: [], rows: [] }
  const delim = lines[0].includes('\t') ? '\t' : ','
  const headers = splitLine(lines[0], delim)
  const find = (re) => headers.find((h) => re.test(h)) ?? null
  const cols = { designator: find(/designator|位号/i), device: find(/^device$|器件名称|device name/i) }
  const rows = lines.slice(1).map((line) => {
    const cells = splitLine(line, delim)
    const row = {}
    headers.forEach((h, i) => { row[h] = cells[i] ?? '' })
    return row
  })
  return { headers, rows, cols }
}

export async function run(ctx = {}) {
  const cwd = ctx.cwd ?? process.cwd()
  const files = scanFiles(cwd)
  const sheets = files.filter((f) => SHEET_EXT.has(extname(f.name).toLowerCase()))
  const bomFile = sheets.find((f) => /bom/i.test(f.name))
  const pnpFile = sheets.find((f) => /pick.?place|pnp|cpl/i.test(f.name))

  if (bomFile === undefined || pnpFile === undefined) {
    return { id: ID, title: TITLE, status: 'skip', summary: '需要 BOM 与 PnP 文件同时存在（xlsx/csv 均可）', findings: [], evidence: {} }
  }

  let bom
  let pnp
  try {
    bom = readTable(bomFile.path)
    pnp = readTable(pnpFile.path)
  } catch (error) {
    return { id: ID, title: TITLE, status: 'error', summary: `表格读取失败：${error?.message ?? error}`, findings: [], evidence: { bom: bomFile.name, pnp: pnpFile.name } }
  }
  const bomCols = pickColumns(bom.headers)
  const findPnp = (re) => pnp.headers.find((h) => re.test(h)) ?? null
  const pnpCols = { designator: findPnp(/designator|位号/i), device: findPnp(/^device$|器件名称|device name/i) }
  if (bomCols.designator === null || bomCols.supplierPart === null) {
    return { id: ID, title: TITLE, status: 'skip', summary: 'BOM 缺少位号或立创编号列', findings: [], evidence: { headers: bom.headers } }
  }
  if (pnpCols.designator === null || pnpCols.device === null) {
    return { id: ID, title: TITLE, status: 'skip', summary: 'PnP 缺少 Designator 或 Device 列', findings: [], evidence: { headers: pnp.headers } }
  }

  // BOM：位号 → MPN（designator 可能逗号分隔多个）
  const mpnCol = bomCols.manufacturerPart
    ?? bom.headers.find((k) => /manufacturer\s*part|厂商料号/i.test(k))
    ?? null
  // **评审 H12**：缺 MPN 列时 bomMap 全存空串，后续 `if (mpn === '') continue`
  // 会让**所有**位号被跳过 → compared=0 / errors=0 → 假 PASS
  // （summary 显示「器件名一致（比对 0 个位号）」，CI 全绿但实际没对账）。
  // 改为明确 skip，让用户知道「无法对账」。
  if (mpnCol === null) {
    return {
      id: ID, title: TITLE, status: 'skip',
      summary: 'BOM 缺少 Manufacturer Part 列（无法对账器件名）',
      findings: [{
        level: 'info',
        message: `BOM 表头里没有 Manufacturer Part / 厂商料号 列，无法与 PnP 的 Device 对账。现有表头：${bom.headers.join(' / ')}`,
      }],
      evidence: { headers: bom.headers, pnpHeaders: pnp.headers },
    }
  }
  const bomMap = new Map()
  for (const row of bom.rows) {
    const refs = String(row[bomCols.designator] ?? '').split(/[,，;；\s]+/).filter(Boolean)
    const mpn = normalizePart(mpnCol === null ? '' : row[mpnCol] ?? '')
    for (const ref of refs) bomMap.set(ref.toUpperCase(), mpn)
  }
  const pnpMap = new Map()
  for (const row of pnp.rows) {
    const ref = String(row[pnpCols.designator] ?? '').trim().toUpperCase()
    if (ref === '') continue
    pnpMap.set(ref, normalizePart(row[pnpCols.device] ?? ''))
  }

  const findings = []
  let compared = 0
  for (const [ref, device] of pnpMap) {
    if (!bomMap.has(ref)) {
      findings.push({ level: 'warn', message: `PnP 有、BOM 无：${ref}` })
      continue
    }
    const mpn = bomMap.get(ref)
    if (mpn === '') continue
    compared += 1
    if (device !== '' && device !== mpn) {
      findings.push({ level: 'error', message: `${ref}：PnP Device "${device}" ≠ BOM MPN "${mpn}"` })
    }
  }
  for (const ref of bomMap.keys()) {
    if (!pnpMap.has(ref)) findings.push({ level: 'warn', message: `BOM 有、PnP 无：${ref}（DNP 请确认）` })
  }

  const errors = findings.filter((f) => f.level === 'error').length
  // **评审 HIGH-H12（续）**：列存在但**单元格全空**时，bomMap 全存空串 →
  // `if (mpn === '') continue` 让所有位号被跳过 → compared=0 / errors=0 →
  // 假 PASS（「器件名一致（比对 0 个位号）」，CI 全绿但实际没对账）。
  // 必须与「缺 MPN 列」一样处理。
  if (compared === 0) {
    return {
      id: ID, title: TITLE, status: 'skip',
      summary: '没有可比对的位号（BOM 的 Manufacturer Part 列全为空）',
      findings: [{
        level: 'info',
        message: `BOM 有 ${bomMap.size} 个位号，但 Manufacturer Part 列全部为空 —— 无法与 PnP 的 Device 对账`,
      }],
      evidence: { bomRefs: bomMap.size, pnpRefs: pnpMap.size, compared: 0 },
    }
  }
  return {
    id: ID,
    title: TITLE,
    status: errors === 0 ? 'pass' : 'fail',
    summary: errors === 0
      ? `BOM ↔ PnP 器件名一致（比对 ${compared} 个位号）`
      : `${errors} 个位号器件名不一致`,
    findings,
    evidence: { compared, bom: bomFile.name, pnp: pnpFile.name },
  }
}
