/**
 * 校验器：网表 ↔ PCB 网络集合一致性（NET-PCB）
 *
 * 与 `netlist`（原理图↔PCB）互补：这里比对**导出网表文件（.net）**与
 * **PCB 实际网络集合**，用于发现「网表是旧的 / PCB 被改过但没重新导出」。
 *
 * 真实事故：某项目源 .epcb2 里仍残留 23 处旧器件名，而导出的网表已更新；
 * 又如 PnP 修了但源工程没修 —— 这类「产物与源不一致」必须能查出来。
 *
 * 判定：
 *   - 网表网络集合 与 PCB 网络集合 互为子集 → pass
 *   - 缺失（网表有、PCB 无）→ FAIL（PCB 漏连/未导入变更）
 *   - 多余（PCB 有、网表无）→ WARN（残留旧网络，需确认是否故意）
 */
import { readFileSync } from 'node:fs'
import { extname } from 'node:path'
import { parseProtelNetlist } from '../format/netlist.js'
import { scanFiles } from './deliverable.js'

export const ID = 'net-pcb'
export const TITLE = '网表文件 ↔ PCB 网络一致性'
/** 需要连接编辑器（api 类）。显式声明，不依赖 `index.js` 的 `kind ?? 'api'` 兜底。 */
export const kind = 'api'

export const CODE = `return await (async () => {
  const out = { pcbNets: null, error: '' };
  try {
    const r = await eda.pcb_Net.getAllNetsName();
    out.pcbNets = Array.isArray(r) ? r.map((x) => String(x)) : null;
  } catch (e) { out.error = String(e && e.message || e); }
  return out;
})();`

/** 归一化网络名（大小写与空白差异不算问题）。 */
const norm = (s) => String(s ?? '').trim().toUpperCase()

/**
 * @param {object} ctx { connector, cwd }
 */
export async function run(ctx = {}) {
  const cwd = ctx.cwd ?? process.cwd()
  const connector = ctx.connector
  const netFiles = scanFiles(cwd).filter((f) => extname(f.name).toLowerCase() === '.net')
  if (netFiles.length === 0) {
    return { id: ID, title: TITLE, status: 'skip', summary: '没有 .net 网表文件', findings: [], evidence: {} }
  }
  // 鲁棒性：connector 可能为 null / undefined / 缺 invoke（外部直接调用时）→ 安全 skip。
  // **必须先于任何 connector.invoke 调用**（旧实现漏了 null，目录里有 .net 时会抛 TypeError）
  if (connector === null || connector === undefined || typeof connector.invoke !== 'function') {
    return { id: ID, title: TITLE, status: 'skip', summary: '需要连接编辑器才能读取 PCB 网络（无连接器，跳过）', findings: [], evidence: {} }
  }

  const fileNets = []
  for (const f of netFiles) {
    try {
      for (const n of parseProtelNetlist(readFileSync(f.path, 'utf8'))) {
        if (n.net !== '') fileNets.push(n.net)
      }
    } catch (error) {
      return { id: ID, title: TITLE, status: 'error', summary: `${f.name} 解析失败：${error?.message ?? error}`, findings: [], evidence: {} }
    }
  }

  const r = await connector.invoke(CODE, 60000)
  if (!r.ok) {
    return { id: ID, title: TITLE, status: 'error', summary: `读取 PCB 网络失败：${r.error}`, findings: [], evidence: { fileNets: fileNets.length } }
  }
  let data = null
  try { data = JSON.parse(r.result) } catch { data = null }
  if (data === null || !Array.isArray(data.pcbNets)) {
    return {
      id: ID, title: TITLE, status: 'skip',
      summary: '当前没有 PCB 网络可读（可能未打开 PCB 文档）',
      findings: [], evidence: { fileNets: fileNets.length, error: data?.error ?? '' },
    }
  }

  const fileSet = new Set(fileNets.map(norm))
  const pcbSet = new Set(data.pcbNets.map(norm).filter((n) => n !== ''))
  const missingInPcb = [...fileSet].filter((n) => !pcbSet.has(n))
  const extraInPcb = [...pcbSet].filter((n) => !fileSet.has(n))

  const findings = []
  for (const n of missingInPcb) findings.push({ level: 'error', message: `网表有、PCB 没有：${n}（PCB 漏连或未导入变更）` })
  for (const n of extraInPcb) findings.push({ level: 'warn', message: `PCB 有、网表没有：${n}（可能是残留旧网络或网表过期）` })

  const errors = findings.filter((f) => f.level === 'error').length
  return {
    id: ID,
    title: TITLE,
    status: errors === 0 ? 'pass' : 'fail',
    summary: errors === 0
      ? `网表 ${fileSet.size} 网络 ⊆ PCB ${pcbSet.size} 网络${extraInPcb.length > 0 ? `（PCB 多 ${extraInPcb.length} 个）` : ''}`
      : `${errors} 个网络在 PCB 侧缺失`,
    findings,
    evidence: {
      netFiles: netFiles.map((f) => f.name),
      fileNets: fileSet.size,
      pcbNets: pcbSet.size,
      missingInPcb: missingInPcb.slice(0, 20),
      extraInPcb: extraInPcb.slice(0, 20),
    },
  }
}
