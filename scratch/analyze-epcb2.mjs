// 分析真实 .epcb2 的全部行形态（避免误判）
import { readFileSync } from 'node:fs'

const f = 'F:/GPT-goal/WORDO_4L_LOWCOST_FINAL_20261122/source/PCB_WORDO_4L_LOWCOST_FINAL.epcb2'
const text = readFileSync(f, 'utf8')
const lines = text.split('\n')
const stats = { total: 0, empty: 0, normal: 0, emptyBody: 0, shellOnly: 0, noSep: 0, badJson: 0, crlf: 0, bom: false }
const samples = { emptyBody: [], shellOnly: [], noSep: [], badJson: [] }
const types = new Map()

for (const [i, raw] of lines.entries()) {
  const line = raw.replace(/\r$/, '')
  if (line.trim() === '') { stats.empty++; continue }
  stats.total++
  if (i === 0 && line.startsWith('\uFEFF')) stats.bom = true
  if (raw.endsWith('\r')) stats.crlf++

  const sep = line.indexOf('}||')
  if (sep < 0) {
    // 没有 || —— 是纯外壳？还是格式坏？
    if (line.trimEnd().endsWith('}')) { stats.noSep++; if (samples.noSep.length < 3) samples.noSep.push([i + 1, line.slice(0, 120)]) }
    else { stats.badJson++; if (samples.badJson.length < 3) samples.badJson.push([i + 1, line.slice(0, 120)]) }
    continue
  }
  let shell
  try { shell = JSON.parse(line.slice(0, sep + 1)) } catch {
    stats.badJson++
    if (samples.badJson.length < 3) samples.badJson.push([i + 1, line.slice(0, 120)])
    continue
  }
  let bodyText = line.slice(sep + 3).trim()
  if (bodyText.endsWith('|')) bodyText = bodyText.slice(0, -1)
  if (bodyText === '') {
    stats.emptyBody++
    if (samples.emptyBody.length < 3) samples.emptyBody.push([i + 1, line.slice(0, 120)])
  } else {
    try { JSON.parse(bodyText); stats.normal++ } catch {
      stats.badJson++
      if (samples.badJson.length < 3) samples.badJson.push([i + 1, line.slice(0, 120)])
    }
  }
  const t = String(shell.type ?? '?')
  types.set(t, (types.get(t) ?? 0) + 1)
}

console.log('文件:', f)
console.log('行统计:', JSON.stringify(stats, null, 1))
console.log('\n空载荷样例:'); for (const [n, s] of samples.emptyBody) console.log(`  L${n}: ${s}`)
console.log('\n无分隔符样例:'); for (const [n, s] of samples.noSep) console.log(`  L${n}: ${s}`)
console.log('\n坏 JSON 样例:'); for (const [n, s] of samples.badJson) console.log(`  L${n}: ${s}`)
console.log('\n类型分布 Top 15:')
for (const [t, n] of [...types.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15)) console.log(`  ${t}: ${n}`)
console.log('\n类型总数:', types.size)
