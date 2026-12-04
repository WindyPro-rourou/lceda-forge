// 修 README 剩余两处过期数字
import { readFileSync, writeFileSync } from 'node:fs'

const P = 'F:/lceda-forge/README.md'
let s = readFileSync(P, 'utf8')
const rep = (a, b) => { if (s.includes(a)) { s = s.replace(a, b); console.log('✔', a.slice(0, 40)) } else console.log('⚠ 未找到:', a.slice(0, 40)) }

rep('| A13 | 234 个测试断言（29 个测试案例），CI 三版本矩阵全绿 | ✅ |',
  '| A13 | 303 个测试断言（33 个测试案例），CI 三版本矩阵全绿 | ✅ |')
rep('├── test/                   28 个测试案例（219 断言）',
  '├── test/                   33 个测试案例（303 断言）')

writeFileSync(P, s, 'utf8')

// 最终扫描所有文档的过期数字
console.log('\n=== 过期数字扫描 ===')
const stale = [/219 个断言/, /234 个断言/, /29 个测试案例/, /28 个测试案例/, /21 项校验/, /二十一项/]
for (const f of ['README.md', 'skill/SKILL.md', 'docs/VALIDATION.md', 'docs/KNOWN-LIMITS.md', 'docs/WIKI-INDEX.md', 'docs/VIDEO-SCRIPT.md', 'docs/COMPATIBILITY.md', 'docs/SUBMISSION.md']) {
  const t = readFileSync('F:/lceda-forge/' + f, 'utf8')
  const hits = stale.filter((re) => re.test(t)).map((re) => t.match(re)[0])
  console.log('  ' + (hits.length ? '✘ ' : '✔ ') + f.padEnd(26) + (hits.length ? hits.join(', ') : ''))
}
