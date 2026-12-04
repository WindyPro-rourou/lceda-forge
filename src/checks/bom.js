/**
 * 校验器：BOM 审计。
 *
 * 检查每颗料是否可采购：
 *  - Designator（位号）非空
 *  - Quantity（数量）> 0
 *  - Supplier Part（立创编号）形如 C21190 —— 这是能否在嘉立创贴片的关键
 *
 * 真机要点：`sch_ManufactureData.getBomFile('BOM','csv')` 返回 File，`await f.text()` 拿 CSV；
 * xlsx 是二进制，CI 里用 csv 更稳。
 */

export const ID = 'bom'
export const TITLE = 'BOM 可采购性（立创编号）'

export const CODE = `return await (async () => {
  const f = await eda.sch_ManufactureData.getBomFile('BOM', 'csv');
  const text = f ? await f.text() : '';
  return { text: String(text || '') };
})();`

/** 按分隔符切一行，支持双引号包裹。 */
export function splitLine(line, delim) {
  const out = []
  let cur = ''
  let quoted = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (ch === '"') {
      if (quoted && line[i + 1] === '"') { cur += '"'; i++ } else quoted = !quoted
    } else if (ch === delim && !quoted) {
      out.push(cur)
      cur = ''
    } else {
      cur += ch
    }
  }
  out.push(cur)
  return out.map((s) => s.trim())
}

/** 解析 BOM 文本 → { headers, rows }。自动判断逗号/制表符。 */
export function parseBom(text) {
  const clean = String(text ?? '').replace(/^\uFEFF/, '')
  const lines = clean.split(/\r?\n/).filter((l) => l.trim() !== '')
  if (lines.length === 0) return { headers: [], rows: [] }
  const delim = lines[0].includes('\t') ? '\t' : ','
  const headers = splitLine(lines[0], delim)
  const rows = lines.slice(1).map((line) => {
    const cells = splitLine(line, delim)
    const row = {}
    headers.forEach((h, i) => { row[h] = cells[i] ?? '' })
    return row
  })
  return { headers, rows }
}

/** 按语义找到列名（不同版本 BOM 表头不一样）。 */
export function pickColumns(headers) {
  const find = (re) => headers.find((h) => re.test(h)) ?? null
  return {
    designator: find(/designator|位号/i),
    quantity: find(/quantity|数量|qty/i),
    supplierPart: find(/supplier\s*part|立创编号|供应商编号/i),
    comment: find(/comment|名称|器件名/i),
    footprint: find(/footprint|封装/i),
  }
}

export const LCSC_RE = /^C\d{3,}$/i

/** @param {{invoke:Function}} connector */
export async function run(connector) {
  const r = await connector.invoke(CODE, 120000)
  if (!r.ok) {
    return { id: ID, title: TITLE, status: 'error', summary: `BOM 读取失败：${r.error}`, findings: [], evidence: { error: r.error } }
  }
  let data = null
  try { data = JSON.parse(r.result) } catch { data = null }
  if (data === null || typeof data.text !== 'string') {
    return { id: ID, title: TITLE, status: 'error', summary: 'BOM 返回格式异常', findings: [], evidence: { raw: String(r.result).slice(0, 300) } }
  }
  const { headers, rows } = parseBom(data.text)
  if (rows.length === 0) {
    return { id: ID, title: TITLE, status: 'fail', summary: 'BOM 为空', findings: [{ level: 'error', message: 'BOM 没有任何行' }], evidence: { headers } }
  }
  const cols = pickColumns(headers)
  if (cols.supplierPart === null) {
    return {
      id: ID, title: TITLE, status: 'fail',
      summary: 'BOM 缺少「立创编号 / Supplier Part」列',
      findings: [{ level: 'error', message: `表头里找不到立创编号列（现有：${headers.join(' | ')}）` }],
      evidence: { headers },
    }
  }

  const findings = []
  let checked = 0
  for (const [i, row] of rows.entries()) {
    const lineNo = i + 2 // 含表头
    const designator = cols.designator === null ? '' : String(row[cols.designator] ?? '')
    const qtyRaw = cols.quantity === null ? '' : String(row[cols.quantity] ?? '')
    const supplier = String(row[cols.supplierPart] ?? '')
    const label = designator !== '' ? designator : `第 ${lineNo} 行`
    checked += 1
    if (designator === '') findings.push({ level: 'error', message: `第 ${lineNo} 行缺位号（Designator）` })
    const qty = Number(qtyRaw)
    if (!Number.isFinite(qty) || qty <= 0) findings.push({ level: 'error', message: `${label}：数量无效（"${qtyRaw}"）` })
    if (supplier === '') {
      findings.push({ level: 'error', message: `${label}：缺立创编号（Supplier Part）` })
    } else if (!LCSC_RE.test(supplier)) {
      findings.push({ level: 'error', message: `${label}：立创编号格式不对（"${supplier}"，应为 C+数字）` })
    }
  }

  const bad = findings.filter((f) => f.level === 'error').length
  return {
    id: ID,
    title: TITLE,
    status: bad === 0 ? 'pass' : 'fail',
    summary: bad === 0 ? `BOM ${checked} 行全部有立创编号` : `BOM 有 ${bad} 处问题（共 ${checked} 行）`,
    findings,
    evidence: { rows: checked, columns: cols },
  }
}
