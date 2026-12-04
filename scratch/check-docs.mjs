// 文档一致性检查：找过期数字、确认新数字到位
import { readFileSync } from 'node:fs'

const files = ['README.md', 'skill/SKILL.md', 'docs/VALIDATION.md', 'docs/KNOWN-LIMITS.md', 'docs/WIKI-INDEX.md', 'docs/VIDEO-SCRIPT.md', 'docs/COMPATIBILITY.md']
const stale = [
  /18 项检查/, /19 项检查/, /20 项检查/, /8 项检查/,
  /44 个测试/, /129 个断言/, /138 个断言/, /148 个断言/, /159 个断言/,
  /166 个断言/, /186 个断言/, /195 个断言/, /219 个断言/,
  /`n/,
]

console.log('=== 过期内容扫描 ===')
let bad = 0
for (const f of files) {
  const s = readFileSync('F:/lceda-forge/' + f, 'utf8')
  const hits = []
  for (const re of stale) {
    const m = s.match(re)
    if (m) hits.push(m[0].replace('\n', '\\n'))
  }
  if (hits.length > 0) bad += 1
  console.log((hits.length ? '✘ ' : '✔ ') + f.padEnd(28) + (hits.length ? '过期: ' + hits.join(' | ') : ''))
}

console.log('\n=== 新数字到位情况 ===')
for (const f of files) {
  const s = readFileSync('F:/lceda-forge/' + f, 'utf8')
  const has234 = s.includes('234')
  const has21 = /21 项/.test(s)
  const hasClearance = s.includes('clearance') || s.includes('安全间距')
  console.log('  ' + f.padEnd(28) + ' 234=' + String(has234).padEnd(5) + ' 21项=' + String(has21).padEnd(5) + ' clearance=' + hasClearance)
}

console.log('\n=== 赛事标签 ===')
for (const f of files) {
  const s = readFileSync('F:/lceda-forge/' + f, 'utf8')
  console.log('  ' + f.padEnd(28) + (s.includes('#嘉立创EDA AI生态热身赛') ? '✔ 有' : '— 无'))
}
console.log('\n过期文件数:', bad)
