// 第 13 轮第 2 批：补齐 5 处未命中（用实际文案）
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
    else { log.push(`✘ ${f}: 未命中 ${JSON.stringify(a.slice(0, 55))}`); missed += 1 }
  }
  if (s !== before) { writeFileSync(p, s, 'utf8'); log.push(`✔ ${f}`) }
}

// N2：§4 #7「同 3988KB」→ 实测 4083561B / 4083592B（差 31 字节），version.js 已改精确字节分桶
// → 该包现在只报 warn、status=pass，不再判为 error 缺陷
patch('docs/SUBMISSION.md', [
  ['| 6 | FINAL.epcb2 与 REDESIGN.epcb2 同 3988KB 不同 SHA256 | A | `version` | 不知道哪个是最终版 |',
   '| 6 | 交付目录有 2 份内容不同的 .epcb2（4083561B / 4083592B，差 31 字节） | A | `version` | 不知道哪个是最终版（warn 级提示，不阻断） |'],
  ['| CI | 持续全绿 | **最近 5 次全部 success** | ✅ |',
   '| CI | 矩阵已配置 | 本地三条发布命令全绿（见 §15） | ✅ |'],
])
patch('scratch/gen-submission.mjs', [
  ["L.push('| 6 | FINAL.epcb2 与 REDESIGN.epcb2 同 3988KB 不同 SHA256 | A | `version` | 不知道哪个是最终版 |')",
   "L.push('| 6 | 交付目录有 2 份内容不同的 .epcb2（4083561B / 4083592B，差 31 字节） | A | `version` | 不知道哪个是最终版（warn 级提示，不阻断） |')"],
  ["L.push('| CI | 持续全绿 | **最近 5 次全部 success** | ✅ |')",
   "L.push('| CI | 矩阵已配置 | 本地三条发布命令全绿（见 §15） | ✅ |')"],
])
// version.js 文件头注释：与当前实现对齐（精确字节分桶）
patch('src/checks/version.js', [
  [' *   - 同名不同哈希的重复文件 → FAIL（必须只留一份）',
   ' *   - 同名不同哈希的重复文件 → FAIL（必须只留一份）\n *   - 大小不同但内容不同的多份源工程 → WARN（无法判断哪份是最终版，不阻断）'],
])

console.log(log.join('\n'))
console.log(`\n未命中: ${missed} 处`)
if (missed > 0) { console.log('✘ 有未命中'); process.exitCode = 1 }
else console.log('✔ 全部命中')
