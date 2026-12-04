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
import { readFileSync, statSync } from 'node:fs'
import { extname } from 'node:path'
import { parseExcellon, coordSet, intersect } from '../format/excellon.js'
import { scanFiles } from './deliverable.js'

export const ID = 'drill-dedup'
export const TITLE = '钻孔文件去重（防重复钻孔）'
export const kind = 'file'

/**
 * 递归查找 .DRL / .drl 文件（含自动展开的 Gerber zip）。
 * @param {string} dir
 * @returns {string[]}
 */
export function findDrillFiles(dir) {
  return scanFiles(dir)
    .filter((f) => extname(f.name).toLowerCase() === '.drl')
    .map((f) => f.path)
}

export async function run(ctx = {}) {
  const cwd = ctx.cwd ?? process.cwd()
  const files = findDrillFiles(cwd)
  if (files.length === 0) {
    return { id: ID, title: TITLE, status: 'skip', summary: '没有找到 .DRL 钻孔文件', findings: [], evidence: { files: [] } }
  }
  if (files.length === 1) {
    // 单文件也要查文件内重复（真实：Drill_PTH_Through.DRL 160 孔 / 159 唯一坐标）
    const p = parseExcellon(readFileSync(files[0], 'utf8'))
    const intra = intraDuplicates(p.holes)
    if (intra.length > 0) {
      return {
        id: ID, title: TITLE, status: 'fail',
        summary: `${base(files[0])} 内部有 ${intra.length} 个重复坐标`,
        findings: intra.map((d) => ({
          level: 'error',
          message: `${base(files[0])} 内部重复坐标 ${d.coord}（共出现 ${d.count} 次，同一刀具）`,
          detail: d.coord,
        })),
        evidence: { files: files.map(base), holes: p.holes.length, unique: coordSet(p.holes).size },
      }
    }
    return { id: ID, title: TITLE, status: 'pass', summary: `只有 1 个钻孔文件（${base(files[0])}），无重复`, findings: [], evidence: { files: files.map(base) } }
  }

  const parsed = files.map((f) => {
    const text = readFileSync(f, 'utf8')
    const p = parseExcellon(text)
    return { file: f, name: base(f), holes: p.holes, set: coordSet(p.holes), unit: p.unit, intra: intraDuplicates(p.holes) }
  })

  const findings = []
  // 1) 文件内重复
  for (const p of parsed) {
    for (const d of p.intra) {
      findings.push({
        level: 'error',
        message: `${p.name} 内部重复坐标 ${d.coord}（共出现 ${d.count} 次）`,
        detail: d.coord,
      })
    }
  }
  // 2) 跨文件重复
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
      ? `${findings.length} 处钻孔坐标重复`
      : `${files.length} 个钻孔文件互不重叠（${parsed.map((p) => `${p.name}:${p.holes.length}孔`).join(' · ')}）`,
    findings,
    evidence: {
      files: parsed.map((p) => ({
        name: p.name, holes: p.holes.length, unique: p.set.size, intraDuplicates: p.intra.length, unit: p.unit, size: safeSize(p.file),
      })),
    },
  }
}

/**
 * 找同一文件内部的重复坐标。
 * @param {Array<{x:number,y:number,tool:string}>} holes
 * @returns {Array<{coord:string, count:number, tools:string[]}>}
 */
export function intraDuplicates(holes) {
  const seen = new Map()
  for (const h of holes) {
    const k = `${h.x},${h.y}`
    const cur = seen.get(k)
    if (cur === undefined) seen.set(k, { coord: k, count: 1, tools: [String(h.tool ?? '')] })
    else { cur.count += 1; cur.tools.push(String(h.tool ?? '')) }
  }
  return [...seen.values()].filter((d) => d.count > 1)
}

const base = (p) => p.split(/[\\/]/).pop() ?? p
const safeSize = (p) => { try { return statSync(p).size } catch { return 0 } }
