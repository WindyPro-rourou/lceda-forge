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

/**
 * 判定一行 BOM —— **bom（api）与 bom-file（离线）共用这一套规则**。
 *
 * **评审 C6（复核发现未真正统一）**：第一版修复只改了 `bom.js`，两个文件仍是两套规则，
 * 实测 18 用例 **6 处 status 不一致**，且 `bom-file` 方向是**漏报**：
 *
 *   | 用例 | bom(api) | bom-file | 方向 |
 *   |---|---|---|---|
 *   | DNP(qty=0) + 坏编号 | fail | pass | bom-file 漏报 |
 *   | 负数量 -5 | fail | pass | bom-file 漏报 |
 *   | 非数字数量 abc | fail | pass | bom-file 漏报 |
 *   | 合计行（位号+编号空、有 Comment） | pass | fail | bom 漏报 |
 *
 * 根因：`bom-file` 把负数/非数字与 DNP 一起 `continue`；合计行判定字段不同
 * （`bom` 只看 designator+supplier）；trim 不一致。
 *
 * 现在统一为：
 *   - 合计行：位号 + 立创编号 + 名称（Comment）**全空** → 跳过
 *   - DNP：数量是 0 或空 → **仍要校验编号**（不贴但编号仍须正确），不报数量问题
 *   - 数量是负数或非数字 → error
 *   - 编号用 isValidLcsc（支持组合编号 C17414(100)+C2907219(5)）
 *
 * @param {{designator:string, qtyRaw:string, supplier:string, comment:string, lineNo:number}} row
 * @returns {{kind:'summary'|'dnp'|'bad'|'ok', errors:string[], label:string, qty:number|null}}
 */
export function judgeBomRow(row) {
  const { designator, qtyRaw, supplier, comment, lineNo } = row
  const label = designator !== '' ? designator : `第 ${lineNo} 行`
  const errors = []

  // 合计/汇总行：位号、立创编号、名称全空 → 跳过（真实采购 BOM 末尾常见）
  if (designator === '' && supplier === '' && comment === '') {
    return { kind: 'summary', errors: [], label, qty: null }
  }

  const qty = qtyRaw === '' ? null : Number(qtyRaw)
  const isDnp = qtyRaw === '' || (Number.isFinite(qty) && qty === 0)

  // 数量校验：只有「非空且不是 0」时才校验（0 / 空是 DNP，合法）
  if (!isDnp && (qty === null || !Number.isFinite(qty) || qty < 0)) {
    errors.push(`${label}：数量无效（"${qtyRaw}"）`)
  }

  // 位号与编号校验（DNP 行也要校验 —— 不贴但编号仍须正确）
  if (designator === '') errors.push(`第 ${lineNo} 行缺位号（Designator）`)
  if (supplier === '') {
    errors.push(`${label}：缺立创编号（Supplier Part）`)
  } else if (!isValidLcsc(supplier)) {
    errors.push(`${label}：立创编号格式不对（"${supplier}"，应为 C+数字 或 C123(数量)+C456(数量)）`)
  }

  return { kind: isDnp ? 'dnp' : (errors.length > 0 ? 'bad' : 'ok'), errors, label, qty }
}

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
    // **评审 C6（复核）**：判定规则抽到共享函数 judgeBomRow，bom.js 也引用它。
    // 此前两个文件各写一套，实测 18 用例 6 处 status 不一致，且 bom-file 方向是**漏报**
    // （DNP+坏编号 / 负数量 / 非数字数量 → bom-file pass 但应 fail）。
    const v = judgeBomRow({
      designator: cols.designator === null ? '' : String(row[cols.designator] ?? '').trim(),
      qtyRaw: cols.quantity === null ? '' : String(row[cols.quantity] ?? '').trim(),
      supplier: String(row[cols.supplierPart] ?? '').trim(),
      comment: cols.comment === null ? '' : String(row[cols.comment] ?? '').trim(),
      lineNo,
    })
    if (v.kind === 'summary') { summaryRows += 1; continue }
    checked += 1
    for (const msg of v.errors) findings.push({ level: 'error', message: msg })
    if (v.kind !== 'bad' || v.errors.length === 0) {
      const combo = parseLcscCombo(String(row[cols.supplierPart] ?? '').trim())
      if (combo !== null && combo.length > 1) combos.push({ label: v.label, parts: combo })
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
