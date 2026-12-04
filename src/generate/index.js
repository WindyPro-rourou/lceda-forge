/**
 * 电路描述（netlist IR）→ 嘉立创 EDA 原理图。
 *
 * 定位：把「中文需求 → 电路」这一环做成**确定性、可验证**的管道，
 * 而不是让模型直接吐坐标（那是 JCL-EDA 走过的弯路：元件重叠、导线不落盘）。
 *
 * 三层设计：
 *   1. **IR**（`Circuit`）：器件 + 引脚连接 + 网络名，与坐标无关
 *   2. **布局器**（`place`）：栅格化自动摆放，带碰撞检测（用 courtyard 的同一套 bbox）
 *   3. **写入器**（`emit`）：优先走 **Source API**（实测 4.1.97 可用，持久），
 *      退化到旧图元 API（导线不落盘，只放器件）
 *
 * 关键约束（来自真实踩坑）：
 *   - 旧 `sch_PrimitiveWire.create` 返回成功但**不落盘** → 必须用 Source API
 *   - 坐标单位 10mil，A4 ≈ 1170×825，原点左下、Y 向上
 *   - 引脚坐标必须从 `sch_SourcePin.getGeometry` 读，不能算
 *   - 每次写操作后要 `waitForPersistReady`（新版）才能保证落盘
 */
import { toBoard } from '../format/footprint.js'

/** 图纸尺寸（10mil 单位）。 */
export const PAGE = { width: 1170, height: 825, margin: 80, grid: 100 }

/**
 * 规范化电路 IR。
 *
 * ```js
 * {
 *   name: 'LED 闪烁',
 *   parts: [{ ref: 'R1', lib: 'R0603', value: '1k', pins: { '1': 'VCC', '2': 'LED_A' } }],
 *   nets:  { VCC: ['R1-1'], LED_A: ['R1-2', 'D1-1'], GND: ['D1-2'] },
 *   flags: { VCC: 'power', GND: 'ground' },
 * }
 * ```
 *
 * @param {object} raw
 */
export function normalizeCircuit(raw) {
  if (raw === null || typeof raw !== 'object') throw new Error('电路描述必须是对象')
  const parts = Array.isArray(raw.parts) ? raw.parts : []
  if (parts.length === 0) throw new Error('电路至少要有一个器件')
  const seen = new Set()
  const normParts = parts.map((p, i) => {
    const ref = String(p?.ref ?? `U${i + 1}`).trim()
    if (ref === '') throw new Error(`第 ${i + 1} 个器件缺位号`)
    if (seen.has(ref)) throw new Error(`位号重复：${ref}`)
    seen.add(ref)
    const lib = String(p?.lib ?? p?.library ?? p?.footprint ?? '').trim()
    if (lib === '') throw new Error(`${ref} 缺库名（lib / footprint）`)
    const pins = {}
    for (const [k, v] of Object.entries(p?.pins ?? {})) pins[String(k)] = String(v)
    return { ref, lib, value: String(p?.value ?? ''), pins }
  })

  // 由 pins 反推 nets（如果没显式给）
  let nets = raw.nets
  if (nets === undefined || nets === null) {
    nets = {}
    for (const p of normParts) {
      for (const [pin, net] of Object.entries(p.pins)) {
        if (net === '') continue
        if (!nets[net]) nets[net] = []
        nets[net].push(`${p.ref}-${pin}`)
      }
    }
  }
  const normNets = {}
  for (const [net, pins] of Object.entries(nets)) {
    const list = (Array.isArray(pins) ? pins : [pins]).map(String).filter(Boolean)
    if (list.length > 0) normNets[String(net)] = list
  }

  return {
    name: String(raw.name ?? '未命名电路'),
    parts: normParts,
    nets: normNets,
    flags: raw.flags ?? {},
    notes: String(raw.notes ?? ''),
  }
}

/**
 * 校验电路 IR 的自洽性（不需要 EDA）。
 * @returns {{ok:boolean, errors:string[], warnings:string[]}}
 */
export function validateCircuit(circuit) {
  const errors = []
  const warnings = []
  const pinSet = new Set()
  for (const p of circuit.parts) for (const pin of Object.keys(p.pins)) pinSet.add(`${p.ref}-${pin}`)

  // nets 里引用的引脚必须存在
  for (const [net, pins] of Object.entries(circuit.nets)) {
    for (const pin of pins) {
      if (!pinSet.has(pin)) errors.push(`网络 ${net} 引用了不存在的引脚 ${pin}`)
    }
    if (pins.length === 1) warnings.push(`网络 ${net} 只有一个引脚（${pins[0]}），会是悬空网络`)
  }
  // pins 里的网络必须在 nets 里
  for (const p of circuit.parts) {
    for (const [pin, net] of Object.entries(p.pins)) {
      if (net === '') { warnings.push(`${p.ref}-${pin} 未接网络`); continue }
      const list = circuit.nets[net] ?? []
      if (!list.includes(`${p.ref}-${pin}`)) errors.push(`${p.ref}-${pin} 声明在网络 ${net}，但 nets.${net} 里没有它`)
    }
  }
  // 电源/地必须有标志
  for (const net of Object.keys(circuit.nets)) {
    if (/^(VCC|VDD|VBUS|VIN|\+?\d+V\d*)$/i.test(net) && circuit.flags?.[net] === undefined) {
      warnings.push(`网络 ${net} 看起来是电源，但 flags 里没标 power`)
    }
    if (/^(GND|VSS|AGND|DGND|PGND)$/i.test(net) && circuit.flags?.[net] === undefined) {
      warnings.push(`网络 ${net} 看起来是地，但 flags 里没标 ground`)
    }
  }
  return { ok: errors.length === 0, errors, warnings }
}

