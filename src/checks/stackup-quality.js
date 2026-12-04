/**
 * 校验器：叠层质量（stackup-quality）
 *
 * 阈值/原则来自嘉立创官方 wiki「六层板通用叠层参考」（2026-12 核对）：
 *   https://wiki.lceda.cn/zh-hans/design-production/pcb-design/knowledge-point/six-layer-laminated-board.html
 *
 * ## 官方四条基本原则
 *
 * 1. **元器件面（顶层）与焊接面（底层）下方优先设置完整地平面**
 * 2. **尽可能避免两个信号层直接相邻**，减少层间串扰
 * 3. **所有信号层尽可能与地平面相邻**，确保回流路径连续
 * 4. **关键信号紧邻地层布线，走线不跨参考平面分割区**
 *
 * 官方同时给出 4 个六层板参考方案（方案三/四是高速设计首选）。
 *
 * ## 判定（全部离线，从 `.epcb2` 的 LAYER + POUR + LINE 记录判定）
 *
 *   1. **层类型识别**：按该层实际内容判定
 *      - 有 POUR 且网络是 GND → 地平面
 *      - 有 POUR 且网络是电源 → 电源平面
 *      - 有 LINE（走线）→ 信号层
 *      - 只有 PAD/VIA → 混合层
 *   2. **信号层相邻**（原则 2）→ WARN
 *   3. **信号层无相邻参考平面**（原则 3）→ WARN
 *   4. **顶层/底层下方无地平面**（原则 1）→ WARN（4 层及以上才判）
 *   5. **层叠顺序与官方方案匹配**（4 层/6 层）→ INFO 给相似度
 *   6. **相邻层走线方向是否正交**（原则 2 补充）→ INFO
 */
import { extname } from 'node:path'
import { parseFile, pcbRecords } from '../format/epcb2.js'
import { scanFiles } from './deliverable.js'
import { locatePcb } from './locate-pcb.js'

export const ID = 'stackup-quality'
export const TITLE = '叠层质量（参考平面/信号层相邻）'
export const kind = 'file'

/** 官方六层板参考方案（自上而下）。S=信号 G=地 P=电源 */
export const SIX_LAYER_PLANS = [
  { name: '方案一', seq: ['S', 'G', 'S', 'S', 'P', 'S'], note: '4 信号层，GND 与 PWR 间隔远，电源地耦合不足' },
  { name: '方案二', seq: ['S', 'S', 'G', 'P', 'S', 'S'], note: '4 信号层，GND/PWR 紧邻；表层信号隔离差' },
  { name: '方案三', seq: ['S', 'G', 'S', 'G', 'P', 'S'], note: '高速设计首选：每个信号层都与地层相邻' },
  { name: '方案四', seq: ['S', 'G', 'S', 'P', 'G', 'S'], note: '高速设计首选：顶底层信号质量一致' },
]

/** 官方四层板典型叠层。 */
export const FOUR_LAYER_PLANS = [
  { name: '四层标准', seq: ['S', 'G', 'P', 'S'], note: '信号-地-电源-信号，最常见' },
  { name: '四层双地', seq: ['S', 'G', 'S', 'G'], note: '双地平面，EMC 更优' },
]

const GND_NET = /^(GND|AGND|DGND|PGND|VSS)(?![A-Za-z])/i
const PWR_NET = /^(VCC|VDD|VBUS|VIN|VSYS|VBAT|PMID|\+?\d+V\d*)(?![A-Za-z])/i

/** 铜箔层 ID 兜底顺序（实测：1=TOP, 2=BOTTOM, 15=Inner1, 16=Inner2）。 */
const COPPER_ORDER = [1, 15, 16, 2]
/** 铜箔层的 layerType（用于从 LAYER 表识别）。 */
const COPPER_TYPES = /^(TOP|BOTTOM|INNER\d*|MID|SIGNAL|PLANE)$/i

