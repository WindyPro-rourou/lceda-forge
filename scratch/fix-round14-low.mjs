// 修评审签核时建议的 5 项 LOW（根因：gen-submission 模板串未随 fix-round10/13 同步）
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
    else { log.push(`✘ ${f}: 未命中 ${JSON.stringify(a.slice(0, 60))}`); missed += 1 }
  }
  if (s !== before) { writeFileSync(p, s, 'utf8'); log.push(`✔ ${f}`) }
}

/* ── LOW-1：island 612→9 应为 624→20（样本 B 实测） ── */
patch('scratch/gen-submission.mjs', [
  ['（612 三角形 → 9 连通分量）', '（624 三角形 → 20 连通分量 · 孤铜 9 个）'],
])
patch('docs/SUBMISSION.md', [
  ['（612 三角形 → 9 连通分量）', '（624 三角形 → 20 连通分量 · 孤铜 9 个）'],
])
patch('src/checks/island.js', [
  ['612 个三角形 → 8 个连通分量', '624 个三角形 → 20 个连通分量'],
])

/* ── LOW-2：silkscreen 14 → 实测 7 ── */
patch('scratch/gen-submission.mjs', [
  ['14 个位号与相邻元件本体轮廓重叠（样本 A）', '7 个位号与相邻元件本体轮廓重叠（样本 A）'],
])
patch('docs/SUBMISSION.md', [
  ['14 个位号与相邻元件本体轮廓重叠（样本 A）', '7 个位号与相邻元件本体轮廓重叠（样本 A）'],
])

/* ── INFO-3：§16「CI 持续全绿，29 次连续提交」不可核实 ── */
patch('scratch/gen-submission.mjs', [
  ['- **CI 持续全绿**，29 次连续提交',
   '- **本地三条发布命令全绿**（516/515/0/1 · 链接失效 0 · 残留 0）'],
])
patch('docs/SUBMISSION.md', [
  ['- **CI 持续全绿**，29 次连续提交',
   '- **本地三条发布命令全绿**（516/515/0/1 · 链接失效 0 · 残留 0）'],
])

/* ── INFO-4：「无任何手工填写或估算」与实际不符 ── */
patch('scratch/gen-submission.mjs', [
  ['无任何手工填写或估算',
   '§4 缺陷表 / §4.1 / §10 / §14 为人工归纳，其余数字均为实测'],
])
patch('docs/SUBMISSION.md', [
  ['无任何手工填写或估算',
   '§4 缺陷表 / §4.1 / §10 / §14 为人工归纳，其余数字均为实测'],
])

/* ── LOW-5：VALIDATION.md:63 样本 D「45 行」→ 实测 46 行 ── */
patch('docs/VALIDATION.md', [
  ['45 行全部有立创编号', '46 行全部有立创编号'],
])

console.log(log.join('\n'))
console.log(`\n未命中: ${missed} 处`)
if (missed > 0) { console.log('✘ 有未命中'); process.exitCode = 1 }
else console.log('✔ 全部命中')