/**
 * 栅格化自动布局：按连接关系把器件摆到不重叠的位置。
 *
 * 策略（刻意简单、确定性、可复现）：
 *  1. 按连接度排序：连得多的放前面（靠近电源/地）
 *  2. 用栅格逐行摆放，已占位置不重复放
 *  3. **自动缩放**：器件太多时缩小单元格，保证全部落在图框内
 *
 * @param {object} circuit
 * @param {object} opts { cellW, cellH, cols, startX, startY, autoFit }
 * @returns {Array<{ref:string, x:number, y:number, w:number, h:number}>}
 */
export function placeCircuit(circuit, opts = {}) {
  const autoFit = opts.autoFit !== false
  const usableW = PAGE.width - PAGE.margin * 2
  const usableH = PAGE.height - PAGE.margin * 2
  const n = circuit.parts.length

  // 默认单元格；器件多时自动缩小
  let cellW = Number(opts.cellW ?? 250)
  let cellH = Number(opts.cellH ?? 200)
  if (autoFit) {
    // 需要多少行才能放下
    let cols = Math.max(1, Math.floor(usableW / cellW))
    let rows = Math.ceil(n / cols)
    while ((rows * cellH > usableH || cols * cellW > usableW) && cellW > 60 && cellH > 60) {
      cellW = Math.floor(cellW * 0.9)
      cellH = Math.floor(cellH * 0.9)
      cols = Math.max(1, Math.floor(usableW / cellW))
      rows = Math.ceil(n / cols)
    }
  }
  const cols = Number(opts.cols ?? Math.max(1, Math.floor(usableW / cellW)))
  const startX = Number(opts.startX ?? PAGE.margin)
  const startY = Number(opts.startY ?? PAGE.height - PAGE.margin - cellH)

  // 按连接度排序：连得多的放前面（靠近电源/地）
  const degree = new Map()
  for (const p of circuit.parts) degree.set(p.ref, 0)
  for (const pins of Object.values(circuit.nets)) {
    for (const pin of pins) {
      const ref = pin.split('-')[0]
      degree.set(ref, (degree.get(ref) ?? 0) + 1)
    }
  }
  const ordered = [...circuit.parts].sort((a, b) => (degree.get(b.ref) ?? 0) - (degree.get(a.ref) ?? 0) || a.ref.localeCompare(b.ref))

  const placed = []
  const occupied = new Set()
  let row = 0
  let col = 0
  for (const p of ordered) {
    while (occupied.has(`${row}:${col}`)) {
      col += 1
      if (col >= cols) { col = 0; row += 1 }
    }
    occupied.add(`${row}:${col}`)
    placed.push({
      ref: p.ref,
      x: startX + col * cellW,
      y: startY - row * cellH,
      w: cellW - 20,
      h: cellH - 20,
    })
    col += 1
    if (col >= cols) { col = 0; row += 1 }
  }
  return placed
}

/** 检查摆放是否越界或重叠（纯计算）。 */
export function checkPlacement(placed) {
  const errors = []
  for (const p of placed) {
    if (p.x < PAGE.margin || p.y < PAGE.margin) errors.push(`${p.ref} 超出图框左/下边界（${p.x},${p.y}）`)
    if (p.x + p.w > PAGE.width - PAGE.margin) errors.push(`${p.ref} 超出图框右边界（${p.x + p.w} > ${PAGE.width - PAGE.margin}）`)
    if (p.y + p.h > PAGE.height - PAGE.margin) errors.push(`${p.ref} 超出图框上边界（${p.y + p.h} > ${PAGE.height - PAGE.margin}）`)
  }
  for (let i = 0; i < placed.length; i++) {
    for (let j = i + 1; j < placed.length; j++) {
      const a = placed[i]
      const b = placed[j]
      const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)
      const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)
      if (ox > 0 && oy > 0) errors.push(`${a.ref} 与 ${b.ref} 重叠（${ox}×${oy}）`)
    }
  }
  return { ok: errors.length === 0, errors }
}

/**
 * 生成「放器件」的官方 API 代码（Source API 优先）。
 *
 * 返回的是**代码字符串**，由连接器执行；这样可以先在本地 dry-run 检查，
 * 再真正写入画板。
 *
 * @param {object} circuit
 * @param {Array} placed
 * @param {object} opts { useSource: boolean }
 */
