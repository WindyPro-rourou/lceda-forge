// 修「15 个悬空焊盘」→ 实测 12 个空网络焊盘（两处）
import { readFileSync, writeFileSync } from 'node:fs'

const ROOT = 'F:/lceda-forge'
const OLD = '真实项目出现过「DRC 全零但有 15 个悬空焊盘」。'
const NEW = '真实项目出现过「DRC 全零但有 12 个空网络焊盘」（样本 A 实测 `emptyNetPads = 12`）。'

let missed = 0
for (const f of ['docs/SUBMISSION.md', 'scratch/gen-submission.mjs']) {
  const p = `${ROOT}/${f}`
  let s = readFileSync(p, 'utf8')
  if (s.includes(OLD)) {
    s = s.split(OLD).join(NEW)
    writeFileSync(p, s, 'utf8')
    console.log(`✔ ${f}`)
  } else {
    console.log(`✘ ${f}: 未命中`)
    missed += 1
  }
}
if (missed > 0) process.exitCode = 1
