/**
 * 交付包对比：两个版本之间到底改了什么。
 *
 * 真实需求：改板后重新交付，需要回答「这次改了什么、会不会影响制造」。
 * 逐文件哈希对比 + 语义层差异（网络/器件/孔/尺寸）。
 */
import { createHash } from 'node:crypto'
import { readFileSync, statSync } from 'node:fs'
import { extname, basename } from 'node:path'
import { scanFiles } from '../checks/deliverable.js'
import { parseExcellon, coordSet } from '../format/excellon.js'
import { parsePcbInfo } from '../format/pcbinfo.js'
import { parseProtelNetlist, parseNetlistAuto } from '../format/netlist.js'
import { readTable } from '../format/table.js'
import { pickColumns } from '../checks/bom.js'

function sha(path) {
  try { return createHash('sha256').update(readFileSync(path)).digest('hex') } catch { return null }
}
function size(path) {
  try { return statSync(path).size } catch { return 0 }
}

const SEMANTIC_EXT = new Set(['.drl', '.txt', '.net', '.csv', '.xlsx'])

/**
 * 文件级对比。
 * @param {string} dirA
 * @param {string} dirB
 */
export function diffFiles(dirA, dirB) {
  const a = new Map()
  const b = new Map()
  for (const f of scanFiles(dirA, 0, [], { expandZips: false })) a.set(f.name.toLowerCase(), f)
  for (const f of scanFiles(dirB, 0, [], { expandZips: false })) b.set(f.name.toLowerCase(), f)

  const onlyA = []
  const onlyB = []
  const changed = []
  const same = []
  for (const [key, fa] of a) {
    const fb = b.get(key)
    if (fb === undefined) { onlyA.push({ name: fa.name, size: fa.size }); continue }
    const ha = sha(fa.path)
    const hb = sha(fb.path)
    if (ha !== hb) changed.push({ name: fa.name, sizeA: fa.size, sizeB: fb.size, shaA: ha?.slice(0, 12) ?? '', shaB: hb?.slice(0, 12) ?? '' })
    else same.push(fa.name)
  }
  for (const [key, fb] of b) if (!a.has(key)) onlyB.push({ name: fb.name, size: fb.size })
  return { onlyA, onlyB, changed, same }
}

/** 钻孔对比：孔数、唯一坐标、交集。 */
export function diffDrill(dirA, dirB) {
  const pick = (dir) => scanFiles(dir).filter((f) => extname(f.name).toLowerCase() === '.drl')
  const parse = (dir) => {
    const out = []
    for (const f of pick(dir)) {
      try { out.push({ name: f.name, ex: parseExcellon(readFileSync(f.path, 'utf8')) }) } catch { /* ignore */ }
    }
    return out
  }
  const A = parse(dirA)
  const B = parse(dirB)
  const all = (list) => {
    const holes = []
    for (const x of list) holes.push(...x.ex.holes)
    return holes
  }
  const ha = all(A)
  const hb = all(B)
  const sa = coordSet(ha)
  const sb = coordSet(hb)
  const added = [...sb].filter((k) => !sa.has(k))
  const removed = [...sa].filter((k) => !sb.has(k))
  return {
    filesA: A.map((x) => `${x.name}:${x.ex.holes.length}`),
    filesB: B.map((x) => `${x.name}:${x.ex.holes.length}`),
    holesA: ha.length, holesB: hb.length,
    uniqueA: sa.size, uniqueB: sb.size,
    added: added.length, removed: removed.length,
    addedSample: added.slice(0, 8), removedSample: removed.slice(0, 8),
  }
}

/** PCBInfo 对比：尺寸、层数、元件/焊盘/孔/网络数。 */
export function diffPcbInfo(dirA, dirB) {
  const pick = (dir) => scanFiles(dir).find((f) => /pcb_?info/i.test(f.name))
  const fa = pick(dirA)
  const fb = pick(dirB)
  if (fa === undefined || fb === undefined) return { available: false }
  let a
  let b
  try {
    a = parsePcbInfo(readFileSync(fa.path, 'utf8'))
    b = parsePcbInfo(readFileSync(fb.path, 'utf8'))
  } catch { return { available: false } }
  // parsePcbInfo 的实际字段名（实测）
  const keys = ['widthMm', 'heightMm', 'totalLayers', 'copperLayers', 'components', 'pads', 'drillPth', 'drillNpth', 'nets', 'vias', 'pours', 'slots']
  const fields = {}
  for (const k of keys) {
    const va = a[k] ?? null
    const vb = b[k] ?? null
    fields[k] = { a: va, b: vb, changed: va !== vb }
  }
  return { available: true, fileA: fa.name, fileB: fb.name, fields }
}

