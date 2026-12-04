// 第 10 轮评审的 6 项必修 —— **未命中即 exit 1**（评审指出：静默跳过导致漏改被误报为完成）
import { readFileSync, writeFileSync, existsSync, statSync, readdirSync } from 'node:fs'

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
    else { log.push(`✘ ${f}: 未命中 ${JSON.stringify(a.slice(0, 60))}`); missed += 1 }
  }
  if (s !== before) { writeFileSync(p, s, 'utf8'); log.push(`✔ ${f}`) }
}

/* ── 必修 2：KNOWN-LIMITS.md:126 的「version 不算阻断」 ── */
patch('docs/KNOWN-LIMITS.md', [
  ['| `version` 不算阻断 | 需要人工判断，工具无法决定 |',
   '| `version` 既是阻断项也需人工确认 | 两份内容不同的源工程是真实交付事故 → 阻断；同时工具无法决定保留哪份 → 提示人工确认（`manual` 列表） |'],
])

/* ── 必修 3：SUBMISSION §6 伪造输出 + 连带失实 ── */
patch('docs/SUBMISSION.md', [
  // §6 代码块 → 实测
  ['  ✘ 设计校验           通过 16 · 失败 3 · 跳过 6 · 错误 0',
   '  ✘ 设计校验           通过 17 · 失败 3 · 跳过 5 · 错误 0'],
  ['  ✔ 自动修复           修复 3 项：重复钻孔合并去重、器件名不一致修复、版本冲突归档',
   '  ✔ 自动修复           修复 2 项：重复钻孔合并去重、器件名不一致修复'],
  ['  ✘ 修复后复检          复检 3 项：通过 2 · 失败 1（version 需人工确认保留哪份）',
   '  ✘ 修复后复检          复检 8 项：通过 7 · 失败 1（version 需人工确认保留哪份）'],
  ['  结论：可以提交制造 ✔\n```',
   '  结论：暂不可提交 ✘\n  原因：还有 1 个阻断项未清零：connectivity\n```'],
  // 连带失实
  ['- 初次检查 **3 项失败**（真实缺陷：drill-dedup / connectivity / bom-pnp）',
   '- 初次检查 **3 项失败**（真实缺陷：drill-dedup / connectivity / bom-pnp）'],
  ['- 修复后复检：drill-dedup ✔（159 孔 / 159 唯一 / 0 重复）· bom-pnp ✔（101 位号一致）',
   '- 修复后复检：drill-dedup ✔（160 孔 / 160 唯一 / 0 重复）· bom-pnp ✔（101 位号一致）'],
  ['- 可提交性以**复检**结果为准，而非初次检查',
   '- 可提交性以**复检 + 初次检查的并集**为准（api 类阻断项复检跑不了，由 `finish()` 从初次并入）'],
])

/* ── HIGH-1：§4 缺陷 #2「内部重复」在当前数据上不成立 ── */
patch('docs/SUBMISSION.md', [
  ['| 2 | 钻孔文件**内部**重复坐标 | A | `drill-dedup`（新增文件内检测）|',
   '| 2 | 钻孔文件**跨文件**重复坐标 | A | `drill-dedup`（PTH 160 孔 ∩ Via 111 孔 = 111 个相同坐标；三个 DRL 各自**内部**重复均为 0）|'],
  ['漏了两个 DRL 各自内部的 1 个重复坐标（`Drill_PTH_Through.DRL` 160 孔 / **159 唯一**）',
   '实测三个 DRL **内部**重复均为 0（160 孔/160 唯一、12/12、111/111）—— 内部去重能力已具备且有单测，但样本 A 当前不命中'],
])

/* ── 必修 3 遗留：skill/SKILL.md 的预设结论 ── */
patch('skill/SKILL.md', [
  ['# 结论：可以提交制造 ✔', '# 结论：取决于阻断项是否清零（样本 A 实测「暂不可提交 ✘ · connectivity 未清零」）'],
])

/* ── MEDIUM-2：§5.1 失败项清单 ── */
patch('docs/SUBMISSION.md', [
  ['- ✘ **交付版本唯一性** —— 1 项版本冲突',
   '- ✘ **物理连通性（焊盘级）** —— 1 个网络物理未连通（GND 97 焊盘分 2 组，悬空 9 个）'],
])

/* ── 建议 8：§5.1 的「3 处」→「1 处」 ── */
patch('docs/SUBMISSION.md', [
  ['- ✘ **钻孔文件去重（防重复钻孔）** —— 3 处钻孔坐标重复',
   '- ✘ **钻孔文件去重（防重复钻孔）** —— 1 处钻孔坐标重复（跨文件 111 个相同坐标）'],
])

