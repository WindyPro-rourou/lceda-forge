/**
 * 校验器：叠层与板框尺寸（纯文件分析，不需要打开编辑器）。
 *
 * 这是本工具和「AI 画板」类工具最大的区别之一：
 * `.eprj3` 是纯文本工程，`.epcb2` 里的 LAYER / POLY 记录可以直接静态解析，
 * 所以叠层、板框尺寸这类硬指标可以进 **代码评审和 CI**，而不是靠人眼看编辑器。
 */
import { findPcbFile, parseFile, summarizePcb } from '../format/epcb2.js'
import { scanFiles } from './deliverable.js'
import { extname } from 'node:path'

export const ID = 'stackup'
export const TITLE = '叠层与板框尺寸'
export const kind = 'file'

/** 期望值（毫米）与容差（毫米）。 */
const TOL_MM = 0.25

/**
 * 找 .epcb2：优先 `<dir>/pcb/*.epcb2`（标准工程布局），
 * 否则在目录树里找（交付包的 source/ 下也会有）。
 */
export function locatePcbFile(cwd, explicit) {
  if (typeof explicit === 'string' && explicit !== '') return explicit
  const standard = findPcbFile(cwd)
  if (standard !== null) return standard
  const found = scanFiles(cwd).filter((f) => extname(f.name).toLowerCase() === '.epcb2')
  if (found.length === 0) return null
  // 多个时取最大的（通常是最终版）
  found.sort((a, b) => b.size - a.size)
  return found[0].path
}

export async function run(ctx = {}) {
  const cwd = ctx.cwd ?? process.cwd()
  const config = ctx.config ?? {}
  const file = locatePcbFile(cwd, config.pcbFile)
  if (file === null) {
    return {
      id: ID, title: TITLE, status: 'skip',
      summary: '没有找到 .epcb2（可能在原理图阶段，或目录里没有源工程）',
      findings: [], evidence: {},
    }
  }

  let records
  try { records = parseFile(file) } catch (error) {
    return { id: ID, title: TITLE, status: 'error', summary: `读取 ${file} 失败：${error?.message ?? error}`, findings: [], evidence: { file } }
  }
  const info = summarizePcb(records)
  const findings = []

  if (info.outline === null) {
    findings.push({ level: 'error', message: '找不到板框：没有任何 layerId=11 的 POLY 记录' })
  }

  const expect = config.expect ?? {}
  if (info.outline !== null && expect.sizeMm !== undefined) {
    const [ew, eh] = Array.isArray(expect.sizeMm) ? expect.sizeMm : [expect.sizeMm, expect.sizeMm]
    if (Math.abs(info.widthMm - ew) > TOL_MM) {
      findings.push({ level: 'error', message: `板宽 ${info.widthMm}mm ≠ 期望 ${ew}mm（容差 ±${TOL_MM}mm）` })
    }
    if (Math.abs(info.heightMm - eh) > TOL_MM) {
      findings.push({ level: 'error', message: `板高 ${info.heightMm}mm ≠ 期望 ${eh}mm（容差 ±${TOL_MM}mm）` })
    }
  }
  if (expect.minSizeMm !== undefined) {
    if (info.widthMm !== null && info.widthMm < expect.minSizeMm) {
      findings.push({ level: 'error', message: `板宽 ${info.widthMm}mm 小于最小值 ${expect.minSizeMm}mm` })
    }
  }
  if (Array.isArray(expect.copperLayers) && info.copperLayerCount !== expect.copperLayers[0]) {
    findings.push({ level: 'error', message: `铜箔层 ${info.copperLayerCount} ≠ 期望 ${expect.copperLayers[0]}` })
  }
  if (Array.isArray(expect.usedLayers) && info.usedLayerCount !== expect.usedLayers[0]) {
    findings.push({ level: 'error', message: `在用层 ${info.usedLayerCount} ≠ 期望 ${expect.usedLayers[0]}` })
  }

  const errors = findings.filter((f) => f.level === 'error').length
  const size = info.outline === null ? '无板框' : `${info.widthMm}×${info.heightMm}mm（${info.widthMil}×${info.heightMil}mil）`
  const layerText = `${info.usedLayerCount} 层在用（铜箔 ${info.copperLayerCount}）`
  return {
    id: ID,
    title: TITLE,
    status: errors === 0 ? 'pass' : 'fail',
    summary: errors === 0 ? `${layerText} · 板框 ${size}` : `${errors} 项叠层/尺寸问题`,
    findings,
    evidence: {
      file,
      layerCount: info.layerCount,
      usedLayerCount: info.usedLayerCount,
      copperLayerCount: info.copperLayerCount,
      copperLayerIds: info.copperLayerIds,
      layers: info.layers,
      widthMil: info.widthMil,
      heightMil: info.heightMil,
      widthMm: info.widthMm,
      heightMm: info.heightMm,
      counts: info.counts,
    },
  }
}
