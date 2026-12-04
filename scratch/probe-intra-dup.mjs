// 查文件内重复坐标的细节（同坐标不同刀具？）
import { readFileSync } from 'node:fs'
import { scanFiles } from '../src/checks/deliverable.js'
import { parseExcellon } from '../src/format/excellon.js'

const files = scanFiles('F:/GPT-goal/WORDO_4L_LOWCOST_FINAL_20261122').filter((f) => f.name.endsWith('.DRL'))
for (const f of files) {
  const ex = parseExcellon(readFileSync(f.path, 'utf8'))
  const seen = new Map()
  const dups = []
  for (const h of ex.holes) {
    const k = `${h.x},${h.y}`
    if (seen.has(k)) dups.push({ coord: k, tool1: seen.get(k), tool2: h.tool })
    else seen.set(k, h.tool)
  }
  console.log(`${f.name}: 孔 ${ex.holes.length} 唯一 ${seen.size} 内部重复 ${dups.length}`)
  for (const d of dups) console.log(`    坐标 ${d.coord}  刀具 ${d.tool1} vs ${d.tool2}  ${d.tool1 === d.tool2 ? '同刀' : '★不同刀'}`)
}