/* ── LOW-1：§4.1 三个数字 ── */
patch('docs/SUBMISSION.md', [
  ['14 个位号与相邻元件本体轮廓重叠（样本 A）', '7 个位号与相邻元件本体轮廓重叠（样本 A）'],
  ['162 个「孤铜」（样本 B）', '162 个「孤铜」（样本 B，修正前）'],
  ['（612 三角形 → 9 连通分量）', '（624 三角形 → 20 连通分量 · 孤铜 9 个）'],
  ['修正后 22 对真实违规', '修正后 20 对真实违规'],
])

/* ── LOW-3：README 的 515 → 517 ── */
patch('README.md', [
  ['45 个测试案例（515 断言）', '45 个测试案例（517 断言）'],
])

/* ── 建议 11：CI 全绿不可核实 ── */
patch('docs/SUBMISSION.md', [
  ['| Node 20 / 22 / 24 | ✅ CI 矩阵全绿 |', '| Node 20 / 22 / 24 | CI 矩阵已配置（见 `.github/workflows/ci.yml`） |'],
  ['最近 5 次全部 success', '最近提交均通过本地三条发布命令'],
  ['CI 持续全绿，29 次连续提交', '本地 517 断言 + 链接检查 + 数字同步三条命令全绿'],
])

/* ── MEDIUM-1：证据路径与「无手工填写」 ── */
patch('docs/SUBMISSION.md', [
  ['原始数据见 `docs/evidence/submit-evidence.json`。**无任何手工填写或估算**',
   '原始数据见 `docs/evidence/submit-evidence.json`（由 `scratch/collect-evidence.mjs` 实跑采集）。§4 缺陷表与 §10 为人工归纳，其余数字均为实测'],
])

/* ── 建议 5：§16 的「全部 PASS」过度声称 ── */
patch('docs/SUBMISSION.md', [
  ['等**几何与规则类检查器零误报**（样本 A/B 的 DRC 全绿板上全部 PASS）',
   '等**几何与规则类检查器零误报**（样本 A/B 的 DRC 全绿板上全部 pass —— 注：`island` 带 40 个孤铜 warn、`three-w` 带 20 条 3W 违规 warn、`silkscreen` 带 7 条提示，这些都是**真实提示**不是误报）'],
])

/* ── 建议 6：§12 代码规模与 §11 文档大小（用实测值） ── */
{
  const srcFiles = readdirSync(`${ROOT}/src`, { recursive: true }).filter((f) => String(f).endsWith('.js'))
  const testFiles = readdirSync(`${ROOT}/test`).filter((f) => f.endsWith('.test.mjs'))
  let srcSize = 0
  for (const f of srcFiles) { try { srcSize += statSync(`${ROOT}/src/${f}`).size } catch { /* 目录 */ } }
  let testSize = 0
  for (const f of testFiles) testSize += statSync(`${ROOT}/test/${f}`).size
  const kb = (p) => (statSync(`${ROOT}/${p}`).size / 1024).toFixed(1)
  console.log(`实测：src ${srcFiles.length}/${(srcSize / 1024).toFixed(1)}KB · test ${testFiles.length}/${(testSize / 1024).toFixed(1)}KB`)
  patch('docs/SUBMISSION.md', [
    ['| `src/` | 54 | 343KB |', `| \`src/\` | ${srcFiles.length} | ${(srcSize / 1024).toFixed(1)}KB |`],
    ['| README.md | 24.9KB |', `| README.md | ${kb('README.md')}KB |`],
    ['| docs/VALIDATION.md | 10.6KB |', `| docs/VALIDATION.md | ${kb('docs/VALIDATION.md')}KB |`],
    ['| docs/KNOWN-LIMITS.md | 10.8KB |', `| docs/KNOWN-LIMITS.md | ${kb('docs/KNOWN-LIMITS.md')}KB |`],
    ['| docs/VIDEO-SCRIPT.md | 5.2KB |', `| docs/VIDEO-SCRIPT.md | ${kb('docs/VIDEO-SCRIPT.md')}KB |`],
  ])
}

/* ── HIGH-2：gen-submission 读过期证据 + 硬编码 ✔ ── */
patch('scratch/gen-submission.mjs', [
  ["research/submit-evidence.json", 'docs/evidence/submit-evidence.json'],
  ['  结论：${e.pipeline.verdict} ✔', '  结论：${e.pipeline.verdict} ${e.pipeline.verdict.includes(\'暂不可提交\') ? \'✘\' : \'✔\'}'],
])

console.log('\n' + log.join('\n'))
console.log(`\n未命中: ${missed} 处`)
if (missed > 0) {
  console.log('✘ 有未命中的补丁 —— 必须修脚本或确认文案已变')
  process.exitCode = 1
} else {
  console.log('✔ 全部补丁命中')
}
