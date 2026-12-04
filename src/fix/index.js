/**
 * 自动修复：把检查器发现的问题真正修掉。
 *
 * 设计原则：
 *  1. **永不原地破坏** —— 默认写到 `<dir>/.lceda-forge-fixed/`，要覆盖必须显式 `--in-place`
 *  2. **先看后做** —— `--dry-run` 打印将要做的改动
 *  3. **只修能确定修对的** —— 需要人工判断的（尺寸不一致、ERC）只给建议
 *
 * 每条 fixer 返回 `{ id, title, applied, changes: [...], skipped: [...], output: [...] }`
 */
import { copyFileSync, mkdirSync, readFileSync, writeFileSync, existsSync, renameSync } from 'node:fs'
import { basename, join, extname } from 'node:path'
import { parseExcellon, coordSet } from '../format/excellon.js'
import { readTable } from '../format/table.js'
import { pickColumns } from '../checks/bom.js'
import { normalizePart } from '../checks/bom-pnp.js'
import { scanFiles } from '../checks/deliverable.js'

/** 修复产物目录名。 */
export const OUT_DIR = '.lceda-forge-fixed'

function ensureDir(dir) {
  mkdirSync(dir, { recursive: true })
  return dir
}

/** 把相对路径映射到输出目录（保留文件名）。 */
function outPath(outDir, name) {
  return join(outDir, name)
}

/**
 * 修复产物与原文件的对应关系：`{ 修复产物名: [被取代的原文件名…] }`
 *
 * 规则：产物名去掉 `_MERGED`/`_FIXED` 后缀得到主体；同主体的所有扩展名变体都算被取代。
 * 另外，drill-dedup 会把**所有** .DRL 合并进一个产物，所以其它 .DRL 也被取代。
 *
 * @param {Array} fixes runFixes 的结果
 * @returns {Map<string, string[]>}
 */
export function supersededMap(fixes) {
  const map = new Map()
  // 鲁棒性：fixes 可能为 undefined / null / 非数组（外部直接调用时）
  if (!Array.isArray(fixes)) return map
  for (const f of fixes) {
    if (!f || f.applied !== true) continue
    const names = []
    for (const o of f.output ?? []) {
      const stem = basename(o, extname(o))
      const base = stem.replace(/_(MERGED|FIXED)$/i, '')
      const ext = extname(o)
      for (const e of new Set([ext, '.xlsx', '.csv', '.txt', '.tsv'])) names.push(`${base}${e}`.toLowerCase())
    }
    // drill-dedup 的产物取代**所有** .DRL（它把所有 PTH 文件合并了）
    if (f.id === 'drill-dedup') {
      for (const n of f.supersededAll ?? []) names.push(String(n).toLowerCase())
    }
    const first = f.output?.[0]
    if (first !== undefined) map.set(basename(first), names)
  }
  return map
}

/** 所有被取代的原文件名（小写）。 */
export function supersededNames(fixes) {
  const out = new Set()
  for (const list of supersededMap(fixes).values()) for (const n of list) out.add(n)
  return out
}

/* ───────────────────────── drill-dedup ───────────────────────── */

/**
 * 修复重复钻孔：把所有 PTH 钻孔文件合并成一个，坐标去重。
 *
 * 为什么这样修：板厂按文件逐个钻，同一坐标出现在两个文件里就会钻两次。
 * 合并去重后只剩一个文件，物理上不可能再重复。
 *
 * @param {object} opts { dir, outDir, dryRun }
 */
