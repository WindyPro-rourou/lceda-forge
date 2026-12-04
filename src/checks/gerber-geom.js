/**
 * 校验器：Gerber 板框尺寸 vs PCBInfo（MFG-GERBER-GEOM）
 *
 * 以 **GKO（BoardOutline）** 为唯一真值：
 *   - 解析 GKO 得到实际板宽/板高（mm）
 *   - 解析同目录 PCBInfo 里的 `Size` 行（支持 mil / mm 两种写法）
 *   - 差异 > 0.1mm → FAIL（外壳装不进 / 拼版报价错）
 *   - 可选：`expect.copperLayers` 与实际铜层文件数比对
 */
import { readdirSync, readFileSync } from 'node:fs'
import { join, extname } from 'node:path'
import { parseGerber, bboxSizeMm } from '../format/gerber.js'
import { scanFiles } from './deliverable.js'

export const ID = 'gerber-geom'
export const TITLE = 'Gerber 板框尺寸 vs PCBInfo'
export const kind = 'file'

const TOL_MM = 0.1
const COPPER_RE = /\.(gtl|gbl|gl\d+|gp\d+)$/i

export async function run(ctx = {}) {
  const cwd = ctx.cwd ?? process.cwd()
  const config = ctx.config ?? {}
  const files = scanFiles(cwd)
  if (files.length === 0) {
    return { id: ID, title: TITLE, status: 'skip', summary: '目录为空', findings: [], evidence: {} }
  }

  // 1) 板框：优先 *.GKO
  const gko = files.find((f) => /board.?outline/i.test(f.name) && extname(f.name).toLowerCase() === '.gko')
    ?? files.find((f) => extname(f.name).toLowerCase() === '.gko')
  if (gko === undefined) {
    return { id: ID, title: TITLE, status: 'skip', summary: '没有找到 .GKO 板框文件（可能是源工程目录）', findings: [], evidence: {} }
  }
  const geo = parseGerber(readFileSync(gko.path, 'utf8'))
  const size = bboxSizeMm(geo.bbox)
  if (size === null) {
    return { id: ID, title: TITLE, status: 'error', summary: `无法从 ${gko.name} 解析出坐标`, findings: [], evidence: { file: gko.name } }
  }

  const findings = []

  // 2) PCBInfo 尺寸
  const infoFile = files.find((f) => /pcb_?info/i.test(f.name))
  let declared = null
  if (infoFile !== undefined) {
    declared = parsePcbInfoSize(readFileSync(infoFile.path, 'utf8'))
  }
  if (declared !== null) {
    const dw = Math.abs(declared.widthMm - size.width)
    const dh = Math.abs(declared.heightMm - size.height)
    if (dw > TOL_MM || dh > TOL_MM) {
      findings.push({
        level: 'error',
        message: `板框 ${size.width}×${size.height}mm 与 PCBInfo 声明 ${declared.widthMm}×${declared.heightMm}mm 不一致（差 ${round2(dw)}/${round2(dh)}mm）`,
        detail: infoFile.name,
      })
    }
  }

  // 3) 期望尺寸（配置文件）
  const expect = config.expect ?? {}
  if (expect.sizeMm !== undefined) {
    const [ew, eh] = Array.isArray(expect.sizeMm) ? expect.sizeMm : [expect.sizeMm, expect.sizeMm]
    if (Math.abs(size.width - ew) > TOL_MM) findings.push({ level: 'error', message: `板宽 ${size.width}mm ≠ 期望 ${ew}mm` })
    if (Math.abs(size.height - eh) > TOL_MM) findings.push({ level: 'error', message: `板高 ${size.height}mm ≠ 期望 ${eh}mm` })
  }

  // 4) 铜层数（可选）
  const copper = files.filter((f) => COPPER_RE.test(f.name))
  if (Array.isArray(expect.copperLayers) && copper.length !== expect.copperLayers[0]) {
    findings.push({
      level: 'error',
      message: `铜层文件 ${copper.length} 个 ≠ 期望 ${expect.copperLayers[0]} 层`,
      detail: copper.map((f) => f.name).join(', '),
    })
  }

  return {
    id: ID,
    title: TITLE,
    status: findings.length === 0 ? 'pass' : 'fail',
    summary: findings.length === 0
      ? `板框 ${size.width}×${size.height}mm${declared ? ' 与 PCBInfo 一致' : '（无 PCBInfo 可比）'}`
      : `${findings.length} 项尺寸/层数问题`,
    findings,
    evidence: {
      gko: gko.name,
      bboxMm: geo.bbox,
      sizeMm: size,
      declaredMm: declared,
      copperLayers: copper.length,
      pcbInfo: infoFile?.name ?? null,
    },
  }
}

/**
 * 解析 PCBInfo 文本里的 Size。
 * 兼容：
 *   Size : 3937 x 3937 mil
 *   Size : 99.9998 x 99.9998 mm
 */
export function parsePcbInfoSize(text) {
  const src = String(text ?? '')
  const m = /size\s*[:：]\s*([\d.]+)\s*[x×]\s*([\d.]+)\s*(mil|mm)?/i.exec(src)
  if (m === null) return null
  const unit = (m[3] ?? 'mil').toLowerCase()
  const k = unit === 'mm' ? 1 : 0.0254
  const widthMm = round2(Number(m[1]) * k)
  const heightMm = round2(Number(m[2]) * k)
  if (!Number.isFinite(widthMm) || !Number.isFinite(heightMm)) return null
  return { widthMm, heightMm, unit, raw: m[0] }
}

const round2 = (n) => Math.round(n * 100) / 100
