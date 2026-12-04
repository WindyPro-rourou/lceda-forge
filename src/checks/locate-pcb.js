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
 * ## 策略（评审 HIGH-4 修正）
 *
 * 旧策略「优先 `<dir>/pcb/` 目录」在真实包 A 上**选错了**：
 *   - `PCB_WORDO_4L_LOWCOST_FINAL.epcb2`（4083561B，交付物文件名全部对应它）在 `source/` 根下
 *   - `PCB_WORDO_4L_REDESIGN.epcb2`（4083592B）在 `source/WORDO_4L_REDESIGN_2/pcb/` 下
 * 旧策略选了后者 → 分析的不是最终版。
 *
 * 新策略（按优先级）：
 *   1. 显式指定（`config.pcbFile`）→ 直接用
 *   2. **与交付物文件名同前缀**（Gerber / Netlist / BOM 的文件名前缀）→ 最可靠
 *   3. 目录**浅**的优先（交付物通常在浅层，`pcb/` 子目录是历史版本）
 *   4. 字节数大的优先（通常是最终版）
 *
 * @param {string} cwd 工程目录
 * @param {string} [explicit] 显式指定的路径
 * @param {Array<{name:string,path:string,size:number}>} [files] scanFiles 的结果
 * @returns {{path:string, name:string, size:number, others:string[]}|null}
 */
import { extname } from 'node:path'
import { scanFiles } from './deliverable.js'

/** 提取文件名的「主干前缀」（去掉扩展名与常见后缀），用于匹配交付物。 */
function stemOf(name) {
  return String(name ?? '')
    .replace(/\.[^.]+$/, '')
    .replace(/[-_](FINAL|REDESIGN|REVISION|REV\d*|V\d+|BACKUP|OLD|BAK|backup|old|bak)$/i, '')
    .toUpperCase()
}

export function locatePcb(cwd, explicit, files) {
  if (typeof explicit === 'string' && explicit !== '') {
    return { path: explicit, name: explicit.split(/[\\/]/).pop() ?? explicit, size: 0, explicit: true, others: [] }
  }
  const all = files ?? scanFiles(cwd)
  const found = all.filter((f) => extname(f.name).toLowerCase() === '.epcb2')
  if (found.length === 0) return null

  // 交付物前缀集合：Gerber zip / Netlist / BOM 的主干
  const deliverableStems = new Set()
  for (const f of all) {
    const ext = extname(f.name).toLowerCase()
    if (['.gbr', '.gtl', '.gbl', '.gko', '.drl', '.net', '.csv', '.xlsx', '.zip'].includes(ext)) {
      const s = stemOf(f.name)
      if (s !== '') deliverableStems.add(s)
    }
  }

  const score = (f) => {
    let s = 0
    const stem = stemOf(f.name)
    // 1) 与交付物同前缀 → 最强信号
    if (deliverableStems.has(stem)) s += 10000
    else {
      for (const d of deliverableStems) {
        if (stem.includes(d) || d.includes(stem)) { s += 5000; break }
      }
    }
    // 2) 目录浅的优先（交付物通常在浅层；`pcb/` 子目录常是历史版本）
    const depth = f.path.split(/[\\/]/).length
    s -= depth * 100
    // 3) 字节数大的优先
    s += Math.min(f.size / 1e6, 50)
    return s
  }

  const sorted = [...found].sort((a, b) => score(b) - score(a))
  return {
    ...sorted[0],
    others: found.filter((f) => f.path !== sorted[0].path).map((f) => f.name),
  }
}
