/**
 * 极简 xlsx 读取（零依赖）。
 *
 * 现实约束：真实交付包的 BOM / PnP / 购物车都是 **xlsx**，而工具链（CI、脚本）
 * 更适合处理 CSV。本模块用 Node 内置 zlib 直接解 ZIP + 读 sheet XML，
 * 把 xlsx 转成二维数组，不引入任何第三方依赖。
 *
 * xlsx 结构（OOXML）：
 *   [Content_Types].xml
 *   xl/workbook.xml            ← sheet 列表与 r:id
 *   xl/_rels/workbook.xml.rels ← r:id → worksheets/sheetN.xml
 *   xl/sharedStrings.xml       ← 共享字符串表（<si><t>…</t></si>）
 *   xl/worksheets/sheet1.xml   ← <row><c r="A1" t="s"><v>0</v></c></row>
 *
 * 支持：共享字符串、内联字符串（t="inlineStr"）、数值、布尔、公式缓存值；
 * 不支持：样式、合并单元格、多级表头、日期格式推断（日期按原始序列号返回）。
 */
import { readFileSync } from 'node:fs'
import { inflateRawSync } from 'node:zlib'

const SIG = 0x06054b50 // EOCD

/**
 * 读取 ZIP 的中央目录，返回 { name → { offset, compressedSize, method } }。
 * @param {Buffer} buf
 */
export function readZipEntries(buf) {
  // 从尾部找 EOCD
  let eocd = -1
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 66000); i--) {
    if (buf.readUInt32LE(i) === SIG) { eocd = i; break }
  }
  if (eocd < 0) throw new Error('不是有效的 ZIP/xlsx（找不到 EOCD）')
  const total = buf.readUInt16LE(eocd + 10)
  const cdOffset = buf.readUInt32LE(eocd + 16)
  const entries = new Map()
  let p = cdOffset
  for (let i = 0; i < total; i++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) break
    const method = buf.readUInt16LE(p + 10)
    const compressedSize = buf.readUInt32LE(p + 20)
    const nameLen = buf.readUInt16LE(p + 28)
    const extraLen = buf.readUInt16LE(p + 30)
    const commentLen = buf.readUInt16LE(p + 32)
    const localOffset = buf.readUInt32LE(p + 42)
    const name = buf.subarray(p + 46, p + 46 + nameLen).toString('utf8')
    entries.set(name, { method, compressedSize, localOffset })
    p += 46 + nameLen + extraLen + commentLen
  }
  return entries
}

/** 取出某个 entry 的解压内容。 */
export function readZipFile(buf, entry) {
  const p = entry.localOffset
  if (buf.readUInt32LE(p) !== 0x04034b50) throw new Error('本地文件头损坏')
  const nameLen = buf.readUInt16LE(p + 26)
  const extraLen = buf.readUInt16LE(p + 28)
  const start = p + 30 + nameLen + extraLen
  const raw = buf.subarray(start, start + entry.compressedSize)
  if (entry.method === 0) return raw
  if (entry.method === 8) return inflateRawSync(raw)
  throw new Error(`不支持的压缩方式 ${entry.method}`)
}

/** 极简 XML 文本抽取（按标签名取所有内容）。 */
function textsOf(xml, tag) {
  const out = []
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'g')
  let m
  while ((m = re.exec(xml)) !== null) out.push(m[1])
  return out
}

export function unescapeXml(s) {
  return String(s)
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(Number(d)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/&amp;/g, '&')
}

/** 解析 sharedStrings.xml → 字符串数组。 */
export function parseSharedStrings(xml) {
  const out = []
  // <si> 可能含多个 <t>（富文本），拼起来
  for (const si of textsOf(xml, 'si')) {
    const parts = textsOf(si, 't').map(unescapeXml)
    out.push(parts.join(''))
  }
  return out
}

/** Excel 的最大列索引（XFD = 16383）。 */
const MAX_COL_INDEX = 16383

