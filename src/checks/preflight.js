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
/** 需要连接编辑器（api 类）。显式声明，不依赖 `index.js` 的 `kind ?? 'api'` 兜底。 */
export const kind = 'api'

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

/**
 * 能力探测代码：返回当前环境的关键事实。
 *
 * 每个子查询都套 8s 超时（Promise.race）：单个挂起只降级该项，
 * 绝不拖垮整个预检 —— 空编辑器 / 未打开工程时 getCurrentProjectInfo 可能挂住。
 */
export const CODE = `return await (async () => {
  const out = { doc: null, project: null, caps: {}, degraded: [] };
  const CAP = 8000;
  const withCap = (label, fn) => Promise.race([
    Promise.resolve().then(fn),
    new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), CAP)),
  ]).catch((e) => { out.degraded.push(label + ': ' + String(e && e.message || e)); return null; });

  const info = await withCap('doc', () => eda.dmt_SelectControl.getCurrentDocumentInfo());
  out.doc = info ? { documentType: info.documentType, uuid: String(info.uuid ?? ''), tabId: String(info.tabId ?? '') } : null;

  const p = await withCap('project', () => eda.dmt_Project.getCurrentProjectInfo());
  if (p) {
    out.project = {
      name: String(p.name || ''),
      uuid: String(p.uuid || ''),
      boards: (p.data || []).map((d) => ({
        name: String(d && d.name || ''),
        schematic: d && d.schematic ? { uuid: String(d.schematic.uuid || ''), pages: (d.schematic.page || []).length } : null,
        pcb: d && d.pcb ? { uuid: String(d.pcb.uuid || '') } : null,
      })),
    };
  }

  // 能力探测用 typeof（方法不可枚举，Object.keys(cls) 为空 —— 真实踩坑 P19）
  // 形状是 eda.<命名空间>.<方法>，例如 eda.sch_Drc.check
  const probe = (ns, methods) => {
    try {
      const o = eda[ns];
      if (!o) return { present: false, methods: {} };
      const res = { present: true, methods: {} };
      for (const m of methods) {
        let v; try { v = o[m]; } catch { v = undefined; }
        res.methods[m] = typeof v === 'function';
      }
      return res;
    } catch (e) { return { present: false, methods: {}, error: String(e && e.message || e) }; }
  };
  out.caps.schDrc = probe('sch_Drc', ['check']);
  out.caps.pcbDrc = probe('pcb_Drc', ['check']);
  out.caps.manufacture = probe('sch_ManufactureData', ['getNetlistFile', 'getBomFile']);
  out.caps.pcbManufacture = probe('pcb_ManufactureData', ['getGerberFile', 'getPickAndPlaceFile', 'getPcbInfoFile', 'getPcbOrderUrl']);
  out.caps.autoRouting = probe('pcb_Document', ['autoRouting', 'startAutoRouting']);
  out.caps.importChanges = probe('pcb_Document', ['importChanges']);
  out.caps.pour = probe('pcb_PrimitivePour', ['create', 'rebuild']);
  // 新版 Source API（4.1.115+ 官方推荐；旧客户端上会是 present:false）
  out.caps.source = probe('sch_SourcePrimitiveComponent', ['add', 'update', 'remove']);
  out.caps.sourceWire = probe('sch_SourcePrimitiveWire', ['add']);
  out.caps.sourcePin = probe('sch_SourcePin', ['getGeometry']);
  return out;
})();`

/**
 * @param {{invoke:Function, tier?:string}} connector
 * @returns {Promise<{id:string,title:string,status:string,summary:string,findings:Array,evidence:object}>}
 */
export async function run(connector) {
  // 鲁棒性：直接调用时 connector 可能为 null / 缺 invoke（runChecks 已有保护，
  // 但单测与外部调用会直接打进来）。安全降级为 skip，不抛异常。
  if (connector === null || connector === undefined || typeof connector.invoke !== 'function') {
    return {
      id: ID, title: TITLE, status: 'skip',
      summary: '需要连接编辑器（无连接器，跳过）',
      findings: [],
      evidence: { tier: '' },
    }
  }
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
  const degraded = Array.isArray(data.degraded) ? data.degraded : []
  const docType = data.doc?.documentType ?? null
  if (data.doc === null) {
    // 文档查询超时/降级时不能当「没打开文档」硬判 FAIL —— 那是探测失败
    const degradedDoc = degraded.some((d) => d.startsWith('doc'))
    findings.push({
      level: degradedDoc ? 'warn' : 'error',
      message: degradedDoc
        ? '读取当前文档超时（编辑器可能刚打开还没就绪）：请稍后重试'
        : '没有打开的文档：先 openDocument 到原理图页或 PCB',
    })
  } else if (docType !== 1 && docType !== 3) {
    findings.push({ level: 'error', message: `未知文档类型 documentType=${docType}（期望 1=原理图 / 3=PCB）` })
  }

  const boards = data.project?.boards ?? []
  const hasSch = boards.some((b) => b.schematic !== null)
  const hasPcb = boards.some((b) => b.pcb !== null)
  const degradedProject = degraded.some((d) => d.startsWith('project'))
  if (!hasSch && !degradedProject) findings.push({ level: 'warn', message: '工程里没有原理图（网表/BOM 类检查会 skip）' })
  if (!hasPcb && !degradedProject) findings.push({ level: 'warn', message: '工程里没有 PCB（Gerber/孔数类检查会 skip）' })
  if (degradedProject) findings.push({ level: 'warn', message: '读取工程树超时（编辑器可能刚打开还没就绪）' })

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
  if (caps.source?.present !== true) {
    findings.push({ level: 'info', message: 'Source API 不可用（需 4.1.115+）：原理图导线/器件请走旧图元 API 或升级客户端' })
  }
  if (caps.pour?.methods?.rebuild !== true) {
    findings.push({ level: 'info', message: '铺铜重建 API 不可用：铺铜必须在编辑器里手动重建后再跑 DRC' })
  }
  if (caps.importChanges?.methods?.importChanges === true) {
    findings.push({ level: 'info', message: 'importChanges 可用但不传 force 会静默无效；传 force 会重置布局 —— 调用前务必快照 .epcb2' })
  }

  const errors = findings.filter((f) => f.level === 'error').length
  const docLabel = docType === 1 ? '原理图' : docType === 3 ? 'PCB' : '未知'
  const degradedNote = degraded.length > 0 ? ` · ${degraded.length} 项降级` : ''
  return {
    id: ID,
    title: TITLE,
    status: errors === 0 ? 'pass' : 'fail',
    summary: errors === 0
      ? `档位 ${connector.tier ?? '?'} · 当前 ${docLabel} · 板 ${boards.length} 个 · 能力 ${Object.keys(caps).length} 组${degradedNote}`
      : `${errors} 个阻断性前置问题`,
    findings,
    evidence: { tier: connector.tier ?? '', doc: data.doc, project: data.project, caps },
  }
}
