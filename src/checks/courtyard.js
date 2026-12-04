/**
 * 校验器：元件本体重叠（COURTYARD）
 *
 * 真实投诉：用户连续三次说「这些元件已经超级重合了」。根因是布局由外部模型出坐标、
 * 执行端只按坐标摆，**没有做封装本体碰撞校验**；而 DRC 只查间距规则，不查本体是否压在一起。
 *
 * 做法（纯文件，不需要打开编辑器）：
 *   1. FOOTPRINT 段的 layerId=48（Component Shape Layer）POLY → 封装本体轮廓
 *      拿不到时退化为「全部焊盘包围盒」（偏保守）
 *   2. COMPONENT → DeviceName.uuid → DEVICE.attributes.Footprint → FOOTPRINT
 *   3. 按 x/y/angle/layer 变换到板坐标（底层先 y=-y 再旋转）
 *   4. 同层两两求交，重叠面积超过阈值 → FAIL
 *
 * 已知边界：
 *   - 本体轮廓缺失的封装会退化为焊盘包围盒（可能偏大 → 误报），因此报 warn 而非 error
 *   - 只做轴对齐包围盒相交，不做精确多边形相交（保守，会漏报斜向贴近）
 */
import { extname } from 'node:path'
import { parseFile } from '../format/epcb2.js'
import {
  footprintBodies, deviceFootprints, componentPlacements, placedBBox, overlapOf,
} from '../format/footprint.js'
import { scanFiles } from './deliverable.js'
import { locatePcb } from './locate-pcb.js'

export const ID = 'courtyard'
export const TITLE = '元件本体重叠'
export const kind = 'file'

const MIL_TO_MM = 0.0254
const round2 = (n) => Math.round(n * 100) / 100

export async function run(ctx = {}) {
  const cwd = ctx.cwd ?? process.cwd()
  const config = ctx.config ?? {}
  // **评审 deepseek 3.3**：目录里有多份 .epcb2 时若全部遍历，统计量会翻倍
  // （实测 WORDO 报 144 网络/718 焊盘/2386 线段，真值 72/359/1193）。
  // 统一用 locatePcb 只分析主文件（标准工程布局优先，其次取最大文件）。
  const files = (() => {
    const all = scanFiles(cwd)
    const main = locatePcb(cwd, config?.pcbFile, all)
    if (main === null) return []
    return [main]
  })()
  // **评审 HIGH-4**：locatePcb 的 others（未被分析的其它 .epcb2）此前是死代码，
  // 用户看不到「还有另一份没分析」。这里真正写进 evidence。
  const otherPcbFiles = (() => {
    const all = scanFiles(cwd)
    const main = locatePcb(cwd, config?.pcbFile, all)
    return main?.others ?? []
  })()
  if (files.length === 0) {
    return { id: ID, title: TITLE, status: 'skip', summary: '没有 .epcb2（无法离线量元件本体）', findings: [], evidence: { otherPcbFiles,} }
  }

  const findings = []
  const stats = { components: 0, withBody: 0, fallbackPads: 0, pairs: 0, overlaps: 0 }
  const threshold = Number(config.expect?.minOverlapMm2 ?? 0.01) // mm²

  for (const f of files) {
    let records
    try { records = parseFile(f.path) } catch (error) {
      findings.push({ level: 'error', message: `${f.name}: 解析失败（${error?.message ?? error}）` })
      continue
    }
    const bodies = footprintBodies(records)
    const devToFp = deviceFootprints(records)
    const comps = componentPlacements(records)
    stats.components += comps.length

    const placed = []
    for (const c of comps) {
      const fpUuid = devToFp.get(c.deviceUuid)
      const body = fpUuid === undefined ? undefined : bodies.get(fpUuid)
      if (body === undefined) continue
      stats.withBody += 1
      if (body.source === 'pads') stats.fallbackPads += 1
      placed.push({
        ...c,
        title: body.title,
        source: body.source,
        box: placedBBox(body.bbox, c),
      })
    }

    // 同层两两求交
    for (let i = 0; i < placed.length; i++) {
      for (let j = i + 1; j < placed.length; j++) {
        const a = placed[i]
        const b = placed[j]
        if (a.layer !== b.layer) continue
        stats.pairs += 1
        const ov = overlapOf(a.box, b.box)
        if (ov === null) continue
        const areaMm2 = ov.ox * ov.oy * MIL_TO_MM * MIL_TO_MM
        if (areaMm2 < threshold) continue
        stats.overlaps += 1
        const bothFallback = a.source === 'pads' || b.source === 'pads'
        findings.push({
          level: bothFallback ? 'warn' : 'error',
          message: `${a.designator}（${a.title || '?'}）与 ${b.designator}（${b.title || '?'}）本体重叠 ${round2(areaMm2)}mm²（${round2(ov.ox * MIL_TO_MM)}×${round2(ov.oy * MIL_TO_MM)}mm）`
            + (bothFallback ? ' —— 其中一个用焊盘包围盒近似，需人工确认' : ''),
          detail: f.name,
        })
      }
    }
  }

  const errors = findings.filter((x) => x.level === 'error').length
  return {
    id: ID,
    title: TITLE,
    status: errors === 0 ? 'pass' : 'fail',
    summary: errors === 0
      ? `元件 ${stats.components} 个（${stats.withBody} 个有本体轮廓）· ${stats.pairs} 对同层 · 重叠 ${stats.overlaps}`
      : `${errors} 对元件本体重叠`,
    findings,
    evidence: { ...stats, thresholdMm2: threshold, files: files.map((f) => f.name), otherPcbFiles, otherPcbFiles },
  }
}
