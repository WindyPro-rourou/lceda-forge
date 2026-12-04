/**
 * 校验器：原理图 ↔ PCB 网表一致性。
 *
 * 为什么要查：AI 生成的原理图可能连线错误，而 PCB 侧的焊盘网络是「导入变更」的结果，
 * 两边一旦漂移，打样出来就是错板。DRC 只查几何，**网表一致性必须单独查**。
 *
 * 真机要点：
 *  - 原理图网表用 `sch_ManufactureData.getNetlistFile()`（返回 File，必须 `await f.text()`）；
 *    `sch_Netlist.getNetlist()` 会挂起，别用。
 *  - PCB 侧网络名用 `pcb_Net.getAllNetsName()`。
 */

export const ID = 'netlist'
export const TITLE = '网表一致性（原理图 ↔ PCB）'
/** 需要连接编辑器（api 类）。显式声明，不依赖 `index.js` 的 `kind ?? 'api'` 兜底。 */
export const kind = 'api'

export const CODE = `return await (async () => {
  const f = await eda.sch_ManufactureData.getNetlistFile();
  const text = f ? await f.text() : '';
  let pcbNets = null;
  try {
    const r = await eda.pcb_Net.getAllNetsName();
    pcbNets = Array.isArray(r) ? r : null;
  } catch (e) { pcbNets = null; }
  return { netlistText: String(text || ''), pcbNets };
})();`

/**
 * 从 JLCEDA / Protel2 网表文本里抽取网络名。
 * 兼容两种写法：
 *   (           ← 单独一行开头
 *   GND         ← 下一行是网络名
 *   R1-1 ...    ← 引脚
 *   )
 * 以及 `(GND` 同行的写法。
 * @param {string} text
 * @returns {string[]}
 */
export function parseNetNames(text) {
  const lines = String(text ?? '').split(/\r?\n/)
  const nets = new Set()
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim()
    if (!line.startsWith('(')) continue
    const rest = line.slice(1).trim()
    if (rest !== '') {
      const name = rest.split(/\s+/)[0]
      if (name !== '' && name !== ')') nets.add(name)
      continue
    }
    // 下一非空行是网络名
    let j = i + 1
    while (j < lines.length && lines[j].trim() === '') j++
    if (j >= lines.length) continue
    const candidate = lines[j].trim()
    if (candidate === '' || candidate === ')' || candidate.startsWith('(')) continue
    const name = candidate.split(/\s+/)[0]
    if (name !== '') nets.add(name)
  }
  return [...nets]
}

const norm = (s) => String(s ?? '').trim()

/** @param {{invoke:Function}} connector */
export async function run(connector) {
  // 鲁棒性：直接调用时 connector 可能为 null / 缺 invoke → 安全降级为 skip
  if (connector === null || connector === undefined || typeof connector.invoke !== 'function') {
    return { id: ID, title: TITLE, status: 'skip', summary: '需要连接编辑器（无连接器，跳过）', findings: [], evidence: {} }
  }
  const r = await connector.invoke(CODE, 120000)
  if (!r.ok) {
    return { id: ID, title: TITLE, status: 'error', summary: `网表读取失败：${r.error}`, findings: [], evidence: { error: r.error } }
  }
  let data = null
  try { data = JSON.parse(r.result) } catch { data = null }
  if (data === null) {
    return { id: ID, title: TITLE, status: 'error', summary: '网表返回格式异常', findings: [], evidence: { raw: String(r.result).slice(0, 300) } }
  }
  const schNets = parseNetNames(data.netlistText).map(norm).filter((n) => n !== '')
  if (!Array.isArray(data.pcbNets)) {
    return {
      id: ID, title: TITLE, status: 'skip',
      summary: '当前工程没有 PCB（无法比对网表）',
      findings: [], evidence: { schematicNets: schNets.length },
    }
  }
  const pcbNets = data.pcbNets.map(norm).filter((n) => n !== '')
  const pcbSet = new Set(pcbNets)
  const schSet = new Set(schNets)
  const missingInPcb = schNets.filter((n) => !pcbSet.has(n))
  const extraInPcb = pcbNets.filter((n) => !schSet.has(n))

  const findings = []
  for (const n of missingInPcb) findings.push({ level: 'error', message: `原理图有、PCB 没有：${n}` })
  for (const n of extraInPcb) findings.push({ level: 'warn', message: `PCB 有、原理图没有：${n}` })

  const fail = missingInPcb.length > 0 || extraInPcb.length > 0
  return {
    id: ID,
    title: TITLE,
    status: fail ? 'fail' : 'pass',
    summary: fail
      ? `网表不一致：缺 ${missingInPcb.length} 个 / 多 ${extraInPcb.length} 个`
      : `网表一致（${schNets.length} 个网络）`,
    findings,
    evidence: { schematicNets: schNets.length, pcbNets: pcbNets.length, missingInPcb: missingInPcb.slice(0, 20), extraInPcb: extraInPcb.slice(0, 20) },
  }
}
