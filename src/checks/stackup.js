/**
 * 校验器：叠层与板框尺寸（纯文件分析，不需要打开编辑器）。
 *
 * 这是本工具和「AI 画板」类工具最大的区别之一：
 * `.eprj3` 是纯文本工程，`.epcb2` 里的 LAYER / POLY 记录可以直接静态解析，
 * 所以叠层、板框尺寸这类硬指标可以进 **代码评审和 CI**，而不是靠人眼看编辑器。
 */
import { findPcbFile, parseFile, summarizePcb } from '../format/epcb2.js'

export const ID = 'stackup'
export const TITLE = '叠层与板框尺寸'
export const kind = 'file'

/** 期望值（毫米）与容差（毫米）。 */
const TOL_MM = 0.25

export async function run(ctx = {}) {
  const cwd = ctx.cwd ?? process.cwd()
  const config = ctx.config ?? {}
  const file = config.pcbFile ?? findPcbFile(cwd)
  if (file === null) {
    return {
      id: ID, title: TITLE, status: 'skip',
      summary: '没有找到 .epcb2（可能在原理图阶段，或工程目录不含 pcb/）',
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
  if (Array.isArray(expect.layerCount) && info.layerCount !== expect.layerCount[0]) {
    findings.push({ level: 'error', message: `层数 ${info.layerCount} ≠ 期望 ${expect.layerCount[0]}` })
  }

  const errors = findings.filter((f) => f.level === 'error').length
  const size = info.outline === null ? '无板框' : `${info.widthMm}×${info.heightMm}mm（${info.widthMil}×${info.heightMil}mil）`
  return {
    id: ID,
    title: TITLE,
    status: errors === 0 ? 'pass' : 'fail',
    summary: errors === 0 ? `叠层 ${info.layerCount} 层 · 板框 ${size}` : `${errors} 项叠层/尺寸问题`,
    findings,
    evidence: {
      file,
      layerCount: info.layerCount,
      layers: info.layers,
      widthMil: info.widthMil,
      heightMil: info.heightMil,
      widthMm: info.widthMm,
      heightMm: info.heightMm,
      counts: info.counts,
    },
  }
}
