// 第 12 轮：5 项必修（严格模式，未命中即 exit 1）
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

/* ── 必修 2：gen-submission 删掉不存在的缺陷 #2 + 矛盾脚注 ── */
patch('scratch/gen-submission.mjs', [
  // 缺陷 #2 行：与 #1 是同一个缺陷（都是 drill-dedup 跨文件 111）→ 删除
  ["  L.push('| 2 | 钻孔文件**内部**重复坐标 | A | `drill-dedup`（新增文件内检测） | 同上 |')\n", ''],
  // 矛盾脚注（「漏了 1 个重复坐标」+「实测内部重复均为 0」）
  ["  L.push('> **第 2 类是本轮新增**：`drill-dedup` 原先只查跨文件重复，漏了两个 DRL 各自内部的 1 个重复坐标')\n", ''],
  ["  L.push('> （实测三个 DRL 内部重复均为 0）。')\n", ''],
])

/* ── 必修 2 续：SUBMISSION.md 同步（gen 会覆盖，但先修当前状态） ── */
patch('docs/SUBMISSION.md', [
  ['| 2 | 钻孔文件**内部**重复坐标 | A | `drill-dedup`（新增文件内检测） | 同上 |\n', ''],
  ['> **第 2 类是本轮新增**：`drill-dedup` 原先只查跨文件重复，漏了两个 DRL 各自内部的 1 个重复坐标\n', ''],
  ['> （实测三个 DRL 内部重复均为 0）。\n', ''],
  // 缺陷编号顺延（3→2、4→3 …）
  ['| 3 |', '| 2 |'],
  ['| 4 |', '| 3 |'],
  ['| 5 |', '| 4 |'],
  ['| 6 |', '| 5 |'],
  ['| 7 |', '| 6 |'],
  ['| 8 |', '| 7 |'],
])

/* ── 必修 3：KNOWN-LIMITS 断词（L81-82 / L91-92） ── */
{
  const p = `${ROOT}/docs/KNOWN-LIMITS.md`
  let s = readFileSync(p, 'utf8')
  const before = s
  // 修：行尾空格 + 换行 + 反引号开头（表格行被劈开）
  s = s.replace(/还提供 \n`netlist`/g, '还提供 `netlist`')
  s = s.replace(/打样回来错板 \| \n`netlist`/g, '打样回来错板 | `netlist`')
  // 通用：行尾空白 + 换行 + 反引号 → 合并
  s = s.replace(/[ \t]+\n(`)/g, ' $1')
  if (s !== before) { writeFileSync(p, s, 'utf8'); log.push('✔ docs/KNOWN-LIMITS.md（断词）') }
  else { log.push('✘ docs/KNOWN-LIMITS.md: 未找到断词'); missed += 1 }
}

/* ── 必修 4：110 → 111（VALIDATION:91 / SKILL:108） ── */
patch('docs/VALIDATION.md', [
  ['110 处重复钻孔', '111 处重复钻孔'],
])
patch('skill/SKILL.md', [
  ['✘ 110 重复钻孔', '✘ 111 个相同坐标'],
])

/* ── 必修 5：§16「全部 PASS」 ── */
patch('docs/SUBMISSION.md', [
  ['（样本 A/B 的 DRC 全绿板上全部 PASS）',
   '（样本 A/B 的 DRC 全绿板上全部 pass —— 注：`island` 带 40 个孤铜 warn、`three-w` 带 20 条 3W 违规 warn、`silkscreen` 带 7 条提示，这些都是**真实提示**不是误报）'],
])

/* ── 建议：VIDEO-SCRIPT / COMPATIBILITY 的 `ode src/cli.js` 断词 ── */
for (const f of ['docs/VIDEO-SCRIPT.md', 'docs/COMPATIBILITY.md']) {
  const p = `${ROOT}/${f}`
  let s = readFileSync(p, 'utf8')
  const before = s
  s = s.replace(/\node src\/cli\.js/g, '\nnode src/cli.js')
  s = s.replace(/^ode src\/cli\.js/gm, 'node src/cli.js')
  if (s !== before) { writeFileSync(p, s, 'utf8'); log.push(`✔ ${f}（ode → node）`) }
}

/* ── 建议：README Case 43 的 }‖ 改回 }|| （用 HTML 实体避免破表格） ── */
patch('README.md', [
  ['id 含 }‖ 不丢记录', 'id 含 }&#124;&#124; 不丢记录'],
  ['body 含 }‖', 'body 含 }&#124;&#124;'],
])

console.log(log.join('\n'))
console.log(`\n未命中: ${missed} 处`)
if (missed > 0) { console.log('✘ 有未命中'); process.exitCode = 1 }
else console.log('✔ 全部命中')