/** 网表对比：网络集合与连接差异。 */
export function diffNetlist(dirA, dirB) {
  const pick = (dir) => scanFiles(dir).find((f) => extname(f.name).toLowerCase() === '.net')
  const fa = pick(dirA)
  const fb = pick(dirB)
  if (fa === undefined || fb === undefined) return { available: false }
  let a
  let b
  try {
    a = parseNetlistAuto(readFileSync(fa.path, 'utf8'))
    b = parseNetlistAuto(readFileSync(fb.path, 'utf8'))
  } catch { return { available: false } }
  const toMap = (nets) => new Map(nets.map((n) => [n.net, n.pins.map((p) => `${p.ref}-${p.pin}`).sort().join(',')]))
  const ma = toMap(a.nets)
  const mb = toMap(b.nets)
  const addedNets = [...mb.keys()].filter((k) => !ma.has(k))
  const removedNets = [...ma.keys()].filter((k) => !mb.has(k))
  const rewired = [...mb.keys()].filter((k) => ma.has(k) && ma.get(k) !== mb.get(k))
  return {
    available: true, formatA: a.format, formatB: b.format,
    netsA: ma.size, netsB: mb.size,
    addedNets, removedNets, rewired,
  }
}

/** BOM 对比：位号增删与器件变更。 */
export function diffBom(dirA, dirB) {
  const pick = (dir) => scanFiles(dir).find((f) => /bom/i.test(f.name) && ['.xlsx', '.csv', '.tsv'].includes(extname(f.name).toLowerCase()))
  const fa = pick(dirA)
  const fb = pick(dirB)
  if (fa === undefined || fb === undefined) return { available: false }
  let ta
  let tb
  try { ta = readTable(fa.path); tb = readTable(fb.path) } catch { return { available: false } }
  const ca = pickColumns(ta.headers)
  const cb = pickColumns(tb.headers)
  if (ca.designator === null || cb.designator === null) return { available: false }
  const toMap = (t, cols) => {
    const m = new Map()
    for (const row of t.rows) {
      const refs = String(row[cols.designator] ?? '').split(/[,，;；\s]+/).filter(Boolean)
      const mpn = cols.manufacturerPart === null ? '' : String(row[cols.manufacturerPart] ?? '').trim()
      const lcsc = cols.supplierPart === null ? '' : String(row[cols.supplierPart] ?? '').trim()
      for (const r of refs) m.set(r.toUpperCase(), { mpn, lcsc })
    }
    return m
  }
  const ma = toMap(ta, ca)
  const mb = toMap(tb, cb)
  const added = [...mb.keys()].filter((k) => !ma.has(k))
  const removed = [...ma.keys()].filter((k) => !mb.has(k))
  // 「换料」只认 MPN 变了；仅立创编号变（同一 MPN 换供应商）单独统计
  const mpnChanged = [...mb.keys()].filter((k) => ma.has(k) && ma.get(k).mpn !== mb.get(k).mpn)
  const lcscOnly = [...mb.keys()].filter((k) => ma.has(k) && ma.get(k).mpn === mb.get(k).mpn && ma.get(k).lcsc !== mb.get(k).lcsc)
  return {
    available: true, fileA: fa.name, fileB: fb.name,
    refsA: ma.size, refsB: mb.size, added, removed,
    changed: mpnChanged.map((k) => ({ ref: k, from: ma.get(k), to: mb.get(k) })),
    lcscOnly: lcscOnly.map((k) => ({ ref: k, from: ma.get(k).lcsc, to: mb.get(k).lcsc })),
  }
}

/**
 * 完整对比。
 * @param {string} dirA 旧版
 * @param {string} dirB 新版
 */
