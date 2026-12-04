// 第 10 轮第 3 批：§11 文档大小 + §12 test 规模 + 缺陷 #7 的「同 3988KB」失实
import { readFileSync, writeFileSync, statSync, readdirSync } from 'node:fs'

const ROOT = 'F:/lceda-forge'
const log = []
let missed = 0

function patch(f, pairs) {
  const p = `${ROOT}/${f}`
  let s = readFileSync(p, 'utf8')
  const before = s
  for (const [a, b] of pairs) {
    if (s.includes(a)) s = s.split(a).join(b)
    else { log.push(`✘ ${f}: 未命中 ${JSON.stringify(a.slice(0, 55))}`); missed += 1 }
  }
  if (s !== before) { writeFileSync(p, s, 'utf8'); log.push(`✔ ${f}`) }
}

const kb = (p) => (statSync(`${ROOT}/${p}`).size / 1024).toFixed(1)
const testFiles = readdirSync(`${ROOT}/test`).filter((f) => f.endsWith('.test.mjs'))
let testSize = 0
for (const f of testFiles) testSize += statSync(`${ROOT}/test/${f}`).size

patch('docs/SUBMISSION.md', [
  // §11 文档大小（实际格式带反引号）
  ['| `README.md` | 24.9KB |', `| \`README.md\` | ${kb('README.md')}KB |`],
  ['| `skill/SKILL.md` | 9.7KB |', `| \`skill/SKILL.md\` | ${kb('skill/SKILL.md')}KB |`],
  ['| `docs/VALIDATION.md` | 10.6KB |', `| \`docs/VALIDATION.md\` | ${kb('docs/VALIDATION.md')}KB |`],
  ['| `docs/KNOWN-LIMITS.md` | 10.8KB |', `| \`docs/KNOWN-LIMITS.md\` | ${kb('docs/KNOWN-LIMITS.md')}KB |`],
  ['| `docs/WIKI-INDEX.md` | 12.4KB |', `| \`docs/WIKI-INDEX.md\` | ${kb('docs/WIKI-INDEX.md')}KB |`],
  ['| `docs/VIDEO-SCRIPT.md` | 5.2KB |', `| \`docs/VIDEO-SCRIPT.md\` | ${kb('docs/VIDEO-SCRIPT.md')}KB |`],
  ['| `docs/COMPATIBILITY.md` | 4.6KB |', `| \`docs/COMPATIBILITY.md\` | ${kb('docs/COMPATIBILITY.md')}KB |`],
  // §12 test 规模
  ['| `test/` | 33 | 154KB |', `| \`test/\` | ${testFiles.length} | ${(testSize / 1024).toFixed(1)}KB |`],
  // 缺陷 #7：「同 3988KB」是第 4 轮已修的分桶 bug 在文档里的残留
  // （实测两文件字节数不同：4083561 vs 4083592）
  ['| 7 | FINAL.epcb2 与 REDESIGN.epcb2 同 3988KB 不同 SHA256 | A | `version` | 不知道哪个是最终版 |',
   '| 7 | FINAL.epcb2（4083561B）与 REDESIGN.epcb2（4083592B）内容不同 | A | `version` | 不知道哪个是最终版 |'],
  // §4 标题的「8 类」→ 7 类（缺陷 #2 内部重复在当前数据上不成立）
  ['命中 8 类真实缺陷', '命中 7 类真实缺陷'],
  ['8 类真实缺陷', '7 类真实缺陷'],
])

console.log(log.join('\n'))
console.log(`\n未命中: ${missed} 处`)
if (missed > 0) { console.log('✘ 有未命中'); process.exitCode = 1 }
else console.log('✔ 全部命中')
