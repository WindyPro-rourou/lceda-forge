/**
 * 下单入口（只生成 URL，不替你点“付款”）。
 *
 * 官方 v4.1.115+ 在 `pcb_ManufactureData` / `sch_ManufactureData` 上提供：
 *   getPcbOrderUrl()             PCB 打样
 *   getComponentsOrderUrl()      元件/BOM 下单
 *   getSmtComponentsOrderUrl()   SMT 贴片
 *   getLayoutOrderUrl()           layout 服务
 *   get3DShellOrderUrl()         3D 外壳
 * 返回下单页 URL；返回 undefined 表示当前板不满足下单条件（不弹窗、不自动跳转）。
 *
 * 设计原则：**只返回 URL**，绝不在脚本里 `sys_Window.open` —— 付款是不可逆动作，
 * 必须由人确认。
 */

export const ORDER_KINDS = {
  pcb: {
    title: 'PCB 打样',
    code: `return await (async () => { const u = await eda.pcb_ManufactureData.getPcbOrderUrl(); return { url: u ? String(u) : null }; })();`,
  },
  components: {
    title: '元件 / BOM 下单',
    code: `return await (async () => { const u = await eda.pcb_ManufactureData.getComponentsOrderUrl(); return { url: u ? String(u) : null }; })();`,
  },
  smt: {
    title: 'SMT 贴片',
    code: `return await (async () => { const u = await eda.pcb_ManufactureData.getSmtComponentsOrderUrl(); return { url: u ? String(u) : null }; })();`,
  },
  layout: {
    title: 'Layout 服务',
    code: `return await (async () => { const u = await eda.pcb_ManufactureData.getLayoutOrderUrl(); return { url: u ? String(u) : null }; })();`,
  },
  shell: {
    title: '3D 外壳',
    code: `return await (async () => { const u = await eda.pcb_ManufactureData.get3DShellOrderUrl(); return { url: u ? String(u) : null }; })();`,
  },
}

/**
 * 取下单 URL。
 * @param {object} opts { connector, kind }
 * @returns {Promise<{ok:boolean, kind:string, title:string, url:string|null, error?:string, note?:string}>}
 */
export async function getOrderUrl({ connector, kind = 'pcb' }) {
  const spec = ORDER_KINDS[kind]
  if (spec === undefined) {
    return { ok: false, kind, title: '', url: null, error: `未知下单类型：${kind}（可用：${Object.keys(ORDER_KINDS).join(', ')}）` }
  }
  const r = await connector.invoke(spec.code, 120000)
  if (!r.ok) return { ok: false, kind, title: spec.title, url: null, error: r.error }
  let data = null
  try { data = JSON.parse(r.result) } catch { data = null }
  const url = data?.url ?? null
  if (typeof url !== 'string' || url === '') {
    return {
      ok: false, kind, title: spec.title, url: null,
      error: '当前板不满足下单条件（接口返回 undefined）',
      note: '请先跑 check 确认 DRC/网表/BOM 全部通过；或确认当前激活的是 PCB 文档。',
    }
  }
  return { ok: true, kind, title: spec.title, url, note: '仅生成链接；打开与付款请人工确认。' }
}
