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
import { parseFile, splitSections } from '../format/epcb2.js'
import { scanFiles } from './deliverable.js'

export const ID = 'design-rule'
export const TITLE = '设计规则 ↔ 实际线宽'
export const kind = 'file'

const COPPER_RE = /\.(gtl|gbl|g\d+|gl\d+|gp\d+)$/i
/** 嘉立创常规工艺下限（1oz 铜厚），与 4.1.97 默认规则一致 */
const PROCESS_MIN_MM = 0.127

/**
 * 从 `.epcb2` 的 RULE 记录提取线宽规则。
 *
 * **评审 deepseek 4.1**：`.epcb2` 里有 17 条 RULE 记录，其中
 * `["RULE","TRACK","copperThickness1oz"]` / `copperThickness2oz` 就是线宽规则：
 *   `{"unit":"mm","track":{"isOpen":true,"content":[{"layerId":1,"stroMin":7.9921,"stroDef":10,"stroMax":100}]}}`
 *
 * ⚠️ **单位陷阱**：`unit` 字段写 `mm`，但数值实际是 **mil**（7.9921 = 8mil，
 * 10 = 10mil，100 = 100mil）。实测 Gerber 最小光圈 0.203mm = 7.99mil，
 * 正好等于 `stroMin` —— 印证数值是 mil。
 *
 * 旧实现只在 `.net`（JLCEDA JSON）里找 `designRule`，Protel2 网表不含设计规则
 * → 整个检查 skip。真实交付包（WORDO 4L）正是 Protel2 网表 + `.epcb2` RULE。
 *
 * @param {Array} records 整个 .epcb2 的记录
 * @returns {{min:number, default:number, max:number|null, source:string}|null} 单位 mm
 */
export function trackRuleFromEpcb2(records) {
  const sections = splitSections(records)
  const pcb = sections.find((s) => s.docType === 'PCB')
  if (pcb === undefined) return null
  let best = null
  for (const r of pcb.records) {
    if (r.tombstone || r.type !== 'RULE' || r.body === null) continue
    const id = String(r.id ?? '')
    if (!id.includes('"TRACK"')) continue
    const content = r.body.ruleContext?.track?.content
    if (!Array.isArray(content) || content.length === 0) continue
    const first = content[0]
    const minMil = Number(first.stroMin)
    const defMil = Number(first.stroDef)
    const maxMil = Number(first.stroMax)
    if (!Number.isFinite(minMil) || minMil <= 0) continue
    // unit 写 mm 但数值是 mil（实测 7.9921 = 8mil）→ 按 mil 换算成 mm
    const c = {
      min: minMil * MIL_TO_MM,
      default: Number.isFinite(defMil) && defMil > 0 ? defMil * MIL_TO_MM : minMil * MIL_TO_MM,
      max: Number.isFinite(maxMil) && maxMil > 0 ? maxMil * MIL_TO_MM : null,
      source: `epcb2 RULE ${id}`,
    }
    // 取最严格的（min 最小的）作为判据
    if (best === null || c.min < best.min) best = c
  }
  return best
}

const MIL_TO_MM = 0.0254

export async function run(ctx = {}) {
  const cwd = ctx.cwd ?? process.cwd()
  const config = ctx.config ?? {}
  const files = scanFiles(cwd)
  const netFiles = files.filter((f) => extname(f.name).toLowerCase() === '.net')
  const epcbFiles = files.filter((f) => extname(f.name).toLowerCase() === '.epcb2')
  if (netFiles.length === 0 && epcbFiles.length === 0) {
    return { id: ID, title: TITLE, status: 'skip', summary: '没有 .net 网表或 .epcb2 文件', findings: [], evidence: {} }
  }

  // 找线宽规则：优先 .epcb2 的 RULE（更权威），其次 .net 的 designRule
  let rule = null
  let ruleFile = ''
  for (const f of epcbFiles) {
    let recs
    try { recs = parseFile(f.path) } catch { continue }
    const r = trackRuleFromEpcb2(recs)
    if (r !== null) { rule = r; ruleFile = f.name; break }
  }
  if (rule === null) {
    for (const f of netFiles) {
      let parsed
      try { parsed = parseNetlistAuto(readFileSync(f.path, 'utf8')) } catch { continue }
      if (parsed.format !== 'jlceda-json') continue
      const r = trackRuleOf(parsed.designRule)
      if (r !== null && Number.isFinite(r.min)) { rule = r; ruleFile = f.name; break }
    }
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