export function fixDrillDedup({ dir, outDir, dryRun = false }) {
  const all = scanFiles(dir).filter((f) => extname(f.name).toLowerCase() === '.drl')
  // 已经在 ZIP 里的 DRL：合并产物要与它们在同一个 ZIP 里，否则复检会同时看到两份
  const inZip = all.filter((f) => f.fromZip !== null)
  const files = all.filter((f) => f.fromZip === null)
  const changes = []
  const skipped = []
  if (all.length < 2) {
    return { id: 'drill-dedup', title: '重复钻孔合并去重', applied: false, changes, skipped: ['没有两个以上 .DRL 文件'], output: [] }
  }

  const parsed = []
  for (const f of all) {
    try { parsed.push({ file: f, ex: parseExcellon(readFileSync(f.path, 'utf8')) }) } catch (error) {
      skipped.push(`${f.name} 解析失败：${error?.message ?? error}`)
    }
  }
  if (parsed.length < 2) {
    return { id: 'drill-dedup', title: '重复钻孔合并去重', applied: false, changes, skipped, output: [] }
  }

  // 找出有重叠的那一对（与检查器一致）
  let dupPair = null
  let dupCount = 0
  for (let i = 0; i < parsed.length; i++) {
    for (let j = i + 1; j < parsed.length; j++) {
      const a = coordSet(parsed[i].ex.holes)
      const b = coordSet(parsed[j].ex.holes)
      let n = 0
      for (const k of a) if (b.has(k)) n += 1
      if (n > dupCount) { dupCount = n; dupPair = [parsed[i], parsed[j]] }
    }
  }
  if (dupPair === null || dupCount === 0) {
    return { id: 'drill-dedup', title: '重复钻孔合并去重', applied: false, changes, skipped: ['没有发现重复坐标'], output: [] }
  }

  // 合并：以第一个文件为基底，把第二个文件里**不重复**的孔补进去
  // 同时去掉基底文件**内部**的重复（真实：Drill_PTH_Through.DRL 160 孔 / 159 唯一）
  const [base, other] = dupPair
  const seen = new Set()
  const baseHoles = []
  let intraRemoved = 0
  for (const h of base.ex.holes) {
    const k = `${h.x},${h.y}`
    if (seen.has(k)) { intraRemoved += 1; continue }
    seen.add(k)
    baseHoles.push(h)
  }
  const extra = other.ex.holes.filter((h) => !seen.has(`${h.x},${h.y}`))
  for (const h of extra) seen.add(`${h.x},${h.y}`)
  const merged = { ...base.ex, holes: [...baseHoles, ...extra] }

  const text = renderExcellon(merged)
  const outName = `${basename(base.file.name, '.DRL')}_MERGED.DRL`
  const target = outPath(outDir, outName)

  changes.push(`合并 ${base.file.name} + ${other.file.name} → ${outName}`)
  changes.push(`去掉跨文件重复坐标 ${dupCount} 个；去掉 ${base.file.name} 内部重复 ${intraRemoved} 个；补入不重复孔 ${extra.length} 个`)
  changes.push(`合并后共 ${merged.holes.length} 孔（唯一坐标 ${seen.size} 个）`)

  const output = []
  if (!dryRun) {
    ensureDir(outDir)
    writeFileSync(target, text, 'utf8')
    output.push(target)

    // DRL 来自 ZIP 时：把 ZIP 里**除这两个 DRL 之外**的其它 Gerber 一起拷出来，
    // 让修复产物目录本身就是一个可直接上传的完整 Gerber 目录
    if (inZip.length > 0) {
      const gerberDir = join(outDir, 'gerber')
      ensureDir(gerberDir)
      let copied = 0
      for (const f of inZip) {
        if (f.name === base.file.name || f.name === other.file.name) continue
        try { copyFileSync(f.path, join(gerberDir, f.name)); copied += 1 } catch { /* ignore */ }
      }
      try { copyFileSync(target, join(gerberDir, outName)) } catch { /* ignore */ }
      changes.push(`原始 Gerber 在 ZIP 里：已把其余 ${copied} 个 Gerber 文件解到 gerber/（含合并后的 DRL）`)
    }
    changes.push(`⚠ 下单时请**只上传 ${inZip.length > 0 ? 'gerber/ 目录' : outName}**，不要同时上传原两个 DRL`)
  }
  // 记录被取代的所有 DRL（复检视图要剔除它们）
  const supersededAll = all.map((f) => f.name)
  return { id: 'drill-dedup', title: '重复钻孔合并去重', applied: true, changes, skipped, output, dupCount, supersededAll }
}

/**
 * 把解析结果写回 Excellon（METRIC，4 位小数）。
 * @param {object} ex parseExcellon 的结果
 */
export function renderExcellon(ex) {
  // parseExcellon 的坐标已经换算成 mm（scale 已应用），这里按 METRIC 4 位小数写回
  const fmt = (n) => {
    const v = Number(n)
    if (!Number.isFinite(v)) return '0'
    return String(Math.round(v * 10000))
  }
  const lines = []
  lines.push('M48')
  lines.push('; Generated by lceda-forge (merged & de-duplicated)')
  lines.push('METRIC,TZ')
  // 必须声明 4:4 格式，否则解析端会按默认 3 位小数读回（差 10 倍）
  lines.push('%FSLAX44Y44*%')
  // 刀具表（parseExcellon 的 tools 是 { 刀号: 直径 }）
  for (const [num, d] of Object.entries(ex.tools ?? {})) {
    lines.push(`T${num}C${Number(d).toFixed(3)}`)
  }
  lines.push('%')
  lines.push('G90')
  lines.push('G05')
  let curTool = null
  for (const h of ex.holes) {
    const tool = h.tool ?? curTool
    if (tool !== curTool) { lines.push(`T${tool}`); curTool = tool }
    lines.push(`X${fmt(h.x)}Y${fmt(h.y)}`)
  }
  lines.push('T0')
  lines.push('M30')
  return lines.join('\n') + '\n'
}

