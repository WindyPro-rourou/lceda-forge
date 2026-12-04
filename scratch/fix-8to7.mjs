// 补齐「8 类」→「7 类」（多种格式）
import { readFileSync, writeFileSync } from 'node:fs'

const ROOT = 'F:/lceda-forge'
const log = []
let missed = 0

function patch(f, pairs) {
  const p = `${ROOT}/${f}`
  let s = readFileSync(p, 'utf8')
  const before = s
  for (const [a, b] of pairs) {
    if (s.includes(a)) s = s.split(a).join(b)
    else { log.push(`✘ ${f}: 未命中 ${JSON.stringify(a.slice(0, 50))}`); missed += 1 }
  }
  if (s !== before) { writeFileSync(p, s, 'utf8'); log.push(`✔ ${f}`) }
}

// gen-submission 里的「8 类」
patch('scratch/gen-submission.mjs', [
  ['**8 类**（见 §4）', '**7 类**（见 §4）'],
  ['## 4. 真实缺陷命中（8 类）', '## 4. 真实缺陷命中（7 类）'],
])

// 其它文档里的「8 类」
patch('docs/SUBMISSION.md', [
  ['**8 类**（见 §4）', '**7 类**（见 §4）'],
  ['## 4. 真实缺陷命中（8 类）', '## 4. 真实缺陷命中（7 类）'],
  ['命中 **8 类真实缺陷**', '命中 **7 类真实缺陷**'],
  ['8 类缺陷 / 安全间距实测', '7 类缺陷 / 安全间距实测'],
])
patch('docs/VALIDATION.md', [
  ['八类', '七类'],
  ['| 8 |', '| 7 |'],
  ['8 类缺陷', '7 类缺陷'],
  ['命中 8 类', '命中 7 类'],
])
patch('skill/SKILL.md', [
  ['8 类真实缺陷', '7 类真实缺陷'],
  ['8 类缺陷', '7 类缺陷'],
  ['命中 8 类', '命中 7 类'],
])
patch('docs/VIDEO-SCRIPT.md', [
  ['8 类真实缺陷', '7 类真实缺陷'],
  ['8 类缺陷', '7 类缺陷'],
  ['命中 8 类', '命中 7 类'],
])

console.log(log.join('\n'))
console.log(`\n未命中: ${missed} 处`)

// 扫一遍剩余
console.log('\n=== 全仓剩余「8 类」 ===')
for (const f of ['docs/SUBMISSION.md', 'docs/VALIDATION.md', 'skill/SKILL.md', 'docs/VIDEO-SCRIPT.md', 'README.md', 'scratch/gen-submission.mjs']) {
  const s = readFileSync(`${ROOT}/${f}`, 'utf8')
  s.split('\n').forEach((l, i) => {
    if (/8 类|八类/.test(l)) console.log(`  ${f}:${i + 1}  ${l.trim().slice(0, 80)}`)
  })
}
