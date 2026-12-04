/**
 * 预检：连接与上下文一次性核对（api 类）。
 *
 * 来自真实项目 136 个会话的教训：大量失败不是「功能做不到」，而是
 * **前置条件没核对**就往下跑。仅这一层就能消掉约 1/4 的错误。
 *
 * 核对项：
 *  1. 后端档位（mcp/cli/bridge）—— 工具能力随 backend 变化
 *  2. 当前文档类型（1=原理图 / 3=PCB）—— 在 PCB 上调 sch_* 必失败
 *  3. 工程树（是否有原理图页 / PCB）
 *  4. 网表/铺铜/DRC 能力探测（方法是否存在、是否可枚举）
 *  5. 能力探测用 typeof 扫描，**不能用 Object.keys**（方法不可枚举）
 */
export const ID = 'preflight'
export const TITLE = '预检（连接/文档/能力）'

/**
 * 用 typeof 扫描对象的可调用成员（方法不可枚举，Object.keys 看不到）。
 * @param {object} obj
 * @returns {string[]}
 */
export function listCallable(obj) {
  const out = new Set()
  if (obj === null || typeof obj !== 'object') return []
  let cur = obj
  while (cur !== null && cur !== Object.prototype) {
    for (const key of Object.getOwnPropertyNames(cur)) {
      if (key === 'constructor') continue
      let v
      try { v = obj[key] } catch { continue }
      if (typeof v === 'function') out.add(key)
    }
    cur = Object.getPrototypeOf(cur)
  }
  return [...out].sort()
}

/** 能力探测代码：返回当前环境的关键事实。 */
export const CODE = `return await (async () => {
  const out = { doc: null, project: null, caps: {}, error: '' };
  try {
    const info = await eda.dmt_SelectControl.getCurrentDocumentInfo();
    out.doc = info ? { documentType: info.documentType, uuid: String(info.uuid ?? ''), tabId: String(info.tabId ?? '') } : null;
  } catch (e) { out.error = 'doc: ' + String(e && e.message || e); }
  try {
    const p = await eda.dmt_Project.getCurrentProjectInfo();
    if (p) {
      const boards = (p.data || []).map((d) => ({
        name: String(d && d.name || ''),
        schematic: d && d.schematic ? { uuid: String(d.schematic.uuid || ''), pages: (d.schematic.page || []).length } : null,
        pcb: d && d.pcb ? { uuid: String(d.pcb.uuid || '') } : null,
      }));
      out.project = { name: String(p.name || ''), uuid: String(p.uuid || ''), boards };
    }
  } catch (e) { out.error = (out.error ? out.error + '; ' : '') + 'project: ' + String(e && e.message || e); }
  const probe = (ns, cls, methods) => {
    try {
      const o = eda[ns] && eda[ns][cls];
      if (!o) return { present: false, methods: {} };
      const res = { present: true, methods: {} };
      for (const m of methods) {
        let v; try { v = o[m]; } catch { v = undefined; }
        res.methods[m] = typeof v === 'function';
      }
      return res;
    } catch (e) { return { present: false, methods: {}, error: String(e && e.message || e) }; }
  };
  out.caps.schDrc = probe('sch_Drc', 'check', ['check']);
  out.caps.pcbDrc = probe('pcb_Drc', 'check', ['check']);
  out.caps.manufacture = probe('sch_ManufactureData', 'getNetlistFile', ['getNetlistFile', 'getBomFile']);
  out.caps.pcbManufacture = probe('pcb_ManufactureData', 'getGerberFile', ['getGerberFile', 'getPickAndPlaceFile', 'getPcbInfoFile', 'getPcbOrderUrl']);
  out.caps.autoRouting = probe('pcb_Document', 'autoRouting', ['autoRouting', 'startAutoRouting']);
  out.caps.importChanges = probe('pcb_Document', 'importChanges', ['importChanges']);
  out.caps.pour = probe('pcb_PrimitivePour', 'create', ['create', 'rebuild']);
  return out;
})();`

/**
 * @param {{invoke:Function, tier?:string}} connector
 * @returns {Promise<{id:string,title:string,status:string,summary:string,findings:Array,evidence:object}>}
 */
export async function run(connector) {
  const r = await connector.invoke(CODE, 60000)
  if (!r.ok) {
    return {
      id: ID, title: TITLE, status: 'error',
      summary: `预检无法执行：${r.error}`,
      findings: [{ level: 'error', message: `预检调用失败：${r.error}` }],
      evidence: { tier: connector.tier ?? '' },
    }
  }
  let data = null
  try { data = JSON.parse(r.result) } catch { data = null }
  if (data === null) {
    return { id: ID, title: TITLE, status: 'error', summary: '预检返回格式异常', findings: [], evidence: {} }
  }

  const findings = []
  const docType = data.doc?.documentType ?? null
  if (data.doc === null) {
    findings.push({ level: 'error', message: '没有打开的文档：先 openDocument 到原理图页或 PCB' })
  } else if (docType !== 1 && docType !== 3) {
    findings.push({ level: 'error', message: `未知文档类型 documentType=${docType}（期望 1=原理图 / 3=PCB）` })
  }

  const boards = data.project?.boards ?? []
  const hasSch = boards.some((b) => b.schematic !== null)
  const hasPcb = boards.some((b) => b.pcb !== null)
  if (!hasSch) findings.push({ level: 'warn', message: '工程里没有原理图（网表/BOM 类检查会 skip）' })
  if (!hasPcb) findings.push({ level: 'warn', message: '工程里没有 PCB（Gerber/孔数类检查会 skip）' })

  // 能力缺口（不可用时提示，不阻断）
  const caps = data.caps ?? {}
  const missing = []
  for (const [group, v] of Object.entries(caps)) {
    if (v.present !== true) { missing.push(group); continue }
    for (const [m, ok] of Object.entries(v.methods ?? {})) if (ok !== true) missing.push(`${group}.${m}`)
  }
  if (missing.length > 0) {
    findings.push({ level: 'warn', message: `能力缺失（该客户端版本不提供）：${missing.slice(0, 8).join(', ')}` })
  }
  if (caps.pour?.methods?.rebuild !== true) {
    findings.push({ level: 'info', message: '铺铜重建 API 不可用：铺铜必须在编辑器里手动重建后再跑 DRC' })
  }
  if (caps.importChanges?.methods?.importChanges === true) {
    findings.push({ level: 'info', message: 'importChanges 可用但不传 force 会静默无效；传 force 会重置布局 —— 调用前务必快照 .epcb2' })
  }

  const errors = findings.filter((f) => f.level === 'error').length
  const docLabel = docType === 1 ? '原理图' : docType === 3 ? 'PCB' : '未知'
  return {
    id: ID,
    title: TITLE,
    status: errors === 0 ? 'pass' : 'fail',
    summary: errors === 0
      ? `档位 ${connector.tier ?? '?'} · 当前 ${docLabel} · 板 ${boards.length} 个 · 能力 ${Object.keys(caps).length} 组`
      : `${errors} 个阻断性前置问题`,
    findings,
    evidence: { tier: connector.tier ?? '', doc: data.doc, project: data.project, caps },
  }
}
