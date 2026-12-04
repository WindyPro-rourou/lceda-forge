/**
 * `.epcb2` / `.esch2` 记录格式解析（纯文本工程，离线可用）。
 *
 * 行格式（官方格式规范）：
 *   {"type":"<类型>","ticket":<逻辑时钟>,"id":"<16位hex>"}||{<载荷>}|
 * 行尾必须是 `|` + LF；外壳与载荷之间用 `||` 分隔。
 *
 * 这里只做「只读静态分析」——不需要打开编辑器，因此可以直接在 CI / 代码评审里跑。
 */
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

/** 解析一行记录；非法行返回 null。 */
export function parseRecord(line) {
  const text = String(line ?? '').replace(/\r$/, '')
  if (text.trim() === '') return null
  const sep = text.indexOf('}||')
  if (sep < 0) return null
  let shell
  try { shell = JSON.parse(text.slice(0, sep + 1)) } catch { return null }
  let bodyText = text.slice(sep + 3).trim()
  if (bodyText.endsWith('|')) bodyText = bodyText.slice(0, -1)
  let body = null
  if (bodyText !== '') {
    try { body = JSON.parse(bodyText) } catch { body = null }
  }
  return { type: String(shell.type ?? ''), ticket: shell.ticket ?? null, id: String(shell.id ?? ''), body }
}

/** 解析整个文件为记录数组（跳过非法行，便于容错）。 */
export function parseFile(filePath) {
  const text = readFileSync(filePath, 'utf8')
  const records = []
  for (const line of text.split('\n')) {
    const rec = parseRecord(line)
    if (rec !== null) records.push(rec)
  }
  return records
}

/** 板框层 ID（官方 EPCB_LayerId.BOARD_OUTLINE = 11）。 */
export const BOARD_OUTLINE_LAYER = 11

/** 从 POLY 记录的 path 计算包围盒（PCB 单位 mil）。 */
export function polyBBox(path) {
  if (!Array.isArray(path)) return null
  const nums = path.filter((v) => typeof v === 'number' && Number.isFinite(v))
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
export function summarizePcb(records) {
  const layers = []
  const seen = new Set()
  let outline = null
  const counts = {}

  for (const rec of records) {
    counts[rec.type] = (counts[rec.type] ?? 0) + 1
    if (rec.type === 'LAYER' && rec.body) {
      const id = Number(rec.body.layerId ?? rec.body.id)
      if (Number.isFinite(id) && !seen.has(id)) {
        seen.add(id)
        layers.push({
          id,
          name: String(rec.body.name ?? rec.body.layerName ?? ''),
          type: String(rec.body.type ?? rec.body.layerType ?? ''),
        })
      }
    }
    if (rec.type === 'POLY' && rec.body && Number(rec.body.layerId) === BOARD_OUTLINE_LAYER) {
      const box = polyBBox(rec.body.path)
      if (box !== null) {
        // 多个板框取并集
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

  layers.sort((a, b) => a.id - b.id)
  return {
    layers,
    layerCount: layers.length,
    outline,
    widthMil: outline?.widthMil ?? null,
    heightMil: outline?.heightMil ?? null,
    widthMm: outline ? round2(outline.widthMil * 0.0254) : null,
    heightMm: outline ? round2(outline.heightMil * 0.0254) : null,
    counts,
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
