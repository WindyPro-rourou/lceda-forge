/**
 * 定位「主」`.epcb2` 文件。
 *
 * ## 为什么需要（评审 deepseek 3.3）
 *
 * 真实交付目录里常有**多份** `.epcb2`（如 `PCB_WORDO_4L_LOWCOST_FINAL.epcb2`
 * 与 `PCB_WORDO_4L_REDESIGN.epcb2`）。若检查器遍历所有 `.epcb2`，
 * 统计量会**翻倍**（实测 WORDO 报 144 个网络 / 718 焊盘 / 2386 线段 / 222 过孔，
 * 真值是 72 / 359 / 1193 / 111），报告数值不可信。
 *
 * 正确做法：只分析**一份**主文件，把其它文件在 evidence 里列出来。
 *
 * ## 策略
 *
 * 1. 显式指定（`config.pcbFile`）→ 直接用
 * 2. `<dir>/pcb/*.epcb2`（标准工程布局）→ 用它
 * 3. 目录树里找 → 多个时取**最大的**（通常是最终版）
 *
 * @param {string} cwd 工程目录
 * @param {string} [explicit] 显式指定的路径
 * @param {Array<{name:string,path:string,size:number}>} [files] scanFiles 的结果（可选，传入可省一次扫描）
 * @returns {{path:string, name:string, size:number}|null}
 */
import { extname } from 'node:path'
import { scanFiles } from './deliverable.js'

export function locatePcb(cwd, explicit, files) {
  if (typeof explicit === 'string' && explicit !== '') {
    return { path: explicit, name: explicit.split(/[\\/]/).pop() ?? explicit, size: 0, explicit: true }
  }
  const all = files ?? scanFiles(cwd)
  const found = all.filter((f) => extname(f.name).toLowerCase() === '.epcb2')
  if (found.length === 0) return null
  // 优先标准工程布局：<dir>/pcb/*.epcb2
  const standard = found.filter((f) => /[\\/]pcb[\\/]/.test(f.path))
  const pool = standard.length > 0 ? standard : found
  // 多个时取最大的（通常是最终版）
  const sorted = [...pool].sort((a, b) => b.size - a.size)
  return {
    ...sorted[0],
    others: found.filter((f) => f.path !== sorted[0].path).map((f) => f.name),
  }
}
