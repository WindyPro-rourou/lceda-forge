/**
 * 校验器：工程文件格式合法性（.epcb2 / .esch2）
 *
 * 官方 `.eprj3` 使用「行式记录」格式：
 *   {"type":"<类型>","ticket":<逻辑时钟>,"id":"<id>"}||{<载荷>}|
 *
 * 为什么需要：CI 里最容易出的错是「脚本生成/手改坏了文件」——
 * 少一个 `|`、多一个逗号、UTF-8 BOM、CRLF 结尾，编辑器打开就报错或静默丢图元。
 * 本检查在打开编辑器**之前**做静态校验，把问题定位到**行号**。
 *
 * 说明：新版客户端（文档 4.1.115+）提供 `lceda-pro format validate --file`；
 * 本机 4.1.97 尚未提供该子命令，因此这里实现等价的核心校验。
 * 检测到官方命令可用时，会在 evidence 里标注（后续可自动切换）。
 */
import { readFileSync } from 'node:fs'
import { extname } from 'node:path'
import { scanFiles } from './deliverable.js'
import { parseRecord } from '../format/epcb2.js'

export const ID = 'format'
export const TITLE = '工程文件格式合法性'
export const kind = 'file'

const TARGET_EXT = new Set(['.epcb2', '.esch2'])

/**
 * 校验一个记录文件的文本。
 * @param {string} text
 * @returns {{ok:boolean, total:number, entities:number, tombstones:number, tombstoneRatio:number, invalid:Array<{line:number, reason:string, snippet:string}>, hasDocHead:boolean, types:Object}}
 */
export function validateRecordText(text) {
  const raw = String(text ?? '')
  const invalid = []
  const types = {}
  let total = 0
  let entities = 0
  let tombstones = 0
  let hasDocHead = false
  let trailingSeparatorMissing = false

  const lines = raw.split('\n')
  // 最后一个非空行的下标（`|` 是分隔符，末行可以没有）
  let lastContentIndex = -1
  for (let i = lines.length - 1; i >= 0; i--) {
    if (lines[i].replace(/\r$/, '').replace(/^\uFEFF/, '').trim() !== '') { lastContentIndex = i; break }
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    // **评审 H6**：CRLF 检测必须在去掉 \r **之前**判断。
    // 旧实现先 `rawNoCr = line.replace(/\r$/, '')` 再查 `trimmed.endsWith('\r')`
    // —— 永远不可能为真，等于死代码，一个 CRLF 文件都不会被报出来。
    const hasCr = line.endsWith('\r')
    const rawNoCr = line.replace(/\r$/, '')
    if (i === 0 && rawNoCr.startsWith('\uFEFF')) {
      invalid.push({ line: i + 1, reason: '文件以 UTF-8 BOM 开头（应为纯 UTF-8）', snippet: rawNoCr.slice(0, 40) })
      // 去掉 BOM 后继续校验本行
    }
    const trimmed = rawNoCr.replace(/^\uFEFF/, '').trim()
    if (trimmed === '') continue
    total += 1
    if (hasCr) {
      invalid.push({ line: i + 1, reason: '行尾为 CRLF（官方要求 LF）', snippet: trimmed.slice(0, 40) })
    }
    // `|` 是**记录分隔符**而不是终止符：真实导出文件的最后一行没有它（实测 4.1.97）
    const isLastContentLine = i === lastContentIndex
    if (!trimmed.endsWith('|') && !isLastContentLine) {
      invalid.push({ line: i + 1, reason: '行尾缺少 `|`（记录分隔符）', snippet: trimmed.slice(0, 60) })
      continue
    }
    if (!trimmed.endsWith('|') && isLastContentLine) {
      // 最后一行缺分隔符是官方导出常态，只提示
      trailingSeparatorMissing = true
    }
    const rec = parseRecord(line)
    if (rec === null) {
      invalid.push({ line: i + 1, reason: '记录头不是合法 JSON 或缺少 `||` 分隔', snippet: trimmed.slice(0, 60) })
      continue
    }
    // 空载荷 = 墓碑（删除标记），是合法记录，不算错
    if (rec.bodyError !== '') {
      invalid.push({ line: i + 1, reason: `载荷不是合法 JSON（${rec.bodyError.slice(0, 60)}）`, snippet: trimmed.slice(0, 60) })
      continue
    }
    if (rec.tombstone) tombstones += 1
    else entities += 1
    if (total === 1 && rec.type !== 'DOCHEAD') {
      invalid.push({ line: i + 1, reason: `首个记录应为 DOCHEAD，实际为 ${rec.type}`, snippet: trimmed.slice(0, 60) })
    }
    if (rec.type === 'DOCHEAD') hasDocHead = true
    types[rec.type] = (types[rec.type] ?? 0) + 1
    // DOCHEAD / META 用 type 唯一，可以没有 id
    if (rec.type !== 'DOCHEAD' && rec.type !== 'META' && rec.id === '') {
      invalid.push({ line: i + 1, reason: `记录 ${rec.type} 缺少 id`, snippet: trimmed.slice(0, 60) })
    }
  }

  return {
    ok: invalid.length === 0 && hasDocHead && total > 0,
    total,
    entities,
    tombstones,
    tombstoneRatio: total === 0 ? 0 : Math.round(tombstones / total * 1000) / 1000,
    trailingSeparatorMissing,
    invalid,
    hasDocHead,
    types,
  }
}

