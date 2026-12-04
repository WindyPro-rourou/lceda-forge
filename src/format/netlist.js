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