export function emitPlaceCode(circuit, placed, { useSource = true } = {}) {
  const byRef = new Map(placed.map((p) => [p.ref, p]))
  const items = circuit.parts.map((p) => {
    const pos = byRef.get(p.ref)
    return { ref: p.ref, lib: p.lib, value: p.value, x: pos?.x ?? PAGE.margin, y: pos?.y ?? PAGE.margin }
  })
  const ns = useSource ? 'sch_SourcePrimitiveComponent' : 'sch_PrimitiveComponent'
  return `return await (async () => {
  const items = ${JSON.stringify(items)};
  const out = { placed: [], failed: [], api: '${ns}' };
  for (const it of items) {
    try {
      const search = await eda.lib_Device.search(it.lib);
      const first = Array.isArray(search) ? search[0] : null;
      if (!first) { out.failed.push({ ref: it.ref, reason: '库搜索无结果：' + it.lib }); continue; }
      const r = await eda.${ns}.add(first, it.x, it.y);
      out.placed.push({ ref: it.ref, lib: it.lib, x: it.x, y: it.y, ok: r === true || (r && r.ok !== false) });
    } catch (e) {
      out.failed.push({ ref: it.ref, reason: String(e && e.message || e).slice(0, 120) });
    }
  }
  return out;
})();`
}

/**
 * 生成「连线」的官方 API 代码。
 *
 * 关键：必须用 `sch_SourcePrimitiveWire.add`（旧 API 的导线不落盘）。
 * 引脚坐标从 `sch_SourcePin.getGeometry` 读，不自己算。
 *
 * @param {object} circuit
 */
export function emitWireCode(circuit) {
  return `return await (async () => {
  const nets = ${JSON.stringify(circuit.nets)};
  const out = { wires: [], failed: [], skipped: [] };
  for (const [net, pins] of Object.entries(nets)) {
    if (pins.length < 2) { out.skipped.push({ net, reason: '少于 2 个引脚' }); continue; }
    const pts = [];
    for (const pin of pins) {
      const [ref, num] = pin.split('-');
      try {
        const g = await eda.sch_SourcePin.getGeometry(ref, num);
        if (g && Number.isFinite(g.x) && Number.isFinite(g.y)) pts.push({ pin, x: g.x, y: g.y });
        else out.failed.push({ pin, reason: 'getGeometry 未返回坐标' });
      } catch (e) { out.failed.push({ pin, reason: String(e && e.message || e).slice(0, 100) }); }
    }
    // 相邻两点连一条 L 形线（先横后竖）
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i], b = pts[i + 1];
      try {
        const r = await eda.sch_SourcePrimitiveWire.add([[a.x, a.y], [b.x, a.y], [b.x, b.y]], net);
        out.wires.push({ net, from: a.pin, to: b.pin, ok: r === true || (r && r.ok !== false) });
      } catch (e) { out.failed.push({ net, from: a.pin, to: b.pin, reason: String(e && e.message || e).slice(0, 100) }); }
    }
  }
  return out;
})();`
}

/** 生成「放电源/地标志」的代码。 */
export function emitFlagCode(circuit) {
  const flags = []
  for (const [net, kind] of Object.entries(circuit.flags ?? {})) {
    const type = kind === 'ground' ? 'Ground' : kind === 'analog-ground' ? 'AnalogGround' : kind === 'protect-ground' ? 'ProtectGround' : 'Power'
    flags.push({ net, type })
  }
  if (flags.length === 0) return 'return { flags: [], skipped: true };'
  return `return await (async () => {
  const flags = ${JSON.stringify(flags)};
  const out = { flags: [], failed: [] };
  for (const f of flags) {
    try {
      const r = await eda.sch_PrimitiveNetFlag.create(f.net, f.type);
      out.flags.push({ net: f.net, type: f.type, ok: r === true || (r && r.ok !== false) });
    } catch (e) { out.failed.push({ net: f.net, reason: String(e && e.message || e).slice(0, 100) }); }
  }
  return out;
})();`
}

/**
 * 完整生成方案（不接触 EDA）：IR → 布局 → 代码。
 * @param {object} raw 电路描述
 * @param {object} opts
 */
export function planSchematic(raw, opts = {}) {
  const circuit = normalizeCircuit(raw)
  const v = validateCircuit(circuit)
  const placed = placeCircuit(circuit, opts)
  const placement = checkPlacement(placed)
  return {
    circuit,
    validation: v,
    placement,
    placed,
    code: {
      place: emitPlaceCode(circuit, placed, { useSource: opts.useSource !== false }),
      wire: emitWireCode(circuit),
      flags: emitFlagCode(circuit),
    },
    /** 全部前置校验通过才建议真正写入画板 */
    ready: v.ok && placement.ok,
    blockers: [...v.errors, ...placement.errors],
  }
}
