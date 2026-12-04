/**
 * 校验器：钻孔文件去重（MFG-DRILL-DEDUP）
 *
 * 真实事故：多个交付包的 Gerber 同时包含
 *   Drill_PTH_Through.DRL      ← 已经含过孔
 *   Drill_PTH_Through_Via.DRL  ← 又把同一批过孔列一遍
 * 板厂按两个文件都钻 → 同一位置钻两次，轻则断钻头，重则孔壁损伤。
 *
 * 判定：任意两个 .DRL 文件的坐标集合**交集 > 0 → FAIL**，并列出重复数量与样例坐标。
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, extname } from 'node:path'
import { parseExcellon, coordSet, intersect } from '../format/excellon.js'

export const ID = 'drill-dedup'
export const TITLE = '钻孔文件去重（防重复钻孔）'
export const kind = 'file'

/** 递归查找 .DRL / .drl 文件（最多 3 层，避免扫爆大工程）。 */
export function findDrillFiles(dir, depth = 0) {
  const out = []
  if (depth > 3) return out
  let entries = []
  try { entries = readdirSync(dir, { withFileTypes: true }) } catch { return out }
  for (const e of entries) {
    const p = join(dir, e.name)
    if (e.isDirectory()) {
      out.push(...findDrillFiles(p, depth + 1))
    } else if (e.isFile() && extname(e.name).toLowerCase() === '.drl') {
      out.push(p)
    }
  }
  return out
}

export async function run(ctx = {}) {
  const cwd = ctx.cwd ?? process.cwd()
  const files = findDrillFiles(cwd)
  if (files.length === 0) {
    return { id: ID, title: TITLE, status: 'skip', summary: '没有找到 .DRL 钻孔文件', findings: [], evidence: { files: [] } }
  }
  if (files.length === 1) {
    return { id: ID, title: TITLE, status: 'pass', summary: `只有 1 个钻孔文件（${base(files[0])}），无重复风险`, findings: [], evidence: { files: files.map(base) } }
  }

  const parsed = files.map((f) => {
    const text = readFileSync(f, 'utf8')
    const p = parseExcellon(text)
    return { file: f, name: base(f), holes: p.holes, set: coordSet(p.holes), unit: p.unit }
  })

  const findings = []
  for (let i = 0; i < parsed.length; i++) {
    for (let j = i + 1; j < parsed.length; j++) {
      const dup = intersect(parsed[i].set, parsed[j].set)
      if (dup.length > 0) {
        findings.push({
          level: 'error',
          message: `${parsed[i].name} 与 ${parsed[j].name} 有 ${dup.length} 个相同坐标（会重复钻孔）`,
          detail: dup.slice(0, 5).join(' '),
        })
      }
    }
  }

  return {
    id: ID,
    title: TITLE,
    status: findings.length > 0 ? 'fail' : 'pass',
    summary: findings.length > 0
      ? `${findings.length} 对钻孔文件存在坐标重叠`
      : `${files.length} 个钻孔文件互不重叠（${parsed.map((p) => `${p.name}:${p.holes.length}孔`).join(' · ')}）`,
    findings,
    evidence: {
      files: parsed.map((p) => ({ name: p.name, holes: p.holes.length, unit: p.unit, size: safeSize(p.file) })),
    },
  }
}

const base = (p) => p.split(/[\\/]/).pop() ?? p
const safeSize = (p) => { try { return statSync(p).size } catch { return 0 } }
