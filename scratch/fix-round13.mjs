// 第 13 轮：N2 / N3 + 建议项（严格模式）
import { readFileSync, writeFileSync, existsSync } from 'node:fs'

const ROOT = 'F:/lceda-forge'
const log = []
let missed = 0

function patch(f, pairs) {
  const p = `${ROOT}/${f}`
  if (!existsSync(p)) { log.push(`✘ 不存在: ${f}`); missed += 1; return }
  let s = readFileSync(p, 'utf8')
  const before = s
  for (const [a, b] of pairs) {
    if (s.includes(a)) s = s.split(a).join(b)
    else { log.push(`✘ ${f}: 未命中 ${JSON.stringify(a.slice(0, 55))}`); missed += 1 }
  }
  if (s !== before) { writeFileSync(p, s, 'utf8'); log.push(`✔ ${f}`) }
}

/* ── N2：§4 #7「同 3988KB」与当前代码/数据不符 ── */
// 实测 4083561B vs 4083592B（差 31 字节），version.js 已改精确字节分桶 →
// 该包现在只报 warn、status=pass，不再判为 error 缺陷。
patch('docs/SUBMISSION.md', [
  ['| 6 | FINAL.epcb2 与 REDESIGN.epcb2 同 3988KB 不同 SHA256 | A | `version` | 不知道哪个是最终版 |',
   '| 6 | 交付目录有 2 份内容不同的 .epcb2（4083561B / 4083592B，差 31 字节） | A | `version` | 不知道哪个是最终版（warn 级提示，不阻断） |'],
  // §4 表格编号跳号（1,3,4,5,6,7,8）→ 连续 1-7
  ['| 3 |', '| 2 |'],
  ['| 4 |', '| 3 |'],
  ['| 5 |', '| 4 |'],
  ['| 6 |', '| 5 |'],
  ['| 7 |', '| 6 |'],
  ['| 8 |', '| 7 |'],
])
patch('scratch/gen-submission.mjs', [
  ["L.push('| 6 | FINAL.epcb2 与 REDESIGN.epcb2 同 3988KB 不同 SHA256 | A | `version` | 不知道哪个是最终版 |')",
   "L.push('| 5 | 交付目录有 2 份内容不同的 .epcb2（4083561B / 4083592B，差 31 字节） | A | `version` | 不知道哪个是最终版（warn 级提示，不阻断） |')"],
  ["L.push('| 7 |", "L.push('| 6 |"],
  ["L.push('| 8 |", "L.push('| 7 |"],
])
patch('docs/VALIDATION.md', [
  ['大小相同（3988KB）但 SHA256 不同', '内容不同（4083561B / 4083592B，差 31 字节）'],
])
patch('src/checks/version.js', [
  ['同名不同哈希的重复文件 → **FAIL**（必须只留一份）',
   '同名不同哈希的重复文件 → **FAIL**（必须只留一份）；大小不同但内容不同的多份源工程 → WARN（无法判断哪份是最终版）'],
])

/* ── N3：§4.1「22 对」→ 实测 20 ── */
patch('docs/SUBMISSION.md', [
  ['修正后 22 对真实违规', '修正后 20 对真实违规'],
])
patch('scratch/gen-submission.mjs', [
  ['修正后 22 对真实违规', '修正后 20 对真实违规'],
])

/* ── 建议 5：15 个悬空焊盘 → 实测 12 ── */
patch('docs/SUBMISSION.md', [
  ['DRC 全零但有 15 个悬空焊盘', 'DRC 全零但有 12 个空网络焊盘'],
])

/* ── 建议 4：CI 硬编码 → 可核实表述 ── */
patch('docs/SUBMISSION.md', [
  ['CI 最近 5 次全部 success', '本地三条发布命令全绿（见 §15）'],
  ['29 次提交', '多轮交叉评审'],
])
patch('scratch/gen-submission.mjs', [
  ['CI 最近 5 次全部 success', '本地三条发布命令全绿（见 §15）'],
  ['29 次提交', '多轮交叉评审'],
])

console.log(log.join('\n'))
console.log(`\n未命中: ${missed} 处`)
if (missed > 0) { console.log('✘ 有未命中'); process.exitCode = 1 }
else console.log('✔ 全部命中')
