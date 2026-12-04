/**
 * `.epcb2` / `.esch2` 记录格式解析（纯文本工程，离线可用）。
 *
 * 行格式（官方格式规范 + 真实文件实测）：
 *   实体记录：  {"type":"<类型>","ticket":<逻辑时钟>,"id":"<id>"}||{<载荷>}|
 *   墓碑记录：  {"type":"<类型>","ticket":<逻辑时钟>,"id":"<id>"}|||      ← 空载荷 = 删除标记
 *   文档头：    {"type":"DOCHEAD","ticket":N}||{"docType":"PCB",...}|     ← 无 id 字段
 *
 * 关键实测（真实 4 层板 .epcb2，36263 行）：
 *   - **29953 行（82.6%）是墓碑记录** —— 日志格式下「删除」是追加一条空载荷记录，
 *     最终一致性框架按 type+id+ticket 决定保留哪条；所以墓碑多 = 文件被反复增量保存过。
 *   - DOCHEAD / META 可以没有 id（用 type 唯一）。
 *   - id 可以是 JSON 编码的数组字符串，如 `["PAD_NET","7394b3…","1","e37"]`。
 *
 * 这里只做「只读静态分析」——不需要打开编辑器，因此可以直接在 CI / 代码评审里跑。
 */
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

/**
 * 找记录分隔符 `}||` 的位置 —— **必须跳过 JSON 字符串内的内容**。
 *
 * **评审 M3**：旧实现用 `text.indexOf('}||')`，若 id 或任何 JSON 字符串值里
 * 含 `}||`（如 `{"type":"ATTR","id":"a}||b"}||{...}`），会找错位置 →
 * `JSON.parse` 失败 → 记录**无声丢失**（返回 null，无 bodyError 标记）。
 *
 * 正确做法：从左到右扫描，跟踪是否在字符串内（`"` 配对 + `\` 转义），
 * 只在字符串外匹配 `}||`。
 *
 * @param {string} text
 * @returns {number} 分隔符起始下标；找不到返回 -1
 */
export function findSeparator(text) {
  let inString = false
  let escaped = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (escaped) { escaped = false; continue }
    if (ch === '\\' && inString) { escaped = true; continue }
    if (ch === '"') { inString = !inString; continue }
    if (!inString && ch === '}' && text[i + 1] === '|' && text[i + 2] === '|') return i
  }
  return -1
}

/**
 * 解析一行记录；非法行返回 null。
 * @returns {{type:string, ticket:number|null, id:string, body:object|null, tombstone:boolean, bodyError:string}|null}
 */
export function parseRecord(line) {
  const text = String(line ?? '').replace(/\r$/, '')
  if (text.trim() === '') return null
  const sep = findSeparator(text)
  if (sep < 0) return null
  let shell
  try { shell = JSON.parse(text.slice(0, sep + 1)) } catch { return null }
  let bodyText = text.slice(sep + 3).trim()
  if (bodyText.endsWith('|')) bodyText = bodyText.slice(0, -1)
  let body = null
  let bodyError = ''
  let tombstone = false
  if (bodyText === '') {
    tombstone = true // 空载荷 = 墓碑（删除标记），是合法记录
  } else {
    try { body = JSON.parse(bodyText) } catch (e) { bodyError = String(e && e.message || e) }
  }
  return {
    type: String(shell.type ?? ''),
    ticket: shell.ticket ?? null,
    id: String(shell.id ?? ''),
    body,
    tombstone,
    bodyError,
  }
}

/**
 * 解析整个文件为记录数组（跳过非法行，便于容错）。
 * @returns {Array} 每条含 tombstone / bodyError 标记
 */
export function parseFile(filePath) {
  const text = readFileSync(filePath, 'utf8')
  const records = []
  for (const line of text.split('\n')) {
    const rec = parseRecord(line)
    if (rec !== null) records.push(rec)
  }
  return records
}

/**
 * 文件级统计：实体/墓碑/坏行数量。
 * 墓碑占比高说明文件被反复增量保存（真实 4 层板：82.6% 是墓碑）。
 */
export function fileStats(records) {
  let entities = 0
  let tombstones = 0
  let broken = 0
  const types = new Map()
  for (const r of records) {
    if (r.bodyError !== '') broken += 1
    else if (r.tombstone) tombstones += 1
    else entities += 1
    types.set(r.type, (types.get(r.type) ?? 0) + 1)
  }
  const total = records.length
  return {
    total,
    entities,
    tombstones,
    broken,
    tombstoneRatio: total === 0 ? 0 : Math.round(tombstones / total * 1000) / 1000,
    types,
  }
}

