/**
 * 校验器：设计规则与实际一致性（DESIGN-RULE）
 *
 * JLCEDA JSON 网表里带**板子自己的设计规则**（`designRule.trackPhysics`）：
 *   copperThickness1oz → strokeValue["1"] = { default: 0.254, min: 0.127, max: 2.54 }（mm）
 * 真实项目的规则是权威的，比工具里的硬编码默认值更可信。
 *
 * 本检查做三件事：
 *   1. 读出板子声明的线宽规则（min/default/max）
 *   2. 与实际 Gerber 铜层的最小圆形光圈比对 —— 实际线宽不得低于声明的 min
 *   3. 与嘉立创常规工艺能力（默认 0.127mm）比对 —— 声明的 min 不得低于工艺下限
 *
 * 没有 JSON 网表时（如 Protel2 网表）→ skip。
 */
import { readFileSync } from 'node:fs'
import { extname } from 'node:path'
import { parseNetlistAuto, trackRuleOf } from '../format/netlist.js'
import { parseApertures } from '../format/gerber.js'
import { scanFiles } from './deliverable.js'

export const ID = 'design-rule'
export const TITLE = '设计规则 ↔ 实际线宽'
export const kind = 'file'

const COPPER_RE = /\.(gtl|gbl|g\d+|gl\d+|gp\d+)$/i
/** 嘉立创常规工艺下限（1oz 铜厚），与 4.1.97 默认规则一致 */
const PROCESS_MIN_MM = 0.127

export async function run(ctx = {}) {
  const cwd = ctx.cwd ?? process.cwd()
  const config = ctx.config ?? {}
  const files = scanFiles(cwd)
  const netFiles = files.filter((f) => extname(f.name).toLowerCase() === '.net')
  if (netFiles.length === 0) {
    return { id: ID, title: TITLE, status: 'skip', summary: '没有 .net 网表文件', findings: [], evidence: {} }
  }

  // 找带 designRule 的 JSON 网表
  let rule = null
  let ruleFile = ''
  for (const f of netFiles) {
    let parsed
    try { parsed = parseNetlistAuto(readFileSync(f.path, 'utf8')) } catch { continue }
    if (parsed.format !== 'jlceda-json') continue
    const r = trackRuleOf(parsed.designRule)
    if (r !== null && Number.isFinite(r.min)) { rule = r; ruleFile = f.name; break }
  }
  if (rule === null) {
    return {
      id: ID, title: TITLE, status: 'skip',
      summary: '网表里没有 designRule（Protel2 格式不含设计规则）',
      findings: [], evidence: { netFiles: netFiles.map((f) => f.name) },
    }
  }

  const findings = []
  const processMin = Number(config.expect?.minTraceMm ?? PROCESS_MIN_MM)

  // 1) 声明的 min 不得低于工艺能力
  if (Number.isFinite(rule.min) && rule.min < processMin - 1e-9) {
    findings.push({
      level: 'error',
      message: `板子声明的最小线宽 ${rule.min}mm 低于工艺下限 ${processMin}mm`,
      detail: ruleFile,
    })
  }

  // 2) 实际 Gerber 最小圆形光圈 vs 声明的 min
  const copper = files.filter((f) => COPPER_RE.test(f.name))
  let actualMin = null
  let actualFile = ''
  for (const f of copper) {
    let aps = []
    try { aps = parseApertures(readFileSync(f.path, 'utf8')) } catch { continue }
    for (const a of aps) {
      if (a.shape !== 'C') continue
      if (actualMin === null || a.a < actualMin) { actualMin = a.a; actualFile = f.name }
    }
  }
  if (actualMin !== null && Number.isFinite(rule.min) && actualMin < rule.min - 1e-6) {
    findings.push({
      level: 'error',
      message: `实际最小线宽 ${actualMin}mm 低于板子声明的 min ${rule.min}mm`,
      detail: actualFile,
    })
  }

  const errors = findings.filter((f) => f.level === 'error').length
  return {
    id: ID,
    title: TITLE,
    status: errors === 0 ? 'pass' : 'fail',
    summary: errors === 0
      ? `声明线宽 min ${rule.min} / 默认 ${rule.default}mm${actualMin !== null ? ` · 实际最小 ${actualMin}mm` : ''}`
      : `${errors} 项设计规则不一致`,
    findings,
    evidence: {
      ruleFile,
      rule,
      processMinMm: processMin,
      actualMinMm: actualMin,
      actualFile,
      copperFiles: copper.map((f) => f.name),
    },
  }
}