/**
 * 列字母 → 0 基索引（A=0, B=1, AA=26）。
 *
 * **评审 M6**：旧实现无上限，`colToIndex("ZZZZZZZZZZ")` 返回 146813779479509，
 * 调用方 `while (cells.length < idx) cells.push('')` 会为一个单元格分配
 * 1.4 亿个空字符串 → **内存耗尽**（恶意/损坏 xlsx 的 `r="ZZZZZZZZZZ1"` 即可触发）。
 * 改为超过 Excel 上限（XFD = 16383）时返回 -1，调用方跳过该单元格。
 *
 * @param {string} letters
 * @returns {number} 0 基索引；非法或超限时返回 -1
 */
export function colToIndex(letters) {
  let n = 0
  for (const ch of String(letters).toUpperCase()) {
    const v = ch.charCodeAt(0) - 64
    if (v < 1 || v > 26) return -1
    n = n * 26 + v
    if (n - 1 > MAX_COL_INDEX) return -1 // 超 Excel 上限
  }
  return n - 1
}

/**
 * 解析 sheet XML → 二维数组（空单元格补 ''）。
 * @param {string} xml
 * @param {string[]} shared
 */
export function parseSheet(xml, shared) {
  const rows = []
  for (const rowXml of textsOf(xml, 'row')) {
    const cells = []
    // **评审 C3（严重）**：旧正则 `/<c\s([^>]*?)\/?>(?:([\s\S]*?)<\/c>)?/g` 的 inner 分组是**可选**的。
    // 自闭合单元格 `<c r="B2"/>` 会让 `[\s\S]*?` 一直吃到**下一个** `</c>`，
    // 把后一个单元格的内容据为己有：
    //   - 丢列：`["C1", "", "C1525"]` → `["C1", ""]`（立创编号整列丢失）
    //   - **值错位**（更危险）：`<c r="B2"/><c r="C2"><v>999</v></c>` → `["R1","999"]`
    //     即 999 被当成「数量」列的值 → bom-file / bom-pnp / cost / cart 全部读错数据。
    //
    // 修复：用 `(?:\/>|>([\s\S]*?)<\/c>)` 明确区分自闭合与有内容两种形式，
    // 自闭合时 inner 为 undefined（不会吞后一格）。
    for (const c of rowXml.matchAll(/<c\s([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = c[1] ?? ''
      const inner = c[2] ?? ''
      const ref = /r="([A-Z]+)\d+"/.exec(attrs)?.[1] ?? ''
      const type = /t="([^"]+)"/.exec(attrs)?.[1] ?? ''
      const idx = ref === '' ? cells.length : colToIndex(ref)
      // **评审 M6**：colToIndex 对超限/非法列返回 -1 —— 必须跳过，
      // 否则 `while (cells.length < -1)` 虽不循环，但 `cells[-1] = value` 会污染数组原型。
      if (idx < 0) continue
      let value = ''
      if (type === 'inlineStr') {
        value = textsOf(inner, 't').map(unescapeXml).join('')
      } else {
        const v = /<v>([\s\S]*?)<\/v>/.exec(inner)?.[1]
        if (v !== undefined) {
          value = type === 's' ? (shared[Number(v)] ?? '') : (type === 'b' ? (v === '1' ? 'TRUE' : 'FALSE') : unescapeXml(v))
        }
      }
      while (cells.length < idx) cells.push('')
      cells[idx] = value
    }
    rows.push(cells)
  }
  return rows
}

/**
 * 读取 xlsx 的第一个（或指定序号的）工作表。
 * @param {string|Buffer} input 文件路径或内容
 * @param {object} opts { sheet: 0 基序号 }
 * @returns {{rows: string[][], sheetName: string, sheets: string[]}}
 */
export function readXlsx(input, { sheet = 0 } = {}) {
  const buf = typeof input === 'string' ? readFileSync(input) : input
  const entries = readZipEntries(buf)
  const get = (name) => {
    const e = entries.get(name)
    return e === undefined ? null : readZipFile(buf, e).toString('utf8')
  }

  const sharedXml = get('xl/sharedStrings.xml')
  const shared = sharedXml === null ? [] : parseSharedStrings(sharedXml)

  // sheet 名称与目标文件
  //
  // **评审 M4 + 新发现（属性顺序）**：
  //   - 旧正则要求 `Id` 在 `Target` **之前** —— OOXML 不规定属性顺序，
  //     `Target` 在前的合法文件会解析不出 relMap。
  //   - 旧正则要求 `name` 在 `r:id` **之前** —— 同样问题，sheetName 会退化成路径。
  //   - 真实 USB BOM 恰好两个条件都不满足 → relMap 空 → 靠 `??` 兜底才没崩。
  //     **两个 bug 互相掩盖**，任一单独修都会暴露另一个。
  // → 改为先取整个标签，再按属性名提取（顺序无关）。
  const wbXml = get('xl/workbook.xml') ?? ''
  const relsXml = get('xl/_rels/workbook.xml.rels') ?? ''
  const attrOf = (tag, name) => {
    const m = new RegExp(`(?:^|\\s)${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}="([^"]*)"`).exec(tag)
    return m === null ? null : m[1]
  }
  const relMap = new Map()
  for (const m of relsXml.matchAll(/<Relationship\s([^>]*?)\/?>/g)) {
    const tag = m[1]
    const id = attrOf(tag, 'Id')
    const tgt = attrOf(tag, 'Target')
    if (id === null || tgt === null) continue
    relMap.set(id, tgt)
  }
  const sheetRefs = []
  for (const m of wbXml.matchAll(/<sheet\s([^>]*?)\/?>/g)) {
    const tag = m[1]
    const name = attrOf(tag, 'name')
    const rid = attrOf(tag, 'r:id')
    if (name === null || rid === null) continue
    // **评审 M5**：sheet 名未做 XML 反转义 → `A&amp;B` 原样输出
    sheetRefs.push({ name: unescapeXml(name), rid })
  }
  if (sheetRefs.length === 0) {
    // 退路：直接找第一个 worksheet
    const first = [...entries.keys()].filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/.test(k)).sort()[0]
    if (first === undefined) throw new Error('xlsx 里没有工作表')
    return { rows: parseSheet(get(first) ?? '', shared), sheetName: first, sheets: [first] }
  }

  const target = sheetRefs[Math.min(sheet, sheetRefs.length - 1)]
  let path = relMap.get(target.rid) ?? `worksheets/sheet${sheet + 1}.xml`
  // **评审 M4**：Target 可能是绝对路径 `/xl/worksheets/sheet1.xml` 或相对 `../xl/...`。
  // 旧实现对已带 `xl/` 前缀的路径又加了一次 → `xl/xl/worksheets/sheet1.xml` → 抛错。
  path = normalizeSheetPath(path)
  const xml = get(path)
  if (xml === null) throw new Error(`找不到工作表文件 ${path}`)
  return {
    rows: parseSheet(xml, shared),
    sheetName: target.name,
    sheets: sheetRefs.map((s) => s.name),
  }
}

