// 从 test/ 目录自动生成 README 的测试案例表（避免手写漂移）
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'

const ROOT = 'F:/lceda-forge'
const files = readdirSync(`${ROOT}/test`).filter((f) => f.endsWith('.test.mjs')).sort()

const rows = []
let totalAssertions = 0

for (const f of files) {
  const src = readFileSync(`${ROOT}/test/${f}`, 'utf8')
  // 统计 test( 调用数 —— 这才是 node --test 报告的「tests」数
  const testCount = (src.match(/^test\(/gm) ?? []).length
  // assert 调用数（含一个 test 内多次 assert，数字会大于 tests）
  const assertCount = (src.match(/assert\.\w+\(/g) ?? []).length

  // 提取标题：文件顶部注释的第一行「测试案例 N：xxx」
  const titleMatch = /测试案例\s*(\d+)\s*[：:]\s*(.+)/.exec(src)
  const num = titleMatch ? titleMatch[1] : '?'
  const title = titleMatch ? titleMatch[2].trim().replace(/\s*\*.*$/, '') : f

  // 提取覆盖内容：注释里「覆盖：」后面那行，或用 test 名拼接
  const coverMatch = /\/\s*\*?\s*覆盖[：:]\s*(.+)/.exec(src)
  let cover = coverMatch ? coverMatch[1].trim().replace(/\s*\*\/?\s*$/, '') : ''
  if (cover === '' || cover.length > 200) {
    const names = [...src.matchAll(/^test\('([^']+)'/gm)].map((m) => m[1])
    cover = names.slice(0, 12).map((n) => n.replace(/^case-\d+\w*:\s*/, '').split('（')[0].split('(')[0].trim()).join(' / ')
  }

  rows.push({ num, title, file: f, cover, testCount, assertCount })
}

console.log(`共 ${files.length} 个测试文件`)
console.log(`test() 数: ${rows.reduce((s, r) => s + r.testCount, 0)}`)
console.log(`assert 调用数: ${rows.reduce((s, r) => s + r.assertCount, 0)}`)

// 生成 markdown 表（用 test 数，与 node --test 的「tests」一致）
const lines = []
lines.push('| 案例 | 文件 | 覆盖 | 测试数 |')
lines.push('|---|---|---|---|')
for (const r of rows) {
  const cover = r.cover.length > 180 ? r.cover.slice(0, 177) + '…' : r.cover
  lines.push(`| **Case ${r.num} · ${r.title}** | \`test/${r.file}\` | ${cover} | ${r.testCount} |`)
}

const table = lines.join('\n')
console.log('\n=== 生成的表格（前 8 行）===')
console.log(lines.slice(0, 8).join('\n'))

// 写回 README：替换「| 案例 | 文件 | 覆盖 | 断言数 |」到下一个空行之间的内容
const P = `${ROOT}/README.md`
let s = readFileSync(P, 'utf8')
const start = s.indexOf('| 案例 | 文件 | 覆盖 | 断言数 |')
if (start < 0) { console.log('\n⚠ README 里找不到测试表表头'); process.exit(1) }
const end = s.indexOf('\n\n', start)
if (end < 0) { console.log('\n⚠ 找不到表格结尾'); process.exit(1) }
s = s.slice(0, start) + table + s.slice(end)
writeFileSync(P, s, 'utf8')
console.log('\n✔ README 测试表已重新生成')
console.log('  行数:', rows.length)
console.log('  assert 总数:', totalAssertions)
