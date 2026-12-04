/**
 * 校验器：DRC 0 门禁。
 *
 * 真机要点：
 *  - `sch_Drc.check(true,false,true)` / `pcb_Drc.check(true,false,true)` 才返回**明细数组**；
 *    第三参传 false 只返回布尔，无法指出问题。
 *  - 文档类型决定用哪个 DRC：`dmt_SelectControl.getCurrentDocumentInfo().documentType`（1=原理图 3=PCB）。
 *  - DRC 不幂等：一轮只跑一次，别循环调用。
 */

export const ID = 'drc'
export const TITLE = 'DRC 0 违规'
/** 需要连接编辑器（api 类）。显式声明，不依赖 `index.js` 的 `kind ?? 'api'` 兜底。 */
export const kind = 'api'

export const CODE = `return await (async () => {
  const info = await eda.dmt_SelectControl.getCurrentDocumentInfo();
  const isPcb = info && info.documentType === 3;
  const verbose = isPcb
    ? await eda.pcb_Drc.check(true, false, true)
    : await eda.sch_Drc.check(true, false, true);
  const list = Array.isArray(verbose) ? verbose : [];
  return {
    domain: isPcb ? 'pcb' : 'sch',
    count: list.length,
    violations: list.slice(0, 200).map((v) => ({
      rule: v && v.rule ? String(v.rule) : '',
      type: v && v.type !== undefined ? String(v.type) : '',
      message: v && v.message ? String(v.message) : '',
      primitives: Array.isArray(v && v.primitives)
        ? v.primitives.slice(0, 6).map((p) => (p && (p.name || p.id)) ? String(p.name || p.id) : '')
        : [],
    })),
  };
})();`

/** @param {{invoke:Function}} connector */
export async function run(connector) {
  // 鲁棒性：直接调用时 connector 可能为 null / 缺 invoke → 安全降级为 skip
  if (connector === null || connector === undefined || typeof connector.invoke !== 'function') {
    return { id: ID, title: TITLE, status: 'skip', summary: '需要连接编辑器（无连接器，跳过）', findings: [], evidence: {} }
  }
  const r = await connector.invoke(CODE, 120000)
  if (!r.ok) {
    return { id: ID, title: TITLE, status: 'error', summary: `DRC 调用失败：${r.error}`, findings: [], evidence: { error: r.error } }
  }
  let data = null
  try { data = JSON.parse(r.result) } catch { data = null }
  if (data === null || typeof data.count !== 'number') {
    return { id: ID, title: TITLE, status: 'error', summary: 'DRC 返回格式异常', findings: [], evidence: { raw: String(r.result).slice(0, 300) } }
  }
  const findings = (data.violations ?? []).map((v) => ({
    level: 'error',
    message: `${v.rule || v.type || 'DRC'}${v.message ? '：' + v.message : ''}`,
    detail: v.primitives?.length ? v.primitives.join(', ') : '',
  }))
  return {
    id: ID,
    title: TITLE,
    status: data.count === 0 ? 'pass' : 'fail',
    summary: data.count === 0
      ? `${data.domain === 'pcb' ? 'PCB' : '原理图'} DRC 0 违规`
      : `${data.domain === 'pcb' ? 'PCB' : '原理图'} DRC 有 ${data.count} 条违规`,
    findings,
    evidence: { domain: data.domain, count: data.count },
  }
}
