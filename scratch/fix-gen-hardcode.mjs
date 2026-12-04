// 修 HIGH-2：gen-submission 硬编码 ✔ → 按 verdict 分支
import { readFileSync, writeFileSync } from 'node:fs'

const p = 'F:/lceda-forge/scratch/gen-submission.mjs'
let s = readFileSync(p, 'utf8')

const lines = s.split('\n')
let hit = 0
for (let i = 0; i < lines.length; i++) {
  if (lines[i].includes('结论：') && lines[i].includes('✔')) {
    console.log(`  原行 ${i + 1}: ${lines[i].trim()}`)
    // 替换为按 verdict 分支（用 helper 避免模板嵌套）
    lines[i] = lines[i].replace(/✔`/, "${e.pipeline.verdict.includes('暂不可提交') ? '✘' : '✔'}`")
    hit += 1
  }
}
if (hit === 0) { console.log('✘ 未命中'); process.exitCode = 1 }
else {
  writeFileSync(p, lines.join('\n'), 'utf8')
  console.log(`✔ 修了 ${hit} 处`)
  // 验证
  const after = readFileSync(p, 'utf8').split('\n')
  for (let i = 0; i < after.length; i++) {
    if (after[i].includes('结论：')) console.log(`  新行 ${i + 1}: ${after[i].trim()}`)
  }
}
