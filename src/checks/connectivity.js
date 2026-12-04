/**
 * 校验器：物理连通性（CONNECTIVITY）
 *
 * 补 DRC 的盲区：DRC 的 Connection 判据是**原理图↔PCB 网表比对**，
 * 不检查焊盘是否真的连上铜。真实项目出现过「DRC 全零但有 15 个悬空焊盘」。
 *
 * 判定：
 *   - 同网络的焊盘分属多个互不连通的组 → FAIL（物理未连通）
 *   - 空网络焊盘（net === ""）→ WARN（真实案例 U2-7）
 *   - 无网络的孤立走线（某网络只有线没有焊盘）→ WARN
 */
import { extname } from 'node:path'
import { parseFile } from '../format/epcb2.js'
import { collectGeometry, analyzeConnectivity } from '../format/connectivity.js'
import { scanFiles } from './deliverable.js'
import { locatePcb } from './locate-pcb.js'

export const ID = 'connectivity'
export const TITLE = '物理连通性（焊盘级）'
export const kind = 'file'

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
    return { id: ID, title: TITLE, status: 'skip', summary: '没有 .epcb2（无法离线做连通性分析）', findings: [], evidence: { otherPcbFiles,} }
  }

  const findings = []
  const stats = { nets: 0, pads: 0, lines: 0, vias: 0, disconnected: 0, emptyNetPads: 0 }
  const tolMil = Number(config.expect?.connectTolMil ?? 1)

  for (const f of files) {
    let geo
    try { geo = collectGeometry(parseFile(f.path)) } catch (error) {
      findings.push({ level: 'error', message: `${f.name}: 解析失败（${error?.message ?? error}）` })
      continue
    }
    if (geo.pads.length === 0) {
      findings.push({ level: 'warn', message: `${f.name}: 没有解析到任何焊盘（可能缺少 FOOTPRINT 段）`, detail: f.name })
      continue
    }
    stats.pads += geo.pads.length
    stats.lines += geo.lines.length
    stats.vias += geo.vias.length

    const r = analyzeConnectivity(geo, { tolMil })
    stats.nets += r.nets.length
    for (const n of r.nets) {
      if (n.groups > 1) {
        stats.disconnected += 1
        findings.push({
          level: 'error',
          message: `网络「${n.net}」物理未连通：${n.pads} 个焊盘分成 ${n.groups} 组，悬空 ${n.floating.slice(0, 8).join(', ')}${n.floating.length > 8 ? ` 等 ${n.floating.length} 个` : ''}`,
          detail: f.name,
        })
      }
    }
    if (r.floatingPads.length > 0) {
      stats.emptyNetPads += r.floatingPads.length
      findings.push({
        level: 'warn',
        message: `${r.floatingPads.length} 个空网络焊盘：${r.floatingPads.slice(0, 10).join(', ')}${r.floatingPads.length > 10 ? ' …' : ''}`,
        detail: f.name,
      })
    }
    // 只有走线没有焊盘的网络（可能是测试点/悬空线）
    const padNets = new Set(geo.pads.map((p) => p.net).filter(Boolean))
    for (const net of geo.nets) {
      if (!padNets.has(net)) {
        const segs = geo.lines.filter((l) => l.net === net).length
        if (segs > 0) {
          findings.push({ level: 'warn', message: `网络「${net}」只有走线（${segs} 段）没有焊盘 —— 可能是测试点或悬空线`, detail: f.name })
        }
      }
    }
  }

  const errors = findings.filter((x) => x.level === 'error').length
  return {
    id: ID,
    title: TITLE,
    status: errors === 0 ? 'pass' : 'fail',
    summary: errors === 0
      ? `${stats.nets} 个网络 / ${stats.pads} 焊盘 / ${stats.lines} 线段 / ${stats.vias} 过孔 —— 全部物理连通`
      : `${stats.disconnected} 个网络物理未连通`,
    findings,
    evidence: { ...stats, tolMil, files: files.map((f) => f.name), otherPcbFiles, otherPcbFiles, otherPcbFiles },
  }
}
