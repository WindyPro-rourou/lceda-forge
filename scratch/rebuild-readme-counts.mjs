// 重建 README 测试表的断言数列（评审指出 25 处不符）
import { readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = 'F:/lceda-forge'
const dir = `${ROOT}/test`
const p = `${ROOT}/README.md`

const counts = {}
for (const f of readdirSync(dir).filter((x) => x.endsWith('.test.mjs'))) {
  const m = /case-(\d+)/.exec(f)
  if (!m) continue
  counts[Number(m[1])] = (readFileSync(join(dir, f), 'utf8').match(/\btest\(/g) ?? []).length
}

let s = readFileSync(p, 'utf8')
const lines = s.split('\n')
let fixed = 0
for (let i = 0; i < lines.length; i++) {
  const l = lines[i]
  const m = /\*\*Case (\d+)/.exec(l)
  if (!m) continue
  const n = Number(m[1])
  const want = counts[n]
  if (want === undefined) continue
  // 末列是断言数：`| ... | N |`
  const re = /\|(\s*)(\d+)(\s*)\|\s*$/
  const mm = re.exec(l)
  if (mm === null) continue
  const got = Number(mm[2])
  if (got === want) continue
  lines[i] = l.replace(re, `|${mm[1]}${want}${mm[3]}|`)
  fixed += 1
}
s = lines.join('\n')
writeFileSync(p, s, 'utf8')
console.log(`✔ 修正 ${fixed} 行断言数`)
const total = Object.values(counts).reduce((a, b) => a + b, 0)
console.log(`实测断言总数: ${total}`)