/**
 * 从 LAYER 表读取**在用**的铜箔层（按物理顺序）。
 *
 * **实测纠正**：旧代码硬编码 `[1,15,16,2]`，但 USB 灯（2 层板）的层 15/16
 * 在 LAYER 表里是 `use:false` —— 硬编码会把未启用的层也算进去。
 * → 优先读 LAYER 的 `use:true`，读不到才回退硬编码。
 *
 * @param {Array} recs PCB 段记录
 * @returns {number[]} 铜箔层 ID（按物理顺序）
 */
export function copperLayersOf(recs) {
  const declared = []
  for (const r of recs) {
    if (r.type !== 'LAYER' || !r.body) continue
    if (r.body.use !== true) continue
    const t = String(r.body.layerType ?? '')
    if (!COPPER_TYPES.test(t)) continue
    const id = Number(r.body.layerId)
    if (Number.isFinite(id)) declared.push({ id, t })
  }
  if (declared.length === 0) return COPPER_ORDER
  // 物理顺序：TOP → INNER(按 id) → BOTTOM
  const rank = (t) => (t === 'TOP' ? 0 : t === 'BOTTOM' ? 2 : 1)
  declared.sort((a, b) => rank(a.t) - rank(b.t) || a.id - b.id)
  return declared.map((d) => d.id)
}

/**
 * 判定某层的类型。
 *
 * **实测纠正 1**：内层常「既有走线又有铺铜」（WORDO 4L 的层 15 有 194 条走线 + GND 平面）。
 * 这是正常的「带参考铺铜的信号层」，不能纯归为信号层而丢掉参考平面信息。
 *
 * **实测纠正 2（VIA 不按层过滤）**：过孔是**跨层**的，所以 VIA 记录没有层归属。
 * 旧代码把全部过孔计进每一层，导致 USB 灯（2 层板）的层 15/16 因 `vias=4` 被判成
 * `type:'M'`，2 层板被误判成 4 层并触发四层规则。
 * → VIA 改为全板一个计数，不参与按层分类。
 *
 * @param {Array} recs PCB 段记录
 * @param {number} layerId
 * @returns {{type:'G'|'P'|'S'|'M'|'E', hasRef:boolean, refNets:string[], lines:number, pours:string[], pads:number}}
 */
export function classifyLayer(recs, layerId) {
  let lines = 0
  let pads = 0
  const pours = []
  for (const r of recs) {
    if (r.type === 'LINE' && r.body && Number(r.body.layerId) === layerId) lines += 1
    else if (r.type === 'PAD' && r.body && Number(r.body.layerId) === layerId) pads += 1
    else if (r.type === 'POUR' && r.body && Number(r.body.layerId) === layerId) pours.push(String(r.body.netName ?? ''))
    // VIA 是跨层的，不按 layerId 过滤（见上方实测纠正 2）
  }
  const refNets = pours.filter((n) => GND_NET.test(n) || PWR_NET.test(n))
  const hasGnd = pours.some((n) => GND_NET.test(n))
  const hasPwr = pours.some((n) => PWR_NET.test(n))
  const hasRef = refNets.length > 0
  // 有走线 → 信号层（可能同时带参考铺铜）
  if (lines > 0) return { type: 'S', hasRef, refNets, lines, pours, pads, hasGnd, hasPwr }
  if (hasGnd && !hasPwr) return { type: 'G', hasRef: true, refNets, lines, pours, pads, hasGnd, hasPwr }
  if (hasPwr && !hasGnd) return { type: 'P', hasRef: true, refNets, lines, pours, pads, hasGnd, hasPwr }
  if (hasGnd && hasPwr) return { type: 'M', hasRef: true, refNets, lines, pours, pads, hasGnd, hasPwr }
  // 只有焊盘（如测试点、裸露铜）→ 混合层
  if (pads > 0) return { type: 'M', hasRef, refNets, lines, pours, pads, hasGnd, hasPwr }
  return { type: 'E', hasRef: false, refNets, lines, pours, pads, hasGnd, hasPwr }
}