/** 板框层 ID（官方 EPCB_LayerId.BOARD_OUTLINE = 11）。 */
export const BOARD_OUTLINE_LAYER = 11

/**
 * R / C 路径的顶点（与 `connectivity.js` 的 `polygonOf` 同一套语义，避免循环 import）。
 *
 * - `["R", x, yBottom, w, h, ...]` —— **y 是底边，向上延伸 h**（实测三次排除法确定）
 * - `["C", cx, cy, r, ...]` —— 离散成 16 边形
 */
function polygonOfBBox(inner) {
  if (inner[0] === 'R') {
    const x = Number(inner[1])
    const yBottom = Number(inner[2])
    const w = Number(inner[3])
    const h = Number(inner[4])
    if (![x, yBottom, w, h].every(Number.isFinite) || w <= 0 || h <= 0) return []
    const yTop = yBottom - h
    return [[x, yTop], [x + w, yTop], [x + w, yBottom], [x, yBottom]]
  }
  if (inner[0] === 'C') {
    const cx = Number(inner[1])
    const cy = Number(inner[2])
    const r = Number(inner[3])
    if (![cx, cy, r].every(Number.isFinite) || r <= 0) return []
    const pts = []
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2
      pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)])
    }
    return pts
  }
  return []
}

/**
 * 从 POLY 记录的 path 计算包围盒（PCB 单位 mil）。
 *
 * **评审（复核发现）**：`polygonOf` 已支持 R/C/L 三种路径格式，但这里**不是 R-aware**
 * —— `filter(typeof number)` 后按 x,y 成对取值，会把 R 的第 7 个参数（rotation/offset）
 * 当成一个 y 坐标。实测 trash-PCB1_1 的 R 板框 `["R",0,3937.0079,3937.0079,3937.0079,0,118.1102]`：
 *   - `polyBBox` → 高 3818.90mil（错）
 *   - `polygonOf` → 高 3937.01mil（对）
 *   - **差 3.00mm**
 * 影响 `summarizePcb` 的板框尺寸与 `clearance.js` 的 outline（铜皮到板框、20H 判定）。
 *
 * 修复：R / C 格式走 `polygonOf`（与 connectivity.js 统一），L 折线保持原逻辑。
 *
 * @param {Array} path
 * @returns {{minX:number,minY:number,maxX:number,maxY:number,widthMil:number,heightMil:number}|null}
 */
export function polyBBox(path) {
  if (!Array.isArray(path)) return null
  const inner = Array.isArray(path[0]) ? path[0] : path
  if (!Array.isArray(inner) || inner.length === 0) return null

  // R（矩形）/ C（圆）：委托 polygonOf（与 connectivity.js 同一套语义）
  if (inner[0] === 'R' || inner[0] === 'C') {
    const pts = polygonOfBBox(inner)
    if (pts.length < 3) return null
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
    for (const [x, y] of pts) {
      if (x < minX) minX = x
      if (x > maxX) maxX = x
      if (y < minY) minY = y
      if (y > maxY) maxY = y
    }
    if (!Number.isFinite(minX) || !Number.isFinite(minY)) return null
    return { minX, minY, maxX, maxY, widthMil: maxX - minX, heightMil: maxY - minY }
  }

  const nums = inner.filter((v) => typeof v === 'number' && Number.isFinite(v))
  if (nums.length < 4) return null
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
  // path 形如 [x, y, 'L', x, y, ...] —— 数值按 x,y 成对出现
  for (let i = 0; i + 1 < nums.length; i += 2) {
    const x = nums[i], y = nums[i + 1]
    if (x < minX) minX = x
    if (x > maxX) maxX = x
    if (y < minY) minY = y
    if (y > maxY) maxY = y
  }
  if (!Number.isFinite(minX) || !Number.isFinite(minY)) return null
  return { minX, minY, maxX, maxY, widthMil: maxX - minX, heightMil: maxY - minY }
}

/** 汇总 PCB 静态事实：层、板框尺寸、图元计数。 */
/** 铜层类型（用于统计「铜箔层」数量）。 */
const COPPER_LAYER_TYPES = new Set(['TOP', 'BOTTOM', 'INNER', 'INNER1', 'INNER2', 'MID', 'SIGNAL', 'PLANE'])

/**
 * 按 DOCHEAD 把记录切成文档段。
 * 真实 `.epcb2` 是**多个文档拼接**（SYMBOL / DEVICE / FOOTPRINT / FONT / PCB），
 * 必须只取 docType==='PCB' 的那一段，否则层表/图元会把库文件也算进来。
 * @param {Array} records
 * @returns {Array<{docType:string, uuid:string, records:Array}>}
 */
