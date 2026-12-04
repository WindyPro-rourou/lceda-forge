/**
 * 校验器：3W 规则（高速信号串扰）
 *
 * 阈值来自嘉立创官方 wiki「PCB 中 3W 规则，20H 规则」（2026-12 核对）：
 *   https://wiki.lceda.cn/zh-hans/design-production/pcb-design/knowledge-point/3w-20h.html
 *
 * ## 官方定义（关键：3W 指中心距，不是边缘间距）
 *
 * > 「3W 规则是指：**信号线的中心间距不少于 3 倍线宽**时，则可保证 70% 的电场不互相干扰」
 * > 「注意 3W 指的是俩根信号线的**中心距**。例：导线是 5mil，对应 3W 间距，
 * >  线与线之间的中心距是 15mil，这里安全间距也就是线与线之间最近的边缘间距是 10mil。」
 * > 「满足 2W 间距时，可保证 50% 的电场不互相干扰。如果要达到 98%，则需使用 10W 间距。」
 * > 「在 PCB 设计中一般**时钟线，差分线，视频信号线，音频信号线，复位信号**等需满足 3W 规则；
 * >  **普通的信号线一般满足 2W 规则即可**。」
 *
 * ## 判定
 *
 *   1. 只检查**高速网络**（时钟/差分/视频/音频/复位/USB/高速接口）的同层平行走线对
 *   2. **中心距** < 3 × max(线宽) → WARN（3W 违规）
 *   3. 普通信号：中心距 < 2 × max(线宽) → INFO（2W 参考）
 *   4. 同网络的两条走线不算串扰（跳过）
 *   5. 只比「同层 + 平行 + 投影重叠」的线对（非平行不算）
 *
 * ## 为什么不做全量检查
 *
 * 实测真实板（WORDO 4L，DRC 全绿量产）有 1193 条走线、4245 个平行对。
 * 若对所有线对判 3W 会报 173 对「违规」，但绝大多数是普通信号和同网络走线
 * —— 官方明确普通信号只需 2W。所以必须先按网络名筛高速信号。
 */
import { extname } from 'node:path'
import { parseFile, pcbRecords } from '../format/epcb2.js'
import { scanFiles } from './deliverable.js'
import { locatePcb } from './locate-pcb.js'

export const ID = 'three-w'
export const TITLE = '3W 规则（高速信号串扰）'
export const kind = 'file'

/**
 * 高速网络名匹配（官方列举：时钟/差分/视频/音频/复位 + 常见高速接口）。
 * 大小写不敏感；`\b` 边界避免误匹配（如 `PDM_CLK` 命中 `CLK`，但 `CLOCK` 也命中）。
 */
export const HIGH_SPEED_NET = [
  /(^|_)(CLK|CLOCK|SCLK|MCLK|PCLK|HCLK|XTAL|OSC)(?![A-Za-z])/i,
  /(^|_)(DP|DM|DN|DATA[+-])(?![A-Za-z])/i,  // 差分对（不含裸 P/N，避免 BAT_P 误判）
  /(^|_)D[+-]$/i,                 // D+ / D- 结尾（`\b` 对 + 无效）
  /^(USB|HS|USB_?D[PM])$/i,  // USB_VBUS 是电源，已移除
  /(^|_)(VIDEO|CVBS|RGB|HDMI|MIPI|LVDS|EDP|DSI|CSI)(?![A-Za-z])/i,
  /(^|_)(AUDIO|I2S|SAI|SPK|MIC|AMP)(?![A-Za-z])/i,
  /(^|_)(RST|RESET|NRST|SRST)(?![A-Za-z])/i,
  /(^|_)(SPI|QSPI|SDIO|ETH|RGMII|MII|CAN|UART_?TX|UART_?RX)(?![A-Za-z])/i,
  /(^|_)(RF|ANT|ANTENNA|BLE|WIFI|2G4|5G)(?![A-Za-z])/i,
]

/** 电源/地网络名主干（排除在差分对命名之外）。 */
const POWER_STEM = /^(BAT|VBUS|VCC|VDD|VIN|VSYS|VOUT|3V3|5V|12V|24V|POWER|PWR|GND|VSS|AGND|DGND|PGND|VBAT|PMID)/i

/**
 * 差分对命名 `主干_P` / `主干_N` 算高速信号，但**电源/地主干不算**
 * （实测：`BAT_P` 是电池正极、`VBUS_P` 是 USB 电源，都不是差分对）。
 */
function isDiffPairNamed(net) {
  const n = String(net ?? '').trim()
  const m = /^(.+?)[_-](P|N)$/i.exec(n)
  if (m === null) return false
  return !POWER_STEM.test(m[1])
}

/** 是否高速网络。 */
export function isHighSpeed(net) {
  const n = String(net ?? '').trim()
  if (n === '') return false
  if (HIGH_SPEED_NET.some((re) => re.test(n))) return true
  return isDiffPairNamed(n)
}

/**
 * 测试点 / 探测支线 / ADC 采样网络 —— **不是高速信号**。
 *
 * 实测（deepseek-v4.1-flash 评审）：WORDO 4L 的 `PROBE_DP` / `PROBE_DM` / `PROBE_ADC`
 * 被 `DP|DM` 正则命中，产生 22 条 3W 告警里的多条误报（ADC 探测支线不是高速信号）。
 */
