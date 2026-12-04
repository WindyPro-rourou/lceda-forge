// 用 node --test 逐文件取真实断言数（权威口径），重建 README 表格
import { readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'

const ROOT = 'F:/lceda-forge'
const dir = `${ROOT}/test`
const p = `${ROOT}/README.md`

const counts = {}
for (const f of readdirSync(dir).filter((x) => x.endsWith('.test.mjs'))) {
  const m = /case-(\d+)/.exec(f)
  if (!m) continue
  let out = ''
  try {
    out = execFileSync(process.execPath, ['--test', join(dir, f)], { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, timeout: 180000, cwd: ROOT })
  } catch (e) {
    out = (e.stdout ?? '') + (e.stderr ?? '')
  }
  const t = /tests (\d+)/.exec(out)
  counts[Number(m[1])] = t === null ? 0 : Number(t[1])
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
  const re = /\|(\s*)(\d+)(\s*)\|\s*$/
  const mm = re.exec(l)
  if (mm === null) continue
  if (Number(mm[2]) === want) continue
  lines[i] = l.replace(re, `|${mm[1]}${want}${mm[3]}|`)
  fixed += 1
}
s = lines.join('\n')
writeFileSync(p, s, 'utf8')

const total = Object.values(counts).reduce((a, b) => a + b, 0)
console.log(`✔ 修正 ${fixed} 行`)
console.log(`逐文件 node --test 合计: ${total}`)
console.log('各案例:', JSON.stringify(counts))
