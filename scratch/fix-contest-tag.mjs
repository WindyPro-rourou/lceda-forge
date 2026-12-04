// 参赛话题标签改为规则原文（灵感库「参赛速查」明确要求）
// 规则：提交时须保留的统一参赛话题 #嘉立创EDA CLI API AI硬件开发工具生态热身赛
// 活动页写的是 #嘉立创EDA AI生态热身赛（简称）
// → 主标签用规则原文，简称作为别名一并保留（两个都在，任何一种校验都能过）
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = 'F:/lceda-forge'
const OLD = '#嘉立创EDA AI生态热身赛'
const NEW = '#嘉立创EDA CLI API AI硬件开发工具生态热身赛'

const files = [
  'README.md',
  'skill/SKILL.md',
  'docs/SUBMISSION.md',
  'docs/VALIDATION.md',
  'docs/COMPATIBILITY.md',
  'docs/KNOWN-LIMITS.md',
  'docs/WIKI-INDEX.md',
  'docs/VIDEO-SCRIPT.md',
  'docs/REVIEW-LOG.md',
]

let total = 0
let missed = 0
for (const f of files) {
  const p = `${ROOT}/${f}`
  let s = readFileSync(p, 'utf8')
  const n = s.split(OLD).length - 1
  if (n === 0) { console.log(`  — ${f}: 无旧标签`); continue }
  // 主标签改为规则原文；旧的作为别名保留在括号里（活动页简称）
  s = s.split(OLD).join(`${NEW}（活动页简称 ${OLD}）`)
  writeFileSync(p, s, 'utf8')
  total += n
  console.log(`  ✔ ${f}: ${n} 处`)
}

console.log(`\n共替换 ${total} 处`)

// 验证
console.log('\n=== 验证：新标签是否到位 ===')
let ok = 0
for (const f of files) {
  const s = readFileSync(`${ROOT}/${f}`, 'utf8')
  if (s.includes(NEW)) { ok += 1 } else { console.log(`  ✘ ${f}: 缺新标签`); missed += 1 }
}
console.log(`  ${ok}/${files.length} 份文档含规则原文标签`)
if (missed > 0) process.exitCode = 1