const LOW_SPEED_OVERRIDE = /(^|_)(PROBE|TEST|TESTPOINT|TP|ADC|SENSE|MONITOR|DEBUG)(_|$)/i

/** 该网络是否因「测试/探测用途」而排除高速判定。 */
export function isTestNet(net) {
  return LOW_SPEED_OVERRIDE.test(String(net ?? ''))
}

/**
 * 高速判定（含测试网络排除）。
 * @param {string} net
 * @returns {boolean}
 */
export function isHighSpeedSignal(net) {
  return isHighSpeed(net) && !isTestNet(net)
}

/**
 * 判断两个网络是否构成**差分对**（差分对本身要紧耦合，不适用 3W）。
 *
 * 实测：真实板上有 `DM ↔ DP`、`MUX_DP ↔ PROBE_DM`、`USB_DM ↔ USB_DP` 等。
 * 差分对的中心距通常只有 2 倍线宽甚至更小 —— 那是设计意图，不是串扰风险。
 *
 * 判定规则（保守）：
 *  - 去掉 `_P/_N`、`DP/DM`、`D+/D-`、`P/N` 等后缀后**主干相同**
 *  - 或两者都含 `DP`/`DM`（USB 差分）
 */
export function isDifferentialPair(a, b) {
  const na = String(a ?? '').toUpperCase()
  const nb = String(b ?? '').toUpperCase()
  // 都含 DP/DM 视为差分对（USB_DM ↔ USB_DP、MUX_DP ↔ PROBE_DM 等）
  if (/(^|_)(DP|DM)($|_)/.test(na) && /(^|_)(DP|DM)($|_)/.test(nb)) return true
  // 纯 D+ / D- 组合
  if (/^D[+-]$/.test(na) && /^D[+-]$/.test(nb) && na !== nb) return true
  // 主干相同且后缀互补（CLK_P ↔ CLK_N、xxx_POS ↔ xxx_NEG）
  const SUFFIX = /^(.*?)[_-]?(P|N|DP|DM|D\+|D-|POS|NEG)$/
  const ma = SUFFIX.exec(na)
  const mb = SUFFIX.exec(nb)
  if (ma !== null && mb !== null && ma[1] !== '' && ma[1] === mb[1] && ma[2] !== mb[2]) return true
  return false
}

/** 阈值（倍线宽）。 */
export const DEFAULTS = {
  /** 高速信号中心距倍数（官方 3W） */
  highSpeedW: 3,
  /** 普通信号中心距倍数（官方 2W） */
  normalW: 2,
  /** 平行投影重叠的最小长度（mil），短于此不算平行耦合 */
  minOverlapMil: 20,
  /** 最多报告多少对（避免刷屏） */
  maxReport: 20,
}

/** 两条线段是否平行同向，并返回投影重叠长度与中心距。 */
function parallelGap(a, b) {
  const aH = a.startY === a.endY
  const aV = a.startX === a.endX
  const bH = b.startY === b.endY
  const bV = b.startX === b.endX
  if (aH !== bH || aV !== bV) return null
  if (!aH && !aV) return null // 斜线不判
  if (aH) {
    const aMin = Math.min(a.startX, a.endX)
    const aMax = Math.max(a.startX, a.endX)
    const bMin = Math.min(b.startX, b.endX)
    const bMax = Math.max(b.startX, b.endX)
    const overlap = Math.min(aMax, bMax) - Math.max(aMin, bMin)
    if (overlap <= 0) return null
    return { overlap, centerDist: Math.abs(a.startY - b.startY), dir: 'H' }
  }
  const aMin = Math.min(a.startY, a.endY)
  const aMax = Math.max(a.startY, a.endY)
  const bMin = Math.min(b.startY, b.endY)
  const bMax = Math.max(b.startY, b.endY)
  const overlap = Math.min(aMax, bMax) - Math.max(aMin, bMin)
  if (overlap <= 0) return null
  return { overlap, centerDist: Math.abs(a.startX - b.startX), dir: 'V' }
}