export function diffPackages(dirA, dirB) {
  const files = diffFiles(dirA, dirB)
  const drill = diffDrill(dirA, dirB)
  const pcbInfo = diffPcbInfo(dirA, dirB)
  const netlist = diffNetlist(dirA, dirB)
  const bom = diffBom(dirA, dirB)

  // 风险评估：哪些改动需要重新确认
  const risks = []
  if (pcbInfo.available && (pcbInfo.fields.widthMm?.changed || pcbInfo.fields.heightMm?.changed)) {
    risks.push({ level: 'high', message: '板框尺寸变了 —— 需重新确认外壳/装配' })
  }
  if (pcbInfo.available && pcbInfo.fields.copperLayers?.changed) risks.push({ level: 'high', message: '铜箔层数变了 —— 需重新报价与工艺确认' })
  if (netlist.available && (netlist.addedNets.length > 0 || netlist.removedNets.length > 0 || netlist.rewired.length > 0)) {
    risks.push({ level: 'high', message: `网表变化：新增 ${netlist.addedNets.length} / 删除 ${netlist.removedNets.length} / 改线 ${netlist.rewired.length} —— 需重新跑 ERC 与 DRC` })
  }
  if (bom.available && (bom.added.length > 0 || bom.removed.length > 0 || bom.changed.length > 0)) {
    risks.push({ level: 'medium', message: `BOM 变化：新增 ${bom.added.length} / 删除 ${bom.removed.length} / 换料 ${bom.changed.length} —— 需重新核对采购与贴片` })
  } else if (bom.available && bom.lcscOnly.length > 0) {
    risks.push({ level: 'low', message: `BOM 有 ${bom.lcscOnly.length} 个位号换了立创编号（MPN 未变）—— 需确认供应商/库存` })
  }
  if (drill.added > 0 || drill.removed > 0) {
    risks.push({ level: 'medium', message: `钻孔变化：新增 ${drill.added} / 删除 ${drill.removed} —— 需确认孔位与板框关系` })
  }
  const gerberChanged = files.changed.filter((f) => /\.(gtl|gbl|g\d+|gko|gts|gbs|gtp|gbp)$/i.test(f.name))
  if (gerberChanged.length > 0) risks.push({ level: 'high', message: `Gerber 铜层/板框变化 ${gerberChanged.length} 个 —— 需重新确认层叠与阻抗` })

  return { files, drill, pcbInfo, netlist, bom, risks }
}

/** 文本渲染。 */
export function renderDiffText(d, labelA = 'A', labelB = 'B') {
  const lines = []
  lines.push('')
  lines.push(`  lceda-forge · 交付对比  ${labelA} → ${labelB}`)
  lines.push('  ────────────────────────────────────────────────────────')
  lines.push(`  文件：相同 ${d.files.same.length} · 变化 ${d.files.changed.length} · 仅 ${labelA} ${d.files.onlyA.length} · 仅 ${labelB} ${d.files.onlyB.length}`)
  for (const f of d.files.changed.slice(0, 8)) lines.push(`      ~ ${f.name}  ${f.shaA} → ${f.shaB}`)
  for (const f of d.files.onlyA.slice(0, 5)) lines.push(`      - ${f.name}（仅 ${labelA}）`)
  for (const f of d.files.onlyB.slice(0, 5)) lines.push(`      + ${f.name}（仅 ${labelB}）`)
  lines.push(`  钻孔：${d.drill.holesA} → ${d.drill.holesB}（唯一 ${d.drill.uniqueA} → ${d.drill.uniqueB}；+${d.drill.added} / -${d.drill.removed}）`)
  if (d.pcbInfo.available) {
    const changed = Object.entries(d.pcbInfo.fields).filter(([, v]) => v.changed)
    lines.push(`  板信息：${changed.length === 0 ? '无变化' : changed.map(([k, v]) => `${k} ${v.a}→${v.b}`).join(' · ')}`)
  }
  if (d.netlist.available) {
    lines.push(`  网表：${d.netlist.netsA} → ${d.netlist.netsB} 网络（+${d.netlist.addedNets.length} / -${d.netlist.removedNets.length} / 改线 ${d.netlist.rewired.length}）`)
  }
  if (d.bom.available) {
    lines.push(`  BOM：${d.bom.refsA} → ${d.bom.refsB} 位号（+${d.bom.added.length} / -${d.bom.removed.length} / 换料 ${d.bom.changed.length} / 仅换立创编号 ${d.bom.lcscOnly.length}）`)
    for (const c of d.bom.changed.slice(0, 5)) lines.push(`      ~ ${c.ref}：${c.from.mpn || c.from.lcsc} → ${c.to.mpn || c.to.lcsc}`)
    for (const c of d.bom.lcscOnly.slice(0, 3)) lines.push(`      · ${c.ref}：${c.from} → ${c.to}（MPN 未变）`)
  }
  lines.push('  ────────────────────────────────────────────────────────')
  if (d.risks.length === 0) {
    lines.push('  风险：无（可视为同一版）')
  } else {
    lines.push(`  风险 ${d.risks.length} 项：`)
    for (const r of d.risks) lines.push(`      ${r.level === 'high' ? '✘' : '⚠'} [${r.level}] ${r.message}`)
  }
  return lines.join('\n') + '\n'
}
