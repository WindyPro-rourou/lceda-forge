// 验证 C1：Excellon 坐标是否被错误缩小 1000 倍
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { parseExcellon } from '../src/format/excellon.js'

const ZIP = 'F:/GPT-goal/WORDO_4L_LOWCOST_FINAL_20261122/WORDO_4L_LOWCOST_Gerber.zip'
const TMP = 'F:/lceda-forge/scratch/c1-verify'

// 用 PowerShell 解压（Expand-Archive 不需要额外依赖）
execFileSync('pwsh', ['-NoProfile', '-Command',
  `Remove-Item -Recurse -Force '${TMP}' -ErrorAction SilentlyContinue; Expand-Archive -Path '${ZIP}' -DestinationPath '${TMP}' -Force`],
{ encoding: 'utf8' })

import { readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

function findDrl(dir) {
  const out = []
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name)
    if (e.isDirectory()) out.push(...findDrl(p))
    else if (/\.drl$/i.test(e.name)) out.push(p)
  }
  return out
}

const drls = findDrl(TMP)
console.log('DRL 文件数:', drls.length)

for (const f of drls) {
  const txt = readFileSync(f, 'utf8')
  const header = txt.split('\n').slice(0, 10).join('\n')
  console.log(`\n=== ${f.split(/[\\/]/).pop()} ===`)
  console.log('--- 头部 ---')
  console.log(header.trim())
  const p = parseExcellon(txt)
  console.log('--- 解析 ---')
  console.log(`  unit=${p.unit} scale=${p.scale} dec=${p.dec} holes=${p.holes.length}`)
  console.log('  前 3 孔:', JSON.stringify(p.holes.slice(0, 3)))
  const coords = new Set(p.holes.map((h) => `${h.x},${h.y}`))
  console.log(`  唯一坐标: ${coords.size} / ${p.holes.length}  → 内部重复 ${p.holes.length - coords.size}`)
  const rawLines = txt.split('\n').map((l) => l.trim()).filter((l) => /^X/.test(l))
  console.log('  原始坐标行（前 3）:', rawLines.slice(0, 3).join(' | '))
  // 判断坐标是否带小数点
  const hasDot = rawLines.some((l) => /\d\.\d/.test(l))
  console.log(`  坐标含小数点: ${hasDot}`)
  if (hasDot) {
    const first = /X(-?[\d.]+)Y(-?[\d.]+)/.exec(rawLines[0])
    if (first) {
      console.log(`  原始首个坐标: (${first[1]}, ${first[2]})`)
      console.log(`  解析后首个坐标: (${p.holes[0]?.x}, ${p.holes[0]?.y})`)
      const ratio = Number(first[1]) / Number(p.holes[0]?.x || 1)
      console.log(`  缩放比: ${ratio.toFixed(4)}${Math.abs(ratio - 1000) < 1 ? '  ← 确认 1000× 缩小 bug' : ''}`)
    }
  }
}
