/**
 * Gerber（RS-274X）坐标解析 —— 只取几何，不做渲染。
 *
 * 用途：以 **GKO 板框层**为唯一真值，反推实际板子尺寸，再和 PCBInfo / 配置比对。
 * 真实事故：USB 光感板的 GKO 实测 59.995×40.005mm，但 PCBInfo 写 57.44×39.75mm，
 * README 又写 60×40 —— 三个口径，下单前没人发现。
 */

/**
 * @param {string} text
 * @returns {{unit:string, scale:number, dec:number, bbox:{minX:number,minY:number,maxX:number,maxY:number}|null, points:number, apertures:number}}
 */
export function parseGerber(text) {
  const src = String(text ?? '')
  let scale = 1
  let unit = 'mm'
  const mo = /%MO(MM|IN)\*%/i.exec(src)
  if (mo) {
    unit = mo[1].toLowerCase() === 'in' ? 'inch' : 'mm'
    scale = unit === 'inch' ? 25.4 : 1
  }
  let dec = 6
  const fs = /%FSLAX(\d)(\d)Y(\d)(\d)\*%/i.exec(src)
  if (fs) dec = Number(fs[2])

  const divisors = Math.pow(10, dec)
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
  let points = 0

  // 坐标命令：X…Y…D01/D02/D03（D 码可带前导 0）
  const re = /X(-?\d+(?:\.\d+)?)Y(-?\d+(?:\.\d+)?)D0?([123])\*/g
  let m
  while ((m = re.exec(src)) !== null) {
    const x = Number(m[1]) / divisors * scale
    const y = Number(m[2]) / divisors * scale
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue
    points += 1
    if (x < minX) minX = x
    if (x > maxX) maxX = x
    if (y < minY) minY = y
    if (y > maxY) maxY = y
  }

  const apertures = (src.match(/%ADD\d+/g) ?? []).length
  return {
    unit,
    scale,
    dec,
    points,
    apertures,
    bbox: points > 0 ? { minX: round3(minX), minY: round3(minY), maxX: round3(maxX), maxY: round3(maxY) } : null,
  }
}

/** 从 bbox 得到尺寸（mm）。 */
export function bboxSizeMm(bbox) {
  if (bbox === null) return null
  return { width: round3(bbox.maxX - bbox.minX), height: round3(bbox.maxY - bbox.minY) }
}

const round3 = (n) => Math.round(n * 1000) / 1000

/**
 * 解析 Gerber 光圈定义（%ADD10C,0.150000*%）。
 * 用途：DFM 里用「铜层最小圆形光圈」近似最小线宽。
 * @param {string} text
 * @returns {Array<{code:number, shape:string, a:number, b:number|null}>}
 */
export function parseApertures(text) {
  const src = String(text ?? '')
  let scale = 1
  const mo = /%MO(MM|IN)\*%/i.exec(src)
  if (mo && mo[1].toLowerCase() === 'in') scale = 25.4
  const out = []
  for (const m of src.matchAll(/%ADD(\d+)([A-Za-z]+),([\d.]+)(?:X([\d.]+))?\*%/g)) {
    // **评审 H4**：畸形光圈定义（如 `%ADD10C,.*%` 绕过正则，或数值溢出）会产出 NaN。
    // NaN 参与比较时 `0.1 < NaN` 恒为 false，会让 minTrace 卡在 NaN 上，
    // 之后所有真实光圈都无法更新它 → 静默漏报最小线宽。必须在此过滤。
    const rawA = Number(m[3])
    if (!Number.isFinite(rawA) || rawA <= 0) continue
    const a = round3(rawA * scale)
    if (!Number.isFinite(a)) continue
    const rawB = m[4] === undefined ? null : Number(m[4])
    const b = rawB === null ? null : round3(rawB * scale)
    out.push({
      code: Number(m[1]),
      shape: String(m[2]).toUpperCase(),
      a,
      b: b !== null && Number.isFinite(b) ? b : null,
    })
  }
  return out
}