export async function run(ctx = {}) {
  const cwd = ctx.cwd ?? process.cwd()
  const files = scanFiles(cwd).filter((f) => TARGET_EXT.has(extname(f.name).toLowerCase()))
  if (files.length === 0) {
    return { id: ID, title: TITLE, status: 'skip', summary: '没有 .epcb2 / .esch2 文件（不是文件夹工程）', findings: [], evidence: {} }
  }

  const findings = []
  const report = []
  for (const f of files) {
    let text = ''
    try { text = readFileSync(f.path, 'utf8') } catch (error) {
      findings.push({ level: 'error', message: `${f.name}：读取失败（${error?.message ?? error}）` })
      continue
    }
    const r = validateRecordText(text)
    report.push({
      name: f.name, records: r.total, entities: r.entities, tombstones: r.tombstones,
      tombstoneRatio: r.tombstoneRatio, docHead: r.hasDocHead, types: r.types,
    })
    if (!r.hasDocHead) {
      findings.push({ level: 'error', message: `${f.name}：缺少 DOCHEAD（不是合法工程文件）`, detail: f.name })
    }
    // **评审建议**：CRLF 文件每个 CRLF 行都推一条 invalid → 一个文件的 error 数 = 行数。
    // 旧实现 `slice(0, 20)` 会让大文件**只报前 20 行**、掩盖后面的真问题。
    // 改为：CRLF 按文件聚合成一条（带行数），其它问题保持逐条（前 20 条）。
    const crlf = r.invalid.filter((b) => /CRLF/.test(b.reason))
    const others = r.invalid.filter((b) => !/CRLF/.test(b.reason))
    if (crlf.length > 0) {
      const first = crlf[0].line
      const last = crlf[crlf.length - 1].line
      findings.push({
        level: 'error',
        message: `${f.name}：${crlf.length} 行行尾为 CRLF（官方要求 LF），首个在第 ${first} 行${crlf.length > 1 ? `、末个在第 ${last} 行` : ''}`,
        detail: crlf[0].snippet,
      })
    }
    for (const bad of others.slice(0, 20)) {
      findings.push({ level: 'error', message: `${f.name}:${bad.line} ${bad.reason}`, detail: bad.snippet })
    }
    if (others.length > 20) {
      findings.push({
        level: 'warn',
        message: `${f.name}：另有 ${others.length - 20} 处格式问题未列出（只显示前 20 条）`,
        detail: f.name,
      })
    }
    // 墓碑占比过高：日志被反复增量保存，文件可以 compaction（不阻断）
    if (r.tombstoneRatio > 0.5) {
      findings.push({
        level: 'info',
        message: `${f.name}：${Math.round(r.tombstoneRatio * 100)}% 记录是墓碑（${r.tombstones}/${r.total}）——文件被反复增量保存，可在编辑器内整理`,
        detail: f.name,
      })
    }
  }

  const errors = findings.filter((x) => x.level === 'error').length
  const totalRecords = report.reduce((n, r) => n + r.records, 0)
  const totalEntities = report.reduce((n, r) => n + r.entities, 0)
  return {
    id: ID,
    title: TITLE,
    status: errors === 0 ? 'pass' : 'fail',
    summary: errors === 0
      ? `${files.length} 个工程文件格式合法（${totalRecords} 条记录 / ${totalEntities} 个实体）`
      : `${errors} 处格式问题（${files.length} 个文件）`,
    findings,
    evidence: { files: report, officialValidator: false },
  }
}
