/**
 * 修 minimax-M4 报告的 HIGH 项：
 *   H3 · Math.min/max(...arr) 在大数组上抛 RangeError
 *   H4 · parseApertures 的 NaN 污染「最小线宽」判据
 *   H5 · trackRuleOf 返回 NaN 导致 design-rule 静默跳过全部校验
 *   C4 · Number(null)===0 绕过 isFinite 造幽灵走线
 */
import { readFileSync, writeFileSync } from 'node:fs'

const ROOT = 'F:/lceda-forge'
const log = []

function patch(file, pairs) {
  const P = `${ROOT}/${file}`
  let s = readFileSync(P, 'utf8')
  const before = s
  for (const [a, b] of pairs) {
    if (s.includes(a)) s = s.split(a).join(b)
    else log.push(`⚠ ${file}: 未找到 ${JSON.stringify(a.slice(0, 70))}`)
  }
  if (s !== before) { writeFileSync(P, s, 'utf8'); log.push(`✔ ${file}`) }
  else log.push(`— ${file}: 无变化`)
}

// ── H3：Math.min/max(...arr) → reduce 形式（15 万顶点会抛 RangeError）──

// island.js
patch('src/checks/island.js', [
  [`      const xs = pts.map((p) => p[0])
      const ys = pts.map((p) => p[1])
      const w = Math.max(...xs) - Math.min(...xs)
      const h = Math.max(...ys) - Math.min(...ys)`,
   `      // 不用 Math.max(...arr)：15 万顶点会抛 RangeError（评审 H3）
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity
      for (const p of pts) {
        if (p[0] < minX) minX = p[0]
        if (p[0] > maxX) maxX = p[0]
        if (p[1] < minY) minY = p[1]
        if (p[1] > maxY) maxY = p[1]
      }
      const w = maxX - minX
      const h = maxY - minY`],
])

// clearance.js
patch('src/checks/clearance.js', [
  [`  const xs = pts.map((p) => p[0])
  const ys = pts.map((p) => p[1])
  const minX = Math.min(...xs), maxX = Math.max(...xs)
  const minY = Math.min(...ys), maxY = Math.max(...ys)`,
   `  // 不用 Math.min/max(...arr)：15 万顶点会抛 RangeError（评审 H3）
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity
  for (const p of pts) {
    if (p[0] < minX) minX = p[0]
    if (p[0] > maxX) maxX = p[0]
    if (p[1] < minY) minY = p[1]
    if (p[1] > maxY) maxY = p[1]
  }`],
])

// silkscreen.js
patch('src/checks/silkscreen.js', [
  [`  const maxChars = Math.max(1, ...lines.map((l) => l.length))`,
   `  // 不用 Math.max(...arr)：20 万行文本会抛 RangeError（评审 H3）
  let maxChars = 1
  for (const l of lines) if (l.length > maxChars) maxChars = l.length`],
])

// ── H4：parseApertures 过滤 NaN ──
patch('src/format/gerber.js', [
  [`    const a = round3(Number(m[3]) * scale)
    if (Number.isFinite(a)) apertures.set(m[1], { shape: m[2], a })`,
   `    // **评审 H4**：畸形光圈定义（如 %ADD10C,.*%）会产出 NaN。
    // NaN 参与比较时 \`0.1 < NaN\` 恒为 false，会让 minTrace 卡在 NaN 上，
    // 之后所有真实光圈都无法更新它 → 静默漏报最小线宽。
    const raw = Number(m[3])
    if (!Number.isFinite(raw) || raw <= 0) continue
    const a = round3(raw * scale)
    if (!Number.isFinite(a)) continue
    apertures.set(m[1], { shape: m[2], a })`],
])

// ── H5：trackRuleOf 缺失时返回 null 而非 NaN ──
patch('src/format/netlist.js', [
  [`  const min = Number(first.min ?? NaN)
  const max = Number(first.max ?? NaN)
  const def = Number(first.default ?? 0.254)
  return { min, default: def, max }`,
   `  // **评审 H5**：缺失字段用 NaN 会让 design-rule 的 \`r.min !== null\` 判断通过，
  // 随后 \`Number.isFinite(rule.min)\` 为 false → 两条校验都被静默跳过。
  // 改为缺失时返回 null，让调用方明确知道「没有规则」。
  const minRaw = first.min
  const maxRaw = first.max
  if (minRaw === undefined || minRaw === null || !Number.isFinite(Number(minRaw))) return null
  const min = Number(minRaw)
  const max = Number.isFinite(Number(maxRaw)) ? Number(maxRaw) : null
  const def = Number.isFinite(Number(first.default)) ? Number(first.default) : 0.254
  return { min, default: def, max }`],
])

// design-rule 用 Number.isFinite 接受条件
patch('src/checks/design-rule.js', [
  [`  if (r.min !== null) {`, `  if (r !== null && Number.isFinite(r.min)) {`],
])

// ── C4：Number(null)===0 造幽灵走线 —— 统一用 numOf 辅助 ──
patch('src/checks/three-w.js', [
  [`    const lines = recs.filter((r) => r.type === 'LINE' && r.body && Number.isFinite(Number(r.body.startX)))
      .map((r) => ({
        net: String(r.body.netName ?? ''),
        layer: Number(r.body.layerId ?? 0),
        startX: Number(r.body.startX), startY: Number(r.body.startY),
        endX: Number(r.body.endX), endY: Number(r.body.endY),
        width: Number(r.body.width ?? 0),
      }))`,
   `    // **评审 C4**：\`Number(null) === 0\` 且 \`Number.isFinite(0) === true\`，
    // 所以 startX: null 的坏记录会通过门禁、被当成坐标 0 → 凭空造出 (0,0) 处的幽灵走线，
    // 并产出「中心距 0.0mil」的假违规。必须先判 typeof === 'number'。
    const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null)
    const lines = recs
      .map((r) => {
        if (r.type !== 'LINE' || !r.body) return null
        const sx = num(r.body.startX), sy = num(r.body.startY)
        const ex = num(r.body.endX), ey = num(r.body.endY)
        if (sx === null || sy === null || ex === null || ey === null) return null
        return {
          net: String(r.body.netName ?? ''),
          layer: num(r.body.layerId) ?? 0,
          startX: sx, startY: sy, endX: ex, endY: ey,
          width: num(r.body.width) ?? 0,
        }
      })
      .filter((l) => l !== null)`],
])

console.log(log.join('\n'))
