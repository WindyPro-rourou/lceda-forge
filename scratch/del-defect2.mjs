// 删除 gen-submission 的缺陷 #2 行与矛盾脚注（用行号精确删除）
import { readFileSync, writeFileSync } from 'node:fs'

const p = 'F:/lceda-forge/scratch/gen-submission.mjs'
const lines = readFileSync(p, 'utf8').split('\n')

// 找出要删的行（缺陷 #2 + 两条脚注）
const del = []
lines.forEach((l, i) => {
  if (/^\s*L\.push\('\| 2 \| 钻孔文件\*\*内部\*\*重复坐标/.test(l)) del.push(i)
  if (/^\s*L\.push\('> \*\*第 2 类是本轮新增\*\*/.test(l)) del.push(i)
  if (/^\s*L\.push\('> （实测三个 DRL 内部重复均为 0）/.test(l)) del.push(i)
})

if (del.length === 0) { console.log('✘ 未找到要删的行'); process.exitCode = 1 }
else {
  console.log('删除行:', del.map((i) => i + 1).join(', '))
  for (const i of del) console.log('  ' + lines[i].trim().slice(0, 90))
  const keep = lines.filter((_, i) => !del.includes(i))
  writeFileSync(p, keep.join('\n'), 'utf8')
  console.log(`\n✔ 删除 ${del.length} 行`)
}

// 验证：§4 表格行数
const after = readFileSync(p, 'utf8')
const rows = (after.match(/L\.push\('\| \d+ \|/g) ?? []).length
console.log(`§4 表格行数: ${rows}（应为 7）`)
