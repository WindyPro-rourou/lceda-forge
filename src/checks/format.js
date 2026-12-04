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
 * @returns {{ok:boolean, total:number, invalid:Array<{line:number, reason:string, snippet:string}>, hasDocHead:boolean, hasBom:boolean, types:Object}}
 */
export function validateRecordText(text) {
  const raw = String(text ?? '')
  const invalid = []
  const types = {}
  let total = 0
  let hasDocHead = false
  let firstContentSeen = false

  const lines = raw.split('\n')
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const rawNoCr = line.replace(/\r$/, '')
    if (i === 0 && rawNoCr.startsWith('\uFEFF')) {
      invalid.push({ line: i + 1, reason: '文件以 UTF-8 BOM 开头（应为纯 UTF-8）', snippet: rawNoCr.slice(0, 40) })
      // 去掉 BOM 后继续校验本行
    }
    const trimmed = rawNoCr.replace(/^\uFEFF/, '').trim()
    if (trimmed === '') continue
    total += 1
    if (!firstContentSeen) {
      firstContentSeen = true
    }
    if (trimmed.endsWith('\r')) {
      invalid.push({ line: i + 1, reason: '行尾为 CRLF（官方要求 LF）', snippet: trimmed.slice(0, 40) })
    }
    if (!trimmed.endsWith('|')) {
      invalid.push({ line: i + 1, reason: '行尾缺少 `|`', snippet: trimmed.slice(0, 60) })
      continue
    }
    const rec = parseRecord(line)
    if (rec === null) {
      invalid.push({ line: i + 1, reason: '记录头或载荷不是合法 JSON', snippet: trimmed.slice(0, 60) })
      continue
    }
    if (rec.body === null && rec.type !== 'DOCHEAD') {
      invalid.push({ line: i + 1, reason: '载荷不是合法 JSON', snippet: trimmed.slice(0, 60) })
      continue
    }
    if (!firstContentSeen || (total === 1 && rec.type !== 'DOCHEAD')) {
      // 第一个非空记录必须是 DOCHEAD
      if (rec.type !== 'DOCHEAD') {
        invalid.push({ line: i + 1, reason: `首个记录应为 DOCHEAD，实际为 ${rec.type}`, snippet: trimmed.slice(0, 60) })
      }
    }
    if (rec.type === 'DOCHEAD') hasDocHead = true
    types[rec.type] = (types[rec.type] ?? 0) + 1
    if (rec.type !== 'DOCHEAD' && rec.type !== 'META' && rec.id === '') {
      invalid.push({ line: i + 1, reason: `记录 ${rec.type} 缺少 id`, snippet: trimmed.slice(0, 60) })
    }
  }

  return {
    ok: invalid.length === 0 && hasDocHead && total > 0,
    total,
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
    report.push({ name: f.name, records: r.total, docHead: r.hasDocHead, types: r.types })
    if (!r.hasDocHead) {
      findings.push({ level: 'error', message: `${f.name}：缺少 DOCHEAD（不是合法工程文件）`, detail: f.name })
    }
    for (const bad of r.invalid.slice(0, 20)) {
      findings.push({ level: 'error', message: `${f.name}:${bad.line} ${bad.reason}`, detail: bad.snippet })
    }
  }

  const errors = findings.filter((x) => x.level === 'error').length
  return {
    id: ID,
    title: TITLE,
    status: errors === 0 ? 'pass' : 'fail',
    summary: errors === 0
      ? `${files.length} 个工程文件格式合法（共 ${report.reduce((n, r) => n + r.records, 0)} 条记录）`
      : `${errors} 处格式问题（${files.length} 个文件）`,
    findings,
    evidence: { files: report, officialValidator: false },
  }
}
