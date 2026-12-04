/**
 * Protel2 网表解析（嘉立创 EDA 导出的 .net）。
 *
 * 真实格式（实测）：
 *   (
 *   GND
 *   R2-2 0603WAF1002T5E-2 Passive
 *   C1-2 CC0603KRX7R9BB104-2 Passive
 *   )
 *
 * 注意：网络段是「单独一行 `(` → 下一行网络名 → 若干 `REF-PIN ...` → `)`」，
 * **不是** S 表达式 `(net ...)`。按 S 表达式写会得到「网络数 0」（真实踩坑）。
 */

/**
 * @param {string} text
 * @returns {Array<{net:string, pins:Array<{ref:string, pin:string, raw:string}>}>}
 */
export function parseProtelNetlist(text) {
  const lines = String(text ?? '').replace(/^\uFEFF/, '').split(/\r?\n/)
  const nets = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i].trim()
    if (line !== '(') { i += 1; continue }
    // 下一非空行是网络名
    let j = i + 1
    while (j < lines.length && lines[j].trim() === '') j += 1
    if (j >= lines.length) break
    const net = lines[j].trim()
    const pins = []
    let k = j + 1
    while (k < lines.length && lines[k].trim() !== ')') {
      const row = lines[k].trim()
      if (row !== '') {
        const first = row.split(/\s+/)[0]
        const m = /^([A-Za-z0-9_]+)-([A-Za-z0-9]+)$/.exec(first)
        if (m !== null) pins.push({ ref: m[1], pin: m[2], raw: row })
      }
      k += 1
    }
    nets.push({ net, pins })
    i = k + 1
  }
  return nets
}

/** 从网表提取「位号 → 网络名列表」。 */
export function refToNets(nets) {
  const map = new Map()
  for (const n of nets) {
    for (const p of n.pins) {
      if (!map.has(p.ref)) map.set(p.ref, [])
      map.get(p.ref).push(n.net)
    }
  }
  return map
}

/**
 * 解析 JLCEDA JSON 网表（编辑器导出的 `.net` 默认格式，version 2.0.0）。
 *
 * 结构（实测）：
 *   { version, projectId,
 *     components: { "<key>": { props: {...}, pinInfoMap: { "1": { net, number, ... } } } },
 *     designRule: { trackPhysics: { copperThickness1oz: { strokeValue: { "1": { default, min, max } } } },
 *                   netRule: { "<net>": { ruleMap: {...} } } },
 *     netClass, differentialPair, ... }
 *
 * 连接性**不在顶层 nets 里**，要从每个器件的 `pinInfoMap[].net` 重建。
 *
 * @param {string} text
 * @returns {{nets:Array, components:Array, designRule:object, emptyPins:Array, raw:object}|null}
 */
export function parseJlcedaJson(text) {
  let j = null
  try { j = JSON.parse(String(text ?? '')) } catch { return null }
  if (j === null || typeof j !== 'object') return null
  if (j.components === undefined || typeof j.components !== 'object') return null

  const netMap = new Map()
  const components = []
  const emptyPins = []
  for (const [key, comp] of Object.entries(j.components)) {
    const props = comp?.props ?? {}
    const designator = String(props.Designator ?? key)
    components.push({
      key,
      designator,
      name: String(props.Name ?? ''),
      value: String(props.Value ?? ''),
      footprint: String(props.Footprint ?? ''),
      supplierPart: String(props['Supplier Part'] ?? ''),
      manufacturerPart: String(props['Manufacturer Part'] ?? ''),
      manufacturer: String(props.Manufacturer ?? ''),
      partClass: String(props['JLCPCB Part Class'] ?? ''),
      addIntoBom: String(props['Add into BOM'] ?? ''),
      type: String(props.Type ?? ''),
      pins: Object.keys(comp?.pinInfoMap ?? {}).length,
    })
    for (const [pinNo, pin] of Object.entries(comp?.pinInfoMap ?? {})) {
      const net = String(pin?.net ?? '')
      if (net === '') { emptyPins.push({ ref: designator, pin: String(pin?.number ?? pinNo) }); continue }
      if (!netMap.has(net)) netMap.set(net, [])
      netMap.get(net).push({ ref: designator, pin: String(pin?.number ?? pinNo), raw: `${designator}-${pinNo}` })
    }
  }

  const nets = [...netMap.entries()].map(([net, pins]) => ({ net, pins }))
  return {
    nets,
    components,
    designRule: j.designRule ?? {},
    emptyPins,
    raw: { version: j.version, projectId: j.projectId, netClass: j.netClass ?? null },
  }
}

/**
 * 自动识别网表格式并解析。
 * @param {string} text
 * @returns {{format:'protel2'|'jlceda-json'|'unknown', nets:Array, components?:Array, designRule?:object, emptyPins?:Array}}
 */
export function parseNetlistAuto(text) {
  const t = String(text ?? '').trim()
  if (t.startsWith('{')) {
    const j = parseJlcedaJson(t)
    if (j !== null) return { format: 'jlceda-json', ...j }
  }
  const nets = parseProtelNetlist(t)
  if (nets.length > 0) return { format: 'protel2', nets }
  return { format: 'unknown', nets: [] }
}

/**
 * 从 designRule.trackPhysics 提取线宽规则（单位 mm）。
 * @param {object} designRule
 * @returns {{min:number|null, default:number|null, max:number|null, source:string}}
 */
/**
 * 取默认线宽规则。
 *
 * **评审 H5**：旧实现对缺失字段用 `Number(x ?? NaN)` 返回 `{min: NaN, ...}`，
 * 调用方 `design-rule.js` 用 `r.min !== null` 判断 → NaN 通过 →
 * 随后 `Number.isFinite(rule.min)` 为 false → **两条校验都被静默跳过**。
 * 改为：缺失 `min` 时返回 `null`，让调用方明确知道「没有可用规则」。
 *
 * @param {object} designRule
 * @returns {{min:number, default:number, max:number|null, source:string}|null}
 */
export function trackRuleOf(designRule) {
  const tp = designRule?.trackPhysics ?? {}
  for (const [name, spec] of Object.entries(tp)) {
    if (spec?.isDefault !== true) continue
    const sv = spec?.strokeValue ?? {}
    const first = Object.values(sv)[0]
    if (first === undefined || first === null) continue
    const minRaw = Number(first.min)
    if (!Number.isFinite(minRaw) || minRaw <= 0) continue // 无有效 min → 试下一个规则
    const defRaw = Number(first.default)
    const maxRaw = Number(first.max)
    return {
      min: minRaw,
      default: Number.isFinite(defRaw) && defRaw > 0 ? defRaw : minRaw,
      max: Number.isFinite(maxRaw) && maxRaw > 0 ? maxRaw : null,
      source: name,
    }
  }
  return null
}
