/**
 * 立创商城购物车导入 CSV 生成器。
 *
 * 硬知识（来自真实项目实测）：立创「BOM 配单」导入**只认两列**：
 *   商品编号,购买数量
 * 且只认立创 C 号（不认 MPN）；同 C 号多行需合并数量。
 *
 * 本模块把标准 BOM（CSV，10 列：No./Quantity/Comment/Designator/Footprint/Value/
 * Manufacturer Part/Manufacturer/Supplier Part/Supplier）转成可导入的购物车 CSV。
 *
 * 注意：
 *  - BOM 的 Quantity 是**单板数量**，采购量 = Quantity × 套数；
 *  - DNP（单板数量 0 / 位号为空）必须跳过；
 *  - 立创有 MOQ/整盘包装，本工具只按需求数量生成，实际下单请再核对包装倍数。
 */
import { writeFileSync } from 'node:fs'
import { pickColumns, LCSC_RE } from './checks/bom.js'
import { readTable } from './format/table.js'

/**
 * BOM 表格 → 购物车行。
 * @param {{headers:string[], rows:object[]}} table
 * @param {number} sets 套数
 * @returns {{rows:Array<{lcsc:string, qty:number, designators:string}>, skipped:Array<{reason:string,row:any}>}}
 */
export function tableToCart(table, sets = 1) {
  const n = Number.isFinite(Number(sets)) && Number(sets) > 0 ? Math.floor(Number(sets)) : 1
  const cols = pickColumns(table.headers)
  if (cols.supplierPart === null) throw new Error('BOM 缺少「立创编号 / Supplier Part」列，无法生成购物车')

  const merged = new Map()
  const skipped = []
  for (const row of table.rows) {
    const lcsc = String(row[cols.supplierPart] ?? '').trim()
    const qtyRaw = cols.quantity === null ? '' : String(row[cols.quantity] ?? '').trim()
    const designators = cols.designator === null ? '' : String(row[cols.designator] ?? '').trim()
    const qty = Number(qtyRaw)
    if (lcsc === '' || !LCSC_RE.test(lcsc)) { skipped.push({ reason: '缺有效立创编号', row }); continue }
    if (!Number.isFinite(qty) || qty <= 0) { skipped.push({ reason: '数量为 0（DNP 或空）', row }); continue }
    const need = qty * n
    const cur = merged.get(lcsc)
    if (cur === undefined) merged.set(lcsc, { lcsc, qty: need, designators })
    else {
      cur.qty += need
      if (designators !== '') cur.designators += (cur.designators === '' ? '' : ',') + designators
    }
  }
  return { rows: [...merged.values()], skipped }
}

/** 生成 CSV 文本（UTF-8 BOM，Excel 打开不乱码；立创导入接受）。 */
export function toCartCsv(rows) {
  const lines = ['商品编号,购买数量']
  for (const r of rows) lines.push(`${r.lcsc},${r.qty}`)
  return '\uFEFF' + lines.join('\n') + '\n'
}

/**
 * 文件级：读 BOM（xlsx/csv）→ 写购物车 CSV。
 * @param {object} opts { bomPath, outPath, sets }
 */
export async function cartFromBom({ bomPath, outPath, sets = 1 }) {
  const table = readTable(bomPath)
  const { rows, skipped } = tableToCart(table, sets)
  const csv = toCartCsv(rows)
  writeFileSync(outPath, csv, 'utf8')
  const total = rows.reduce((n, r) => n + r.qty, 0)
  return { ok: true, outPath, lines: rows.length, totalQty: total, skipped, sheet: table.sheetName ?? null }
}
