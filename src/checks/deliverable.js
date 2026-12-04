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
 */
import { readdirSync, statSync } from 'node:fs'
import { join, extname } from 'node:path'

export const ID = 'deliverable'
export const TITLE = '交付包完整性'
export const kind = 'file'

const GERBER_EXT = new Set(['.gtl', '.gbl', '.gto', '.gbo', '.gts', '.gbs', '.gtp', '.gko', '.gdl', '.gdd'])
const SHEET_EXT = new Set(['.xlsx', '.xls', '.csv'])

export function scanFiles(dir, depth = 0, out = []) {
  if (depth > 3) return out
  let entries = []
  try { entries = readdirSync(dir, { withFileTypes: true }) } catch { return out }
  for (const e of entries) {
    const p = join(dir, e.name)
    if (e.isDirectory()) scanFiles(p, depth + 1, out)
    else if (e.isFile()) {
      let size = 0
      try { size = statSync(p).size } catch { /* ignore */ }
      out.push({ path: p, name: e.name, ext: extname(e.name).toLowerCase(), size })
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