/**
 * 归一化 rels 里的 Target 路径 → zip 内的条目名。
 *
 * **评审 M4**：Target 有三种合法写法，旧实现只处理了「相对路径」：
 *   - `worksheets/sheet1.xml`     → `xl/worksheets/sheet1.xml`
 *   - `/xl/worksheets/sheet1.xml` → 旧实现拼成 `xl/xl/worksheets/sheet1.xml` ✘
 *   - `../xl/worksheets/sheet1.xml` → 旧实现拼成 `xl/../xl/...` ✘
 *
 * @param {string} target
 * @returns {string} zip 条目名
 */
export function normalizeSheetPath(target) {
  let p = String(target ?? '').trim()
  // 去掉前导 `/`（绝对路径）
  p = p.replace(/^\/+/, '')
  // 消解 `../` 前缀（rels 的 base 是 `xl/`）
  while (p.startsWith('../')) p = p.slice(3)
  // 已经有 `xl/` 前缀 → 不再加
  if (p.startsWith('xl/')) return p
  return `xl/${p}`
}

/** 二维数组 → CSV 文本（RFC4180，带引号转义）。 */
export function rowsToCsv(rows) {
  const esc = (s) => {
    const t = String(s ?? '')
    return /[",\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t
  }
  return rows.map((r) => r.map(esc).join(',')).join('\n') + '\n'
}
