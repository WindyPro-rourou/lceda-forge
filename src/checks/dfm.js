/**
 * 校验器：DFM 可制造性（线宽 / 钻孔）
 *
 * 只做「能从 Gerber + 钻孔文件静态量出来」的硬指标：
 *   - 铜层最小圆形光圈 ≈ 最小线宽（GTL/GBL/GL*）
 *   - 钻孔文件最小刀具直径
 * 与配置阈值比较，低于嘉立创常规能力 → FAIL。
 *
 * 默认阈值（嘉立创常规工艺，可在 lceda-forge.config.json 覆盖）：
 *   minTraceMm = 0.127 (5mil)
 *   minDrillMm = 0.20
 *
 * 真实背景：WORDO 项目曾出现 4mil 以下线宽引起 DRC 大面积报错；
 * USB 灯项目出现过孔/槽到铜 0.154–0.176mm 低于 NPTH 0.20mm 能力。
 */
import { readFileSync } from 'node:fs'
import { extname } from 'node:path'
import { parseApertures } from '../format/gerber.js'
import { parseExcellon } from '../format/excellon.js'
import { scanFiles } from './deliverable.js'

export const ID = 'dfm'
export const TITLE = 'DFM 可制造性（线宽/钻孔）'
export const kind = 'file'

const COPPER_RE = /\.(gtl|gbl|g\d+|gl\d+|gp\d+)$/i
const DEFAULTS = { minTraceMm: 0.127, minDrillMm: 0.2 }

export async function run(ctx = {}) {
  const cwd = ctx.cwd ?? process.cwd()
  const config = ctx.config ?? {}
  const limits = { ...DEFAULTS, ...(config.expect ?? {}) }
  const files = scanFiles(cwd)

  const copper = files.filter((f) => COPPER_RE.test(f.name))
  const drills = files.filter((f) => extname(f.name).toLowerCase() === '.drl')
  if (copper.length === 0 && drills.length === 0) {
    return { id: ID, title: TITLE, status: 'skip', summary: '没有 Gerber 铜层或钻孔文件（源工程目录）', findings: [], evidence: {} }
  }

  const findings = []

  // 1) 最小线宽（铜层最小圆形光圈）
  let minTrace = null
  let minTraceFile = ''
  for (const f of copper) {
    const aps = parseApertures(readFileSync(f.path, 'utf8')).filter((a) => a.shape === 'C')
    for (const a of aps) {
      if (minTrace === null || a.a < minTrace) { minTrace = a.a; minTraceFile = f.name }
    }
  }
  if (minTrace !== null && minTrace < limits.minTraceMm) {
    findings.push({
      level: 'error',
      message: `最小线宽 ${minTrace}mm < 能力下限 ${limits.minTraceMm}mm`,
      detail: minTraceFile,
    })
  }

  // 2) 最小钻孔
  let minDrill = null
  let minDrillFile = ''
  for (const f of drills) {
    const p = parseExcellon(readFileSync(f.path, 'utf8'))
    const k = p.unit === 'inch' ? 25.4 : 1
    for (const d of Object.values(p.tools)) {
      const mm = Number(d) * k
      if (!Number.isFinite(mm)) continue
      if (minDrill === null || mm < minDrill) { minDrill = mm; minDrillFile = f.name }
    }
  }
  if (minDrill !== null && minDrill < limits.minDrillMm) {
    findings.push({
      level: 'error',
      message: `最小钻孔 ${round3(minDrill)}mm < 能力下限 ${limits.minDrillMm}mm`,
      detail: minDrillFile,
    })
  }

  return {
    id: ID,
    title: TITLE,
    status: findings.length === 0 ? 'pass' : 'fail',
    summary: findings.length === 0
      ? `线宽 ≥${minTrace ?? '—'}mm · 钻孔 ≥${minDrill === null ? '—' : round3(minDrill)}mm`
      : `${findings.length} 项低于工艺能力`,
    findings,
    evidence: {
      minTraceMm: minTrace,
      minDrillMm: minDrill === null ? null : round3(minDrill),
      limits: { minTraceMm: limits.minTraceMm, minDrillMm: limits.minDrillMm },
      copperFiles: copper.length,
      drillFiles: drills.length,
    },
  }
}

const round3 = (n) => Math.round(n * 1000) / 1000
