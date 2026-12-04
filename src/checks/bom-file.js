/**
 * 校验器：BOM 文件审计（离线，支持 xlsx/csv）
 *
 * 与 api 版的 `bom` 检查互补：这里直接读交付目录里的 BOM 文件，
 * **不需要打开编辑器**，所以能进 CI、能对历史交付包做事后审计。
 *
 * 判定（与 `bom` 一致）：
 *   - Designator 非空
 *   - Quantity > 0（DNP 行应跳过或单独标注）
 *   - Supplier Part 匹配 ^C\d{3,}$（立创编号）
 */
import { extname } from 'node:path'
import { readTable, pickColumns, SHEET_EXT } from '../format/table.js'
import { isValidLcsc, parseLcscCombo } from './bom.js'
import { scanFiles } from './deliverable.js'

export const ID = 'bom-file'
export const TITLE = 'BOM 文件审计（离线）'
export const kind = 'file'

export async function run(ctx = {}) {
  const cwd = ctx.cwd ?? process.cwd()
  const files = scanFiles(cwd)
  const bomFile = files.find((f) => /bom/i.test(f.name) && SHEET_EXT.has(extname(f.name).toLowerCase()))
  if (bomFile === undefined) {
    return { id: ID, title: TITLE, status: 'skip', summary: '没有找到 BOM 文件（xlsx/csv）', findings: [], evidence: {} }
  }

  let table
  try { table = readTable(bomFile.path) } catch (error) {
    return { id: ID, title: TITLE, status: 'error', summary: `${bomFile.name} 读取失败：${error?.message ?? error}`, findings: [], evidence: { file: bomFile.name } }
  }
  const cols = pickColumns(table.headers)
  if (cols.supplierPart === null) {
    return {
      id: ID, title: TITLE, status: 'fail',
      summary: 'BOM 缺少「立创编号 / Supplier Part」列',
      findings: [{ level: 'error', message: `表头里找不到立创编号列（现有：${table.headers.join(' | ')}）` }],
      evidence: { file: bomFile.name, headers: table.headers },
    }
  }
  if (table.rows.length === 0) {
    return { id: ID, title: TITLE, status: 'fail', summary: 'BOM 没有任何数据行', findings: [{ level: 'error', message: 'BOM 为空' }], evidence: { file: bomFile.name } }
  }

  const findings = []
  let checked = 0
  const combos = []
  let summaryRows = 0
  for (const [i, row] of table.rows.entries()) {
    const lineNo = i + 2
    const designator = cols.designator === null ? '' : String(row[cols.designator] ?? '').trim()
    const qtyRaw = cols.quantity === null ? '' : String(row[cols.quantity] ?? '').trim()
    const supplier = String(row[cols.supplierPart] ?? '').trim()
    const comment = cols.comment === null ? '' : String(row[cols.comment] ?? '').trim()
    const qty = Number(qtyRaw)
    // 合计/汇总行：位号、立创编号、名称全空，只有数量 → 跳过（真实采购 BOM 末尾常见）
    if (designator === '' && supplier === '' && comment === '') { summaryRows += 1; continue }
    if (!Number.isFinite(qty) || qty <= 0) continue // DNP 行跳过
    checked += 1
    const label = designator !== '' ? designator : `第 ${lineNo} 行`
    if (designator === '') findings.push({ level: 'error', message: `第 ${lineNo} 行缺位号（Designator）` })
    if (supplier === '') {
      findings.push({ level: 'error', message: `${label}：缺立创编号（Supplier Part）` })
    } else if (!isValidLcsc(supplier)) {
      findings.push({ level: 'error', message: `${label}：立创编号格式不对（"${supplier}"，应为 C+数字 或 C123(数量)+C456(数量)）` })
    } else {
      const combo = parseLcscCombo(supplier)
      if (combo !== null && combo.length > 1) combos.push({ label, parts: combo })
    }
  }
  for (const c of combos) {
    findings.push({
      level: 'info',
      message: `${c.label}：组合采购 ${c.parts.map((p) => `${p.lcsc}×${p.qty ?? '?'}`).join(' + ')}（下单时需拆成多行）`,
    })
  }

  const errors = findings.filter((f) => f.level === 'error').length
  return {
    id: ID,
    title: TITLE,
    status: errors === 0 ? 'pass' : 'fail',
    summary: errors === 0
      ? `BOM ${checked} 行全部有立创编号（${table.sheetName ?? bomFile.name}）`
      : `BOM 有 ${errors} 处问题（${checked} 行）`,
    findings,
    evidence: {
      file: bomFile.name,
      sheet: table.sheetName ?? null,
      rows: table.rows.length,
      checked,
      columns: cols,
    },
  }
}