/** 把层类型序列与官方方案比对，返回最相似的方案。 */
export function matchPlan(seq, plans) {
  let best = null
  let bestScore = -1
  for (const p of plans) {
    if (p.seq.length !== seq.length) continue
    let same = 0
    for (let i = 0; i < seq.length; i++) if (seq[i] === p.seq[i]) same += 1
    const score = same / seq.length
    if (score > bestScore) { bestScore = score; best = p }
  }
  return best === null ? null : { plan: best, score: Math.round(bestScore * 100) / 100 }
}

/** 走线主方向（H/V/混合）。 */
function dominantDirection(recs, layerId) {
  let h = 0
  let v = 0
  for (const r of recs) {
    if (r.type !== 'LINE' || !r.body || Number(r.body.layerId) !== layerId) continue
    const dx = Math.abs(Number(r.body.endX) - Number(r.body.startX))
    const dy = Math.abs(Number(r.body.endY) - Number(r.body.startY))
    if (dx > dy * 3) h += 1
    else if (dy > dx * 3) v += 1
  }
  const total = h + v
  if (total === 0) return '—'
  if (h / total > 0.7) return 'H'
  if (v / total > 0.7) return 'V'
  return 'HV'
}

export async function run(ctx = {}) {
  const cwd = ctx.cwd ?? process.cwd()
  const config = ctx.config ?? {}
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
    return { id: ID, title: TITLE, status: 'skip', summary: '没有 .epcb2（无法离线检查叠层质量）', findings: [], evidence: { otherPcbFiles,} }
  }

  const findings = []
  const results = []

  for (const f of files) {
    let recs
    try { recs = pcbRecords(parseFile(f.path)) } catch (error) {
      findings.push({ level: 'error', message: `${f.name}: 解析失败（${error?.message ?? error}）`, detail: f.name })
      continue
    }

    // 在用铜箔层（按物理顺序，优先读 LAYER 的 use:true）
    const layers = []
    for (const id of copperLayersOf(recs)) {
      const info = classifyLayer(recs, id)
      if (info.type === 'E') continue
      layers.push({ id, ...info, dir: dominantDirection(recs, id) })
    }
    if (layers.length < 2) {
      findings.push({ level: 'info', message: `${f.name}: 只有 ${layers.length} 个铜箔层，跳过叠层质量检查`, detail: f.name })
      continue
    }

    const seq = layers.map((l) => l.type)
    const desc = layers.map((l) => `${l.id}:${l.type}`).join(' ')
    results.push({ file: f.name, layers, seq, desc })

    // 原则 2：信号层直接相邻（两层都没有参考铺铜才算问题）
    for (let i = 0; i + 1 < layers.length; i++) {
      if (layers[i].type !== 'S' || layers[i + 1].type !== 'S') continue
      // 至少一层自带参考铺铜 → 已有屏蔽，风险降低
      const shielded = layers[i].hasRef || layers[i + 1].hasRef
      if (shielded) {
        findings.push({
          level: 'info',
          message: `信号层相邻：层 ${layers[i].id} 与层 ${layers[i + 1].id}，但至少一层自带参考铺铜（${[...layers[i].refNets, ...layers[i + 1].refNets].join('/')}）—— 已部分屏蔽`,
          detail: `${f.name} · 走线方向 ${layers[i].dir} / ${layers[i + 1].dir}`,
        })
        continue
      }
      findings.push({
        level: 'warn',
        message: `信号层直接相邻且都无参考铺铜：层 ${layers[i].id} 与层 ${layers[i + 1].id}（官方原则：尽可能避免两个信号层直接相邻，减少层间串扰）`,
        detail: `${f.name} · 两层走线方向 ${layers[i].dir} / ${layers[i + 1].dir}${layers[i].dir !== layers[i + 1].dir && layers[i].dir !== 'HV' && layers[i + 1].dir !== 'HV' ? '（已正交，缓解）' : '（建议正交布线）'}`,
      })
    }

    // 原则 3：信号层无相邻参考平面（自身铺铜或相邻层是平面都算有参考）
    for (let i = 0; i < layers.length; i++) {
      const l = layers[i]
      if (l.type !== 'S' && l.type !== 'M') continue
      if (l.hasRef) continue // 自身带参考铺铜
      const prev = i > 0 ? layers[i - 1] : null
      const next = i + 1 < layers.length ? layers[i + 1] : null
      const hasRef = (prev !== null && (prev.type === 'G' || prev.type === 'P' || prev.type === 'M' || prev.hasRef))
        || (next !== null && (next.type === 'G' || next.type === 'P' || next.type === 'M' || next.hasRef))
      if (!hasRef) {
        findings.push({
          level: 'warn',
          message: `信号层 ${l.id} 没有相邻参考平面（官方原则：所有信号层尽可能与地平面相邻，确保回流路径连续）`,
          detail: f.name,
        })
      }
    }

    // 原则 1：顶层/底层下方无参考平面（4 层及以上才判）
    //
    // **实测纠正**：官方「四层标准」方案是 S-G-P-S —— 底层上方是**电源平面**，
    // 这完全符合官方方案，不能因为「不是地平面」就判 warn。
    // 官方原则是「优先地平面」，但电源平面同样是有效参考平面（回流路径连续）。
    // 只有「下方完全没有参考平面」才判 warn。
    if (layers.length >= 4) {
      const top = layers[0]
      const second = layers[1]
      const secondHasRef = second.type === 'G' || second.type === 'P' || second.type === 'M' || second.hasRef
      if ((top.type === 'S' || top.type === 'M') && !secondHasRef && !top.hasRef) {
        findings.push({
          level: 'warn',
          message: `顶层下方（层 ${second.id}）没有参考平面（官方原则：元器件面下方优先设置完整地平面）`,
          detail: `${f.name} · 层 ${second.id} 类型 ${second.type}`,
        })
      }
      const bottom = layers[layers.length - 1]
      const beforeBottom = layers[layers.length - 2]
      const beforeHasRef = beforeBottom.type === 'G' || beforeBottom.type === 'P' || beforeBottom.type === 'M' || beforeBottom.hasRef
      if ((bottom.type === 'S' || bottom.type === 'M') && !beforeHasRef && !bottom.hasRef) {
        findings.push({
          level: 'warn',
          message: `底层上方（层 ${beforeBottom.id}）没有参考平面（官方原则：焊接面下方优先设置完整地平面）`,
          detail: `${f.name} · 层 ${beforeBottom.id} 类型 ${beforeBottom.type}`,
        })
      }
      // 底层参考是电源平面（不是地）→ 只给 info（官方四层标准方案就是这样）
      if ((bottom.type === 'S' || bottom.type === 'M') && beforeBottom.type === 'P') {
        findings.push({
          level: 'info',
          message: `底层参考平面是电源层 ${beforeBottom.id}（官方「四层标准」方案 S-G-P-S 即如此；高频信号建议参考地平面）`,
          detail: f.name,
        })
      }
    }

    // 与官方方案比对
    const plans = layers.length === 6 ? SIX_LAYER_PLANS : layers.length === 4 ? FOUR_LAYER_PLANS : []
    const m = matchPlan(seq, plans)
    if (m !== null) {
      findings.push({
        level: 'info',
        message: `叠层 ${seq.join('-')} 与官方「${m.plan.name}」相似度 ${Math.round(m.score * 100)}%${m.plan.note ? `（${m.plan.note}）` : ''}`,
        detail: `${f.name} · ${desc}`,
      })
    }
  }

  const warns = findings.filter((x) => x.level === 'warn').length
  const first = results[0]
  return {
    id: ID,
    title: TITLE,
    status: 'pass', // 叠层质量是设计建议，不阻断
    summary: first === undefined
      ? '没有可分析的叠层'
      : `${first.seq.join('-')}（${first.desc}）${warns > 0 ? ` · ${warns} 条叠层建议` : ''}`,
    findings,
    evidence: {
      files: results.map((r) => ({ file: r.file, otherPcbFiles, seq: r.seq, desc: r.desc, layers: r.layers })),
      sixLayerPlans: SIX_LAYER_PLANS,
      fourLayerPlans: FOUR_LAYER_PLANS,
      config,
    },
  }
}
