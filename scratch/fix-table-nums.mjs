// 修 gen-submission 的 §4 表格编号（3,4,5,6,6,7 → 2,3,4,5,6,7 连续）
import { readFileSync, writeFileSync } from 'node:fs'

const p = 'F:/lceda-forge/scratch/gen-submission.mjs'
const lines = readFileSync(p, 'utf8').split('\n')

// 按出现顺序重排 §4 表格的编号
let n = 0
for (let i = 0; i < lines.length; i++) {
  const m = /^(\s*L\.push\('\| )(\d+)( \|)/.exec(lines[i])
  if (m === null) continue
  n += 1
  if (String(n) !== m[2]) {
    console.log(`  行 ${i + 1}: ${m[2]} → ${n}`)
    lines[i] = lines[i].replace(/^(\s*L\.push\('\| )\d+( \|)/, `$1${n}$2`)
  }
}
writeFileSync(p, lines.join('\n'), 'utf8')
console.log(`\n✔ §4 表格共 ${n} 行，编号已连续`)

// 验证
const after = readFileSync(p, 'utf8').split('\n')
console.log('\n=== 验证 ===')
after.forEach((l, i) => {
  if (/^\s*L\.push\('\| \d+ \|/.test(l)) console.log('  ' + l.trim().slice(0, 60))
})
