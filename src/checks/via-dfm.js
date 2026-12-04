/**
 * 校验器：过孔与安装孔 DFM（VIA-DRILL）
 *
 * 从 `.epcb2` 的 VIA / PAD 记录直接量（**不需要打开编辑器**）：
 *   VIA: { centerX, centerY, holeDiameter, viaDiameter, netName, viaType }
 *   PAD: { num: "MH1", layerId: 12, hole: { width, height, holeType }, plated, defaultPad: { width, height } }
 *
 * 判定（嘉立创常规工艺，可在 config.expect 覆盖）：
 *   - 过孔钻孔直径 ≥ minViaHoleMm（默认 0.20mm）
 *   - 过孔外径 ≥ 钻孔 + 2×minAnnularRingMm（默认环宽 0.127mm=5mil）
 *   - 非金属化安装孔（plated:false）报告数量与尺寸，提示核对孔到铜间距
 *
 * 单位：`.epcb2` 的坐标/尺寸是 **mil**（实测 viaDiameter=24 / holeDiameter=12 即 24/12 mil）。
 */
import { extname } from 'node:path'
import { parseFile, pcbRecords } from '../format/epcb2.js'
import { scanFiles } from './deliverable.js'

export const ID = 'via-dfm'
export const TITLE = '过孔/安装孔 DFM'
export const kind = 'file'

const MIL_TO_MM = 0.0254
const DEFAULTS = { minViaHoleMm: 0.2, minAnnularRingMm: 0.127 }

const round3 = (n) => Math.round(n * 1000) / 1000

export async function run(ctx = {}) {
  const cwd = ctx.cwd ?? process.cwd()
  const config = ctx.config ?? {}
  const limits = { ...DEFAULTS, ...(config.expect ?? {}) }

  const files = scanFiles(cwd).filter((f) => extname(f.name).toLowerCase() === '.epcb2')
  if (files.length === 0) {
    return { id: ID, title: TITLE, status: 'skip', summary: '没有 .epcb2（无法离线量过孔）', findings: [], evidence: {} }
  }

  const findings = []
  let viaCount = 0
  let minHole = null
  let minRing = null
  const holes = []
  const vias = []
  for (const f of files) {
    let recs
    try { recs = pcbRecords(parseFile(f.path)) } catch (error) {
      findings.push({ level: 'error', message: `${f.name}: 解析失败（${error?.message ?? error}）` })
      continue
    }
    for (const r of recs) {
      if (r.type === 'VIA' && r.body) {
        const hole = Number(r.body.holeDiameter)
        const dia = Number(r.body.viaDiameter)
        if (!Number.isFinite(hole) || !Number.isFinite(dia)) continue
        viaCount += 1
        const holeMm = hole * MIL_TO_MM
        const ringMm = ((dia - hole) / 2) * MIL_TO_MM
        if (minHole === null || holeMm < minHole) minHole = holeMm
        if (minRing === null || ringMm < minRing) minRing = ringMm
        vias.push({ net: String(r.body.netName ?? ''), holeMm: round3(holeMm), diaMm: round3(dia * MIL_TO_MM), ringMm: round3(ringMm) })
        if (holeMm < limits.minViaHoleMm) {
          findings.push({ level: 'error', message: `过孔钻孔 ${round3(holeMm)}mm < 工艺下限 ${limits.minViaHoleMm}mm`, detail: `net=${r.body.netName ?? '?'}` })
        }
        if (ringMm < limits.minAnnularRingMm) {
          findings.push({ level: 'error', message: `过孔环宽 ${round3(ringMm)}mm < 下限 ${limits.minAnnularRingMm}mm（外径 ${round3(dia * MIL_TO_MM)}mm / 孔 ${round3(holeMm)}mm）`, detail: `net=${r.body.netName ?? '?'}` })
        }
      }
      if (r.type === 'PAD' && r.body) {
        const hole = r.body.hole
        if (hole === undefined || hole === null) continue
        const w = Number(hole.width)
        const h = Number(hole.height)
        if (!Number.isFinite(w)) continue
        holes.push({
          num: String(r.body.num ?? '?'),
          plated: r.body.plated === true,
          holeType: String(hole.holeType ?? ''),
          widthMm: round3(w * MIL_TO_MM),
          heightMm: round3((Number.isFinite(h) ? h : w) * MIL_TO_MM),
          x: Number(r.body.centerX ?? NaN),
          y: Number(r.body.centerY ?? NaN),
        })
      }
    }
  }

  const npth = holes.filter((h) => !h.plated)
  if (npth.length > 0) {
    findings.push({
      level: 'info',
      message: `${npth.length} 个非金属化孔（${npth.map((h) => `${h.num}:${h.widthMm}mm`).slice(0, 6).join(', ')}）——请确认孔到铜间距 ≥ 0.20mm`,
    })
  }
  for (const h of holes) {
    if (!Number.isFinite(h.x) || !Number.isFinite(h.y)) {
      findings.push({ level: 'warn', message: `孔 ${h.num} 缺少坐标，无法核对间距` })
    }
  }

  const errors = findings.filter((f) => f.level === 'error').length
  return {
    id: ID,
    title: TITLE,
    status: errors === 0 ? 'pass' : 'fail',
    summary: errors === 0
      ? `过孔 ${viaCount} 个（最小孔 ${minHole === null ? '—' : round3(minHole)}mm / 最小环宽 ${minRing === null ? '—' : round3(minRing)}mm）· 安装孔 ${holes.length} 个`
      : `${errors} 项过孔工艺问题`,
    findings,
    evidence: {
      viaCount,
      minHoleMm: minHole === null ? null : round3(minHole),
      minAnnularRingMm: minRing === null ? null : round3(minRing),
      limits,
      holes,
      viasSample: vias.slice(0, 10),
    },
  }
}
