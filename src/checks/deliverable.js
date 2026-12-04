/**
 * 校验器：交付包完整性（DELIV-REQUIRED-SET）
 *
 * 真实痛点：交付目录里「猪耳朵」式堆文件，缺哪个靠人记。
 * 判定四类必需产物是否齐全且非空：
 *   gerber  Gerber zip 或 .GTL/.GBL/.GKO/.GTS
 *   bom     BOM（xlsx/xls/csv，文件名含 bom）
 *   pnp     贴片坐标（pick/place/pnp/cpl）
 *   info    板信息（pcbinfo / pcb_info）
 * 缺任意一类 → FAIL（这是下单必需项，不是警告）。
 *
 * `scanFiles` 会**自动展开 ZIP**（真实交付包的 Gerber 通常是压缩包），
 * 展开到系统临时目录并缓存，不改动用户目录。
 */
import { readdirSync, statSync, readFileSync, mkdirSync, writeFileSync, existsSync } from 'node:fs'
import { join, extname, basename } from 'node:path'
import { tmpdir } from 'node:os'
import { createHash } from 'node:crypto'
import { readZipEntries, readZipFile } from '../format/xlsx.js'

export const ID = 'deliverable'
export const TITLE = '交付包完整性'
export const kind = 'file'

const GERBER_EXT = new Set(['.gtl', '.gbl', '.gto', '.gbo', '.gts', '.gbs', '.gtp', '.gko', '.gdl', '.gdd'])
const SHEET_EXT = new Set(['.xlsx', '.xls', '.csv'])
/** 值得展开的 ZIP（Gerber 压缩包）；其它 zip（BOM/源码包）不展开 */
const ZIP_EXPAND_HINT = /gerber|ger|gb|cam/i

/** 已展开的 zip 缓存（同一进程内只展开一次）。 */
const zipCache = new Map()

/**
 * 清空 zip 展开缓存。
 * 场景：复检视图里已经没有原始 zip，但缓存里还留着旧展开目录，
 * 会让「修复后」的检查仍然看到被取代的文件。
 */
export function clearZipCache() {
  zipCache.clear()
}

/**
 * 把 zip 展开到临时目录，返回 { dir, files }；失败返回 null。
 * @param {string} zipPath
 */
export function expandZip(zipPath) {
  if (zipCache.has(zipPath)) return zipCache.get(zipPath)
  let result = null
  try {
    const buf = readFileSync(zipPath)
    const entries = readZipEntries(buf)
    const hash = createHash('sha1').update(zipPath + ':' + buf.length).digest('hex').slice(0, 12)
    const dir = join(tmpdir(), 'lceda-forge-zip', hash)
    mkdirSync(dir, { recursive: true })
    const files = []
    for (const [name, entry] of entries) {
      if (name.endsWith('/')) continue
      const base = basename(name)
      if (base === '' || base.startsWith('.')) continue
      const out = join(dir, base)
      writeFileSync(out, readZipFile(buf, entry))
      files.push(out)
    }
    result = { dir, files }
  } catch { result = null }
  zipCache.set(zipPath, result)
  return result
}

export function scanFiles(dir, depth = 0, out = [], { expandZips = true } = {}) {
  if (depth > 3) return out
  let entries = []
  try { entries = readdirSync(dir, { withFileTypes: true }) } catch { return out }
  for (const e of entries) {
    const p = join(dir, e.name)
    if (e.isDirectory()) scanFiles(p, depth + 1, out, { expandZips })
    else if (e.isFile()) {
      let size = 0
      try { size = statSync(p).size } catch { /* ignore */ }
      out.push({ path: p, name: e.name, ext: extname(e.name).toLowerCase(), size, fromZip: null })
      // Gerber 压缩包：展开后把里面的文件也纳入扫描（标记来源）
      if (expandZips && extname(e.name).toLowerCase() === '.zip' && ZIP_EXPAND_HINT.test(e.name)) {
        const expanded = expandZip(p)
        if (expanded !== null) {
          for (const inner of expanded.files) {
            let innerSize = 0
            try { innerSize = statSync(inner).size } catch { /* ignore */ }
            out.push({
              path: inner,
              name: basename(inner),
              ext: extname(inner).toLowerCase(),
              size: innerSize,
              fromZip: e.name,
            })
          }
        }
      }
    }
  }
  return out
}

/** 把文件清单归类成四类交付物。 */
export function classify(files) {
  const hit = { gerber: [], bom: [], pnp: [], info: [] }
  for (const f of files) {
    if (f.size === 0) continue
    if (f.ext === '.zip' || GERBER_EXT.has(f.ext)) {
      hit.gerber.push(f)
      continue
    }
    if (SHEET_EXT.has(f.ext)) {
      if (/bom/i.test(f.name)) hit.bom.push(f)
      else if (/pick.?place|pnp|cpl|坐标/i.test(f.name)) hit.pnp.push(f)
    }
    if (/pcb_?info/i.test(f.name)) hit.info.push(f)
  }
  return hit
}

export async function run(ctx = {}) {
  const cwd = ctx.cwd ?? process.cwd()
  const files = scanFiles(cwd)
  if (files.length === 0) {
    return { id: ID, title: TITLE, status: 'skip', summary: '目录为空，无可检查的交付物', findings: [], evidence: {} }
  }
  const hit = classify(files)
  const missing = Object.entries(hit).filter(([, list]) => list.length === 0).map(([k]) => k)

  // 源工程目录（有 pcb/ 或 sch/，但还没导出）不是「交付包缺件」，应 skip 而不是报错
  const looksLikeProject = files.some((f) => /[\\/](pcb|sch)[\\/]/.test(f.path))
  if (missing.length === 4 && looksLikeProject) {
    return {
      id: ID, title: TITLE, status: 'skip',
      summary: '这是源工程目录（未导出交付包）；导出后再跑此检查',
      findings: [], evidence: { totalFiles: files.length },
    }
  }
  const findings = missing.map((k) => ({ level: 'error', message: `缺少 ${k} 类交付物（${LABEL[k]}）` }))

  return {
    id: ID,
    title: TITLE,
    status: missing.length === 0 ? 'pass' : 'fail',
    summary: missing.length === 0
      ? `四类交付物齐全（gerber ${hit.gerber.length} · bom ${hit.bom.length} · pnp ${hit.pnp.length} · info ${hit.info.length}）`
      : `缺少 ${missing.length} 类：${missing.join(', ')}`,
    findings,
    evidence: {
      found: Object.fromEntries(Object.entries(hit).map(([k, v]) => [k, v.map((f) => f.name)])),
      totalFiles: files.length,
    },
  }
}

const LABEL = { gerber: 'Gerber', bom: '物料清单', pnp: '贴片坐标', info: '板信息' }