/* ───────────────────────── bom-pnp ───────────────────────── */

/**
 * 修复器件名不一致：以 BOM 的 Manufacturer Part 为准，改 PnP 的 Device 列。
 *
 * 为什么以 BOM 为准：SMT 厂按 PnP 核对物料，但**采购是按 BOM 下的**；
 * BOM 才是采购与设计的单一事实来源。
 *
 * @param {object} opts { dir, outDir, dryRun, authority: 'bom'|'pnp' }
 */
export function fixBomPnp({ dir, outDir, dryRun = false, authority = 'bom' }) {
  const files = scanFiles(dir)
  const sheets = files.filter((f) => ['.xlsx', '.csv', '.tsv', '.txt'].includes(extname(f.name).toLowerCase()))
  const bomFile = sheets.find((f) => /bom/i.test(f.name))
  const pnpFile = sheets.find((f) => /pick.?place|pnp|cpl/i.test(f.name))
  const changes = []
  const skipped = []
  if (bomFile === undefined || pnpFile === undefined) {
    return { id: 'bom-pnp', title: '器件名不一致修复', applied: false, changes, skipped: ['需要 BOM 与 PnP 同时存在'], output: [] }
  }

  let bom
  let pnp
  try {
    bom = readTable(bomFile.path)
    pnp = readTable(pnpFile.path)
  } catch (error) {
    return { id: 'bom-pnp', title: '器件名不一致修复', applied: false, changes, skipped: [`读取失败：${error?.message ?? error}`], output: [] }
  }
  const bomCols = pickColumns(bom.headers)
  const findPnp = (re) => pnp.headers.find((h) => re.test(h)) ?? null
  const pnpCols = { designator: findPnp(/designator|位号/i), device: findPnp(/^device$|器件名称|device name/i) }
  if (bomCols.designator === null || pnpCols.designator === null || pnpCols.device === null) {
    return { id: 'bom-pnp', title: '器件名不一致修复', applied: false, changes, skipped: ['缺位号或 Device 列'], output: [] }
  }

  const mpnCol = bomCols.manufacturerPart ?? bom.headers.find((k) => /manufacturer\s*part|厂商料号/i.test(k)) ?? null
  const bomMap = new Map()
  for (const row of bom.rows) {
    const refs = String(row[bomCols.designator] ?? '').split(/[,，;；\s]+/).filter(Boolean)
    const mpn = normalizePart(mpnCol === null ? '' : row[mpnCol] ?? '')
    for (const ref of refs) bomMap.set(ref.toUpperCase(), mpn)
  }

  const fixes = []
  for (const row of pnp.rows) {
    const ref = String(row[pnpCols.designator] ?? '').trim().toUpperCase()
    if (ref === '' || !bomMap.has(ref)) continue
    const want = bomMap.get(ref)
    const cur = normalizePart(row[pnpCols.device] ?? '')
    if (want === '' || cur === '' || want === cur) continue
    fixes.push({ ref, from: String(row[pnpCols.device] ?? ''), to: want, rawFrom: String(row[pnpCols.device] ?? '') })
  }
  if (fixes.length === 0) {
    return { id: 'bom-pnp', title: '器件名不一致修复', applied: false, changes, skipped: ['没有不一致的器件名'], output: [] }
  }

  for (const f of fixes) changes.push(`${f.ref}：PnP Device「${f.from}」→「${f.to}」（以 ${authority.toUpperCase()} 为准）`)

  const output = []
  if (!dryRun) {
    ensureDir(outDir)
    // 写 CSV（xlsx 无法零依赖写回）
    const headers = pnp.headers
    const lines = [headers.join(',')]
    for (const row of pnp.rows) {
      const ref = String(row[pnpCols.designator] ?? '').trim().toUpperCase()
      const fix = fixes.find((x) => x.ref === ref)
      const cells = headers.map((h) => {
        let v = String(row[h] ?? '')
        if (h === pnpCols.device && fix !== undefined) v = fix.to
        return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v
      })
      lines.push(cells.join(','))
    }
    const name = `${basename(pnpFile.name, extname(pnpFile.name))}_FIXED.csv`
    const target = outPath(outDir, name)
    writeFileSync(target, '\uFEFF' + lines.join('\n') + '\n', 'utf8')
    output.push(target)
    changes.push(`已写出修正后的 PnP：${name}（原文件未改动）`)
  }
  return { id: 'bom-pnp', title: '器件名不一致修复', applied: true, changes, skipped, output, fixCount: fixes.length }
}

/* ───────────────────────── version ───────────────────────── */