export async function run(ctx = {}) {
  const cwd = ctx.cwd ?? process.cwd()
  const config = ctx.config ?? {}
  const limits = { ...DEFAULTS, ...(config.expect ?? {}) }
  // **评审 deepseek 3.3**：目录里有多份 .epcb2 时若全部遍历，统计量会翻倍
  // （实测 WORDO 报 144 网络/718 焊盘/2386 线段，真值 72/359/1193）。
  // 统一用 locatePcb 只分析主文件（标准工程布局优先，其次取最大文件）。
  const files = (() => {
    const all = scanFiles(cwd)
    const main = locatePcb(cwd, config?.pcbFile, all)
    if (main === null) return []
    return [main]
  })()
  // **评审 HIGH-4**：locatePcb 的 others（未被分析的其它 .epcb2）此前是死代码，
  // 用户看不到「还有另一份没分析」。这里真正写进 evidence。
  const otherPcbFiles = (() => {
    const all = scanFiles(cwd)
    const main = locatePcb(cwd, config?.pcbFile, all)
    return main?.others ?? []
  })()
  if (files.length === 0) {
    return { id: ID, title: TITLE, status: 'skip', summary: '没有 .epcb2（无法离线检查 3W）', findings: [], evidence: { otherPcbFiles,} }
  }

  const findings = []
  const stats = { lines: 0, layers: 0, highSpeedNets: 0, pairs: 0, highSpeedPairs: 0, violations: 0, normalInfo: 0, sameNetSkipped: 0, diffPairSkipped: 0 }
  const violations = []

  for (const f of files) {
    let recs
    try { recs = pcbRecords(parseFile(f.path)) } catch (error) {
      findings.push({ level: 'error', message: `${f.name}: 解析失败（${error?.message ?? error}）`, detail: f.name })
      continue
    }
    // **评审 C4**：`Number(null) === 0` 且 `Number.isFinite(0) === true`，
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
      .filter((l) => l !== null)
    stats.lines += lines.length
    if (lines.length === 0) continue

    const nets = new Set(lines.map((l) => l.net).filter(Boolean))
    const hsNets = [...nets].filter(isHighSpeed)
    stats.highSpeedNets += hsNets.length

    const byLayer = new Map()
    for (const l of lines) {
      if (!byLayer.has(l.layer)) byLayer.set(l.layer, [])
      byLayer.get(l.layer).push(l)
    }
    stats.layers += byLayer.size

    for (const [layer, ls] of byLayer) {
      // ── 性能优化（评审 H1）：原实现是同层 O(n²) 两两比较，
      //    8000 条走线实测 839ms，且每对都调 isDifferentialPair（4 正则）+ isHighSpeed（9 正则）。
      //    优化：
      //      1) isHighSpeed / isDifferentialPair 结果缓存到 Map（避免重复正则）
      //      2) 按方向分桶（H / V / 斜），只比同向的 —— 异向本来就跳过
      //      3) 斜线不参与（parallelGap 本来就返回 null）
      const hsCache = new Map()
      const hsOf = (net) => {
        let v = hsCache.get(net)
        if (v === undefined) { v = isHighSpeedSignal(net); hsCache.set(net, v) }
        return v
      }
      const diffCache = new Map()
      const diffOf = (x, y) => {
        const k = x < y ? `${x}|${y}` : `${y}|${x}`
        let v = diffCache.get(k)
        if (v === undefined) { v = isDifferentialPair(x, y); diffCache.set(k, v) }
        return v
      }

      // 按方向分桶
      const hList = []
      const vList = []
      for (const l of ls) {
        if (l.startY === l.endY) hList.push(l)
        else if (l.startX === l.endX) vList.push(l)
        // 斜线不参与（parallelGap 会返回 null）
      }

      for (const group of [hList, vList]) {
        for (let i = 0; i < group.length; i++) {
          for (let j = i + 1; j < group.length; j++) {
            const a = group[i]
            const b = group[j]
            if (a.net === b.net) { stats.sameNetSkipped += 1; continue } // 同网络不算串扰
            if (diffOf(a.net, b.net)) { stats.diffPairSkipped += 1; continue } // 差分对要紧耦合，不适用 3W
            const g = parallelGap(a, b)
            if (g === null || g.overlap < limits.minOverlapMil) continue
            stats.pairs += 1
            const w = Math.max(a.width, b.width)
            const hs = hsOf(a.net) || hsOf(b.net)
            if (hs) {
              stats.highSpeedPairs += 1
              const need = limits.highSpeedW * w
              if (g.centerDist < need) {
                stats.violations += 1
                if (violations.length < limits.maxReport) {
                  violations.push({ file: f.name, layer, a: a.net, b: b.net, centerDist: Math.round(g.centerDist * 10) / 10, need: Math.round(need * 10) / 10, width: w, overlap: Math.round(g.overlap) })
                  findings.push({
                    level: 'warn',
                    message: `3W 违规：${a.net} ↔ ${b.net}（层 ${layer}）中心距 ${g.centerDist.toFixed(1)}mil < ${limits.highSpeedW}W = ${need.toFixed(1)}mil（线宽 ${w}mil）—— 串扰风险`,
                    detail: `${f.name} · 平行重叠 ${Math.round(g.overlap)}mil`,
                  })
                }
              }
            } else if (g.centerDist < limits.normalW * w) {
              stats.normalInfo += 1
            }
          }
        }
      }
    }
  }

  const warns = findings.filter((x) => x.level === 'warn').length
  return {
    id: ID,
    title: TITLE,
    status: 'pass', // 3W 是设计建议，不阻断（官方：普通信号 2W 即可）
    summary: `走线 ${stats.lines} 条 / ${stats.layers} 层 · 高速网络 ${stats.highSpeedNets} 个 · 高速平行对 ${stats.highSpeedPairs} · 3W 违规 ${stats.violations}${warns > 0 ? '（见明细）' : ''}`,
    findings,
    evidence: { ...stats, limits, violations, files: files.map((f) => f.name), otherPcbFiles, otherPcbFiles },
  }
}