export function splitSections(records) {
  const sections = []
  let cur = null
  for (const r of records) {
    if (r.type === 'DOCHEAD') {
      cur = { docType: String(r.body?.docType ?? '?'), uuid: String(r.body?.uuid ?? ''), records: [] }
      sections.push(cur)
      continue
    }
    if (cur !== null) cur.records.push(r)
  }
  return sections
}

/**
 * 取 PCB 段的记录；没有 DOCHEAD 时（简化夹具）返回全部。
 * 墓碑记录（空载荷 = 删除标记）会被丢弃。
 */
export function pcbRecords(records) {
  const sections = splitSections(records)
  const pcb = sections.find((s) => s.docType === 'PCB')
  const src = pcb !== undefined ? pcb.records : (sections.length > 0 ? sections[0].records : records)
  return src.filter((r) => !r.tombstone)
}

/** 从 LAYER 记录里取 layerId（body.layerId 优先，其次 id 数组 ["LAYER", N]）。 */
function layerIdOf(rec) {
  const fromBody = rec.body?.layerId
  if (fromBody !== undefined && fromBody !== null) return Number(fromBody)
  try {
    const arr = JSON.parse(rec.id)
    if (Array.isArray(arr) && arr[0] === 'LAYER') return Number(arr[1])
  } catch { /* id 不是数组 */ }
  return NaN
}

/**
 * 汇总 PCB 静态事实：层、板框尺寸、图元计数。
 *
 * 层数语义（对照 PCBInfo 的「层: 总计 24, 铜箔层 4」）：
 *   - `.epcb2` 的 LAYER 表声明**全部层 ID**（实测 262 个，含 200 个 Custom 预留）
 *   - `use: true` 的才是在用的 → `usedLayerCount`
 *   - 其中 layerType 属于铜层的 → `copperLayerCount`
 */
export function summarizePcb(allRecords) {
  const records = pcbRecords(allRecords)
  const layerMap = new Map()
  let outline = null
  const counts = {}

  for (const rec of records) {
    counts[rec.type] = (counts[rec.type] ?? 0) + 1
    if (rec.type === 'LAYER' && rec.body) {
      const id = layerIdOf(rec)
      if (Number.isFinite(id) && !layerMap.has(id)) {
        const type = String(rec.body.layerType ?? rec.body.type ?? '')
        layerMap.set(id, {
          id,
          name: String(rec.body.layerName ?? rec.body.name ?? ''),
          type,
          // 只有显式 use:false 才算「未启用」；字段缺失时按启用处理（简化夹具/旧版本）
          use: rec.body.use !== false,
          isCopper: COPPER_LAYER_TYPES.has(type.toUpperCase()),
        })
      }
    }
    if (rec.type === 'POLY' && rec.body && Number(rec.body.layerId) === BOARD_OUTLINE_LAYER) {
      const box = polyBBox(rec.body.path)
      if (box !== null) {
        outline = outline === null ? box : {
          minX: Math.min(outline.minX, box.minX),
          minY: Math.min(outline.minY, box.minY),
          maxX: Math.max(outline.maxX, box.maxX),
          maxY: Math.max(outline.maxY, box.maxY),
          widthMil: Math.max(outline.maxX, box.maxX) - Math.min(outline.minX, box.minX),
          heightMil: Math.max(outline.maxY, box.maxY) - Math.min(outline.minY, box.minY),
        }
      }
    }
  }

  const layers = [...layerMap.values()].sort((a, b) => a.id - b.id)
  const used = layers.filter((l) => l.use)
  const copper = used.filter((l) => l.isCopper)
  return {
    layers,
    layerCount: layers.length,          // LAYER 表声明的层 ID 总数
    usedLayerCount: used.length,        // use:true（在用）
    copperLayerCount: copper.length,    // 在用铜层
    copperLayerIds: copper.map((l) => l.id),
    outline,
    widthMil: outline?.widthMil ?? null,
    heightMil: outline?.heightMil ?? null,
    widthMm: outline ? round2(outline.widthMil * 0.0254) : null,
    heightMm: outline ? round2(outline.heightMil * 0.0254) : null,
    counts,
    recordCount: records.length,
  }
}

/** 在工程目录里找主 .epcb2（取 pcb/ 下第一个）。 */
export function findPcbFile(projectDir) {
  const pcbDir = join(projectDir, 'pcb')
  try {
    if (statSync(pcbDir).isDirectory()) {
      const f = readdirSync(pcbDir).find((n) => n.endsWith('.epcb2'))
      if (f !== undefined) return join(pcbDir, f)
    }
  } catch { /* fall through */ }
  return null
}

const round2 = (n) => Math.round(n * 100) / 100
