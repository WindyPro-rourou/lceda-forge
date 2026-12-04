// 校验 README 测试表的断言数与实测一致（评审指出 15 处不符）
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = 'F:/lceda-forge'
const dir = `${ROOT}/test`

// 实测：每个文件的 test() 调用数（与 node --test 的 tests 计数口径一致）
const counts = {}
for (const f of readdirSync(dir).filter((x) => x.endsWith('.test.mjs'))) {
  const m = /case-(\d+)/.exec(f)
  if (!m) continue
  counts[Number(m[1])] = (readFileSync(join(dir, f), 'utf8').match(/\btest\(/g) ?? []).length
}

const readme = readFileSync(`${ROOT}/README.md`, 'utf8')
const lines = readme.split('\n')
let bad = 0
let checked = 0
for (let i = 0; i < lines.length; i++) {
  const l = lines[i]
  const m = /\*\*Case (\d+)/.exec(l)
  if (!m) continue
  const n = Number(m[1])
  // 末列是断言数
  const cells = l.split('|').map((c) => c.trim()).filter((c) => c !== '')
  const last = cells[cells.length - 1]
  const got = Number(last)
  if (!Number.isFinite(got)) continue
  checked += 1
  const want = counts[n]
  if (want === undefined) { console.log(`  ⚠ Case ${n}: 无对应测试文件`); continue }
  if (got !== want) {
    console.log(`  ✘ Case ${n} (行 ${i + 1}): README=${got} 实测=${want}`)
    bad += 1
  }
}

const inReadme = new Set([...readme.matchAll(/\*\*Case (\d+)/g)].map((x) => Number(x[1])))
const missing = Object.keys(counts).map(Number).filter((n) => !inReadme.has(n)).sort((a, b) => a - b)

console.log(`\n检查 ${checked} 行 · 不符 ${bad} 处`)
console.log(`表格缺: ${missing.length > 0 ? missing.join(', ') : '无'}`)
const total = Object.values(counts).reduce((a, b) => a + b, 0)
console.log(`实测断言总数: ${total}`)
if (bad > 0 || missing.length > 0) process.exitCode = 1