/**
 * 修复版本冲突：把重复的源工程文件归档，保留一个。
 * @param {object} opts { dir, outDir, dryRun, keep: 'first'|'newest' }
 */
export function fixVersion({ dir, outDir, dryRun = false, keep = 'newest' }) {
  const files = scanFiles(dir).filter((f) => ['.epcb2', '.esch2'].includes(extname(f.name).toLowerCase()))
  const changes = []
  const skipped = []
  if (files.length < 2) {
    return { id: 'version', title: '版本冲突归档', applied: false, changes, skipped: ['只有一个源工程文件'], output: [] }
  }
  const sorted = [...files].sort((a, b) => b.size - a.size)
  const bySize = new Map()
  for (const f of sorted) {
    // **评审 HIGH-5**：旧实现 `Math.round(size / 1024)` 分桶，把差 31 字节的
    // 4083561 / 4083592 都落进 3988 桶 → 工具把**最终版**归档了。
    // （version.js 的同名 bug 第 4 轮已修，fixer 里原样保留。）
    // 改为精确字节比较。
    const key = String(f.size)
    if (!bySize.has(key)) bySize.set(key, [])
    bySize.get(key).push(f)
  }
  const dup = [...bySize.values()].find((g) => g.length >= 2)
  if (dup === undefined) {
    return { id: 'version', title: '版本冲突归档', applied: false, changes, skipped: ['没有字节数完全相同的重复源文件'], output: [] }
  }

  const keepFile = keep === 'newest' ? dup[0] : dup[dup.length - 1]
  const archive = dup.filter((f) => f !== keepFile)
  for (const f of archive) changes.push(`归档 ${f.name}（保留 ${keepFile.name}）`)
  changes.push('⚠ 请人工确认保留的那个是最终版（工具无法判断哪个是「对」的）')

  const output = []
  if (!dryRun) {
    const archiveDir = join(outDir, 'archive')
    ensureDir(archiveDir)
    for (const f of archive) {
      const target = join(archiveDir, f.name)
      copyFileSync(f.path, target)
      output.push(target)
    }
  }
  return { id: 'version', title: '版本冲突归档', applied: true, changes, skipped, output }
}

/* ───────────────────────── 汇总 ───────────────────────── */

/** 所有可自动修复的项。 */
export const FIXERS = {
  'drill-dedup': fixDrillDedup,
  'bom-pnp': fixBomPnp,
  version: fixVersion,
}

/** 无法自动修复、只能给建议的项。 */
export const ADVISORY = {
  'gerber-geom': '板框尺寸与 PCBInfo 不一致：需在编辑器里改板框或重新导出 PCBInfo 后再跑',
  erc: '电气规则问题（单脚网络/LED 无限流）：需在原理图里补连或加限流电阻',
  'drill-count': '钻孔数量与 PCBInfo 对不上：需重新导出 PCBInfo（导出前先保存工程）',
  dfm: '线宽/钻孔低于工艺下限：需在编辑器里改线宽或换封装',
  'design-rule': '声明线宽低于工艺下限：需在编辑器里改设计规则或线宽',
  courtyard: '元件本体重叠：需在编辑器里重新布局',
  connectivity: '网络物理未连通：需在编辑器里补走线或补过孔',
  'net-pcb': '网表与 PCB 网络不一致：需在编辑器里导入变更后重新导出网表',
  'bom-file': 'BOM 缺立创编号：需在 BOM 里补 C 号（可重新从编辑器导出）',
  stackup: '叠层/板框与期望不符：需在编辑器里改板框尺寸',
  'via-dfm': '过孔低于工艺下限：需在编辑器里改过孔尺寸',
  format: '工程文件格式问题：需在编辑器里重新另存',
  deliverable: '交付物不齐全：需补导出缺失的产物',
  preflight: '连接/文档前置问题：需先打开对应文档',
}

/**
 * 跑全部修复。
 * @param {object} opts { dir, outDir, dryRun, only, authority, keep }
 */
export function runFixes(opts = {}) {
  const dir = opts.dir ?? process.cwd()
  const outDir = opts.outDir ?? join(dir, OUT_DIR)
  const dryRun = opts.dryRun === true
  const only = Array.isArray(opts.only) && opts.only.length > 0 ? opts.only : Object.keys(FIXERS)
  const results = []
  for (const id of Object.keys(FIXERS)) {
    if (!only.includes(id)) continue
    try {
      results.push(FIXERS[id]({ dir, outDir, dryRun, authority: opts.authority, keep: opts.keep }))
    } catch (error) {
      results.push({ id, title: id, applied: false, changes: [], skipped: [`修复异常：${error?.message ?? error}`], output: [] })
    }
  }
  return results
}
