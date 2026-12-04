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
/** 需要连接编辑器（api 类）。显式声明，不依赖 `index.js` 的 `kind ?? 'api'` 兜底。 */
export const kind = 'api'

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

/**
 * 按语义找到列名。
 *
 * 真实表头五花八门（实测三种）：
 *   官方导出：  No. | Quantity | Comment | Designator | Footprint | Value | Manufacturer Part | Manufacturer | Supplier Part | Supplier
 *   采购版：    No. | 每板数量 | 5套数量 | Comment | Designator | Footprint | BOM指定厂商料号 | BOM指定厂商 | 实际采购C编号 | 实际采购厂商料号 | 实际厂商 | 替代说明 | 备注
 *   简版：      商品编号 | 购买数量
 *
 * 每个字段按「最具体 → 最宽泛」的多组正则依次匹配，避免误选。
 * @param {string[]} headers
 */
export function pickColumns(headers) {
  const findAll = (res) => {
    for (const re of res) {
      const hit = headers.find((h) => re.test(h))
      if (hit !== undefined) return hit
    }
    return null
  }
  return {
    designator: findAll([/^designator$/i, /designator|位号|标号/i]),
    quantity: findAll([/^quantity$/i, /每板数量|单板数量|per\s*board/i, /数量|qty/i]),
    // 立创编号：注意「实际采购C编号」「C编号」「商品编号」都是；厂商料号不是
    supplierPart: findAll([
      /^supplier\s*part$/i,
      /实际采购\s*C\s*编号|采购\s*C\s*编号|C\s*编号|LCSC\s*(编号|part)?|立创编号|供应商编号|商品编号/i,
      /supplier\s*part/i,
    ]),
    manufacturerPart: findAll([
      /^manufacturer\s*part$/i,
      /实际采购厂商料号|实际厂商料号|BOM指定厂商料号|厂商料号|制造商料号/i,
      /manufacturer\s*part|mpn/i,
    ]),
    comment: findAll([/^comment$/i, /comment|名称|器件名|品名/i]),
    footprint: findAll([/^footprint$/i, /footprint|封装/i]),
  }
}

/** 单个立创编号。 */
export const LCSC_RE = /^C\d{3,}$/i

/**
 * 组合采购编号（真实采购版 BOM 的写法）：
 *   `C17414(100)+C2907219(5)` = 100 个 C17414 + 5 个 C2907219
 *   `C17414` / `C17414(100)` / `C17414+C2907219`
 * @param {string} value
 * @returns {Array<{lcsc:string, qty:number|null}>|null} 解析失败返回 null
 */
export function parseLcscCombo(value) {
  const text = String(value ?? '').trim()
  if (text === '') return null
  const parts = text.split('+').map((s) => s.trim()).filter((s) => s !== '')
  if (parts.length === 0) return null
  const out = []
  for (const part of parts) {
    const m = /^(C\d{3,})(?:\s*[（(]\s*(\d+)\s*[)）])?$/i.exec(part)
    if (m === null) return null
    out.push({ lcsc: m[1].toUpperCase(), qty: m[2] === undefined ? null : Number(m[2]) })
  }
  return out
}

/** 是否为合法的立创编号（单个或组合）。 */
export function isValidLcsc(value) {
  const text = String(value ?? '').trim()
  if (text === '') return false
  if (LCSC_RE.test(text)) return true
  return parseLcscCombo(text) !== null
}

/** @param {{invoke:Function}} connector */
export async function run(connector) {
  // 鲁棒性：直接调用时 connector 可能为 null / 缺 invoke → 安全降级为 skip
  if (connector === null || connector === undefined || typeof connector.invoke !== 'function') {
    return { id: ID, title: TITLE, status: 'skip', summary: '需要连接编辑器（无连接器，跳过）', findings: [], evidence: {} }
  }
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
  let skipped = 0
  for (const [i, row] of rows.entries()) {
    const lineNo = i + 2 // 含表头
    const designator = cols.designator === null ? '' : String(row[cols.designator] ?? '')
    const qtyRaw = cols.quantity === null ? '' : String(row[cols.quantity] ?? '')
    const supplier = String(row[cols.supplierPart] ?? '')
    const label = designator !== '' ? designator : `第 ${lineNo} 行`

    // **评审 C6**：与 `bom-file.js`（离线检查）保持同一套规则，否则同一份 BOM
    // 走 api 与走文件会得到相反结论。实测差异：
    //   | | bom.js（旧） | bom-file.js |
    //   | 编号校验 | LCSC_RE（不支持组合） | isValidLcsc（支持 C17414(100)+C2907219(5)） |
    //   | DNP（数量 0） | 判 error | 跳过 |
    //   | 合计行（位号/编号/名称全空） | 判 error | 跳过 |
    // 真实采购版 BOM 同时含合计行、DNP 行与组合编号 → bom.js 报 3 处 error（FAIL），
    // bom-file.js 报 0 处（PASS）。

    // 合计行：位号与编号都为空 → 跳过（不是缺陷）
    if (designator === '' && supplier === '') { skipped += 1; continue }

    checked += 1

    // DNP 行（数量 0 / 空）：不报错（设计意图就是不贴）
    const qty = Number(qtyRaw)
    const isDnp = qtyRaw.trim() === '' || (Number.isFinite(qty) && qty === 0)
    if (!isDnp && (!Number.isFinite(qty) || qty < 0)) {
      findings.push({ level: 'error', message: `${label}：数量无效（"${qtyRaw}"）` })
    }

    if (designator === '') findings.push({ level: 'error', message: `第 ${lineNo} 行缺位号（Designator）` })
    if (supplier === '') {
      findings.push({ level: 'error', message: `${label}：缺立创编号（Supplier Part）` })
    } else if (!isValidLcsc(supplier)) {
      // 用 isValidLcsc（支持组合编号），与 bom-file.js 一致
      findings.push({ level: 'error', message: `${label}：立创编号格式不对（"${supplier}"，应为 C+数字 或 C123(数量)+C456(数量)）` })
    }
  }

  const bad = findings.filter((f) => f.level === 'error').length
  return {
    id: ID,
    title: TITLE,
    status: bad === 0 ? 'pass' : 'fail',
    summary: bad === 0
      ? `BOM ${checked} 行全部有立创编号${skipped > 0 ? `（跳过 ${skipped} 行合计/空行）` : ''}`
      : `BOM 有 ${bad} 处问题（共 ${checked} 行）`,
    findings,
    evidence: { rows: checked, skipped, columns: cols },
  }
}
