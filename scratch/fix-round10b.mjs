// 第 10 轮第 2 批：补齐 9 处未命中（用实际文案）
import { readFileSync, writeFileSync, existsSync, statSync } from 'node:fs'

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

const kb = (p) => (statSync(`${ROOT}/${p}`).size / 1024).toFixed(1)

patch('docs/SUBMISSION.md', [
  // 行 189：初次检查失败项明细
  ['- 初次检查 **3 项失败**（真实缺陷）',
   '- 初次检查 **3 项失败**（真实缺陷：drill-dedup / connectivity / bom-pnp）'],
  // 行 100：§4 缺陷 #2 —— 内部重复在当前数据上不成立
  ['| 2 | 钻孔文件**内部**重复坐标 | A | `drill-dedup`（新增文件内检测） | 同上 |',
   '| 2 | 钻孔文件**跨文件**重复坐标 | A | `drill-dedup`（PTH 160 孔 ∩ Via 111 孔 = 111 个相同坐标） | 同上 |'],
  // 行 108-109：159 唯一是旧数据
  ['> **第 2 类是本轮新增**：`drill-dedup` 原先只查跨文件重复，漏了两个 DRL 各自内部的 1 个重复坐标',
   '> **第 2 类是本轮新增**：`drill-dedup` 原先只查跨文件重复；文件内去重能力也已具备（有单测）'],
  ['> （`Drill_PTH_Through.DRL` 160 孔 / 159 唯一）。',
   '> （实测三个 DRL **内部**重复均为 0：160 孔/160 唯一、12/12、111/111 —— 样本 A 当前不命中内部重复，命中的是**跨文件** 111 个相同坐标）。'],
  // 行 346：CI 不可核实
  ['- **CI 持续全绿**，29 次连续提交',
   '- **本地三条发布命令全绿**（517 断言 / 链接检查 / 数字同步）'],
  // 行 10：证据路径 + 「无手工填写」
  ['> 原始数据见 `research/submit-evidence.json`。无任何手工填写或估算。',
   '> 原始数据见 `docs/evidence/submit-evidence.json`（由 `scratch/collect-evidence.mjs` 实跑采集）。§4 缺陷表与 §10 为人工归纳，其余数字均为实测。'],
  // §11 文档大小（实测值）
  ['| README.md | 24.9KB |', `| README.md | ${kb('README.md')}KB |`],
  ['| docs/VALIDATION.md | 10.6KB |', `| docs/VALIDATION.md | ${kb('docs/VALIDATION.md')}KB |`],
  ['| docs/KNOWN-LIMITS.md | 10.8KB |', `| docs/KNOWN-LIMITS.md | ${kb('docs/KNOWN-LIMITS.md')}KB |`],
  ['| docs/VIDEO-SCRIPT.md | 5.2KB |', `| docs/VIDEO-SCRIPT.md | ${kb('docs/VIDEO-SCRIPT.md')}KB |`],
])

console.log(log.join('\n'))
console.log(`\n未命中: ${missed} 处`)
if (missed > 0) { console.log('✘ 有未命中'); process.exitCode = 1 }
else console.log('✔ 全部命中')
