/**
 * 校验器：钻孔数量与 PCBInfo 对账（MFG-DRILL-COUNT）
 *
 * 真实数据校准（三套交付包）：
 *   WORDO 4L：PTH 文件 160 孔 = PCBInfo 金属化孔 49 + 过孔 111 ✓
 *              NPTH 文件 12 孔 vs PCBInfo 非金属化孔 5 ✗（差异，需核查）
 *   USB 灯：  PTH 文件 24 孔 = PCBInfo 金属化孔 20 + 过孔 4 ✓
 *
 * 判定：
 *   PTH 文件孔数 == 金属化孔 + 过孔 → 通过；不等 → FAIL（可能漏孔/多孔/文件选错）
 *   NPTH 文件孔数 == 非金属化孔 → 不等 → WARN（PTH 复合/槽孔可能另计）
 *   槽孔（G85）单独统计，只报告不判失败
 */
import { readFileSync } from 'node:fs'
import { basename, extname, join } from 'node:path'
import { parseExcellon, countSlots } from '../format/excellon.js'
import { parsePcbInfo } from '../format/pcbinfo.js'
import { scanFiles } from './deliverable.js'

export const ID = 'drill-count'
export const TITLE = '钻孔数量 vs PCBInfo'
export const kind = 'file'

export async function run(ctx = {}) {
  const cwd = ctx.cwd ?? process.cwd()
  const files = scanFiles(cwd)
  const drillFiles = files.filter((f) => extname(f.name).toLowerCase() === '.drl')
  const infoFile = files.find((f) => /pcb_?info/i.test(f.name))
  if (drillFiles.length === 0) {
    return { id: ID, title: TITLE, status: 'skip', summary: '没有 .DRL 钻孔文件', findings: [], evidence: {} }
  }
  if (infoFile === undefined) {
    return { id: ID, title: TITLE, status: 'skip', summary: '没有 PCBInfo（无法对账孔数）', findings: [], evidence: {} }
  }

  const info = parsePcbInfo(readFileSync(infoFile.path, 'utf8'))
  if (info.drillPth === null && info.vias === null) {
    return { id: ID, title: TITLE, status: 'skip', summary: 'PCBInfo 没有孔数/过孔字段', findings: [], evidence: { parsed: info } }
  }

  const pthFiles = drillFiles.filter((f) => /pth/i.test(f.name) && !/npth/i.test(f.name) && !/via/i.test(f.name))
  const viaFiles = drillFiles.filter((f) => /via/i.test(f.name))
  const npthFiles = drillFiles.filter((f) => /npth/i.test(f.name))

  const count = (list) => list.reduce((n, f) => {
    const p = parseExcellon(readFileSync(f.path, 'utf8'))
    return n + p.holes.length
  }, 0)
  const slots = (list) => list.reduce((n, f) => n + countSlots(readFileSync(f.path, 'utf8')), 0)

  const pthHoles = count(pthFiles)
  const viaHoles = count(viaFiles)
  const npthHoles = count(npthFiles)
  const pthSlots = slots([...pthFiles, ...viaFiles])

  const findings = []
  const expectPth = (info.drillPth ?? 0) + (info.vias ?? 0)
  if (pthFiles.length > 0 && expectPth > 0 && pthHoles !== expectPth) {
    findings.push({
      level: 'error',
      message: `PTH 文件 ${pthHoles} 孔 ≠ PCBInfo 金属化孔 ${info.drillPth ?? '?'} + 过孔 ${info.vias ?? '?'} = ${expectPth}`,
      detail: pthFiles.map((f) => basename(f.name)).join(', '),
    })
  }
  if (npthFiles.length > 0 && info.drillNpth !== null && npthHoles !== info.drillNpth) {
    findings.push({
      level: 'warn',
      message: `NPTH 文件 ${npthHoles} 孔 ≠ PCBInfo 非金属化孔 ${info.drillNpth}（可能含槽孔/PTH 复合孔，需人工确认）`,
      detail: npthFiles.map((f) => basename(f.name)).join(', '),
    })
  }

  const errors = findings.filter((f) => f.level === 'error').length
  return {
    id: ID,
    title: TITLE,
    status: errors === 0 ? 'pass' : 'fail',
    summary: errors === 0
      ? `PTH ${pthHoles}（含过孔 ${viaHoles}）/ NPTH ${npthHoles} / 槽 ${pthSlots} —— 与 PCBInfo ${expectPth > 0 ? '对得上' : '无对照'}`
      : `${errors} 项孔数不一致`,
    findings,
    evidence: {
      pthFiles: pthFiles.map((f) => basename(f.name)),
      viaFiles: viaFiles.map((f) => basename(f.name)),
      npthFiles: npthFiles.map((f) => basename(f.name)),
      pthHoles, viaHoles, npthHoles, pthSlots,
      pcbinfo: { drillPth: info.drillPth, drillNpth: info.drillNpth, vias: info.vias, slots: info.slots, copperLayers: info.copperLayers },
    },
  }
}
