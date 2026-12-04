// 第 11 轮剩余必修 + 建议项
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
    else { log.push(`✘ ${f}: 未命中 ${JSON.stringify(a.slice(0, 50))}`); missed += 1 }
  }
  if (s !== before) { writeFileSync(p, s, 'utf8'); log.push(`✔ ${f}`) }
}

/* ── 必修 3：§4 缺陷 #2 + 159 脚注 ── */
patch('docs/SUBMISSION.md', [
  ['| 2 | 钻孔文件**内部**重复坐标 | A | `drill-dedup`（新增文件内检测） | 同上 |',
   '| 2 | 钻孔文件**跨文件**重复坐标 | A | `drill-dedup`（PTH 160 孔 ∩ Via 111 孔 = 111 个相同坐标；三个 DRL 各自内部重复均为 0） | 同上 |'],
  ['> （`Drill_PTH_Through.DRL` 160 孔 / 159 唯一）。',
   '> （实测三个 DRL **内部**重复均为 0：160 孔/160 唯一、12/12、111/111 —— 样本 A 命中的是**跨文件** 111 个相同坐标）。'],
])

/* ── 必修 7：KNOWN-LIMITS 的 netlist 断词 ── */
{
  const p = `${ROOT}/docs/KNOWN-LIMITS.md`
  let s = readFileSync(p, 'utf8')
  const before = s
  // 修复：反引号 + 换行 + 残缺词 → 完整词
  s = s.replace(/`bom`\s*\/\s*\n\s*etlist`/g, '`bom` / `netlist`')
  s = s.replace(/\n\s*etlist`/g, '\n`netlist`')
  if (s !== before) { writeFileSync(p, s, 'utf8'); log.push('✔ docs/KNOWN-LIMITS.md（netlist 断词）') }
  else log.push('— docs/KNOWN-LIMITS.md: 未找到断词')
}

/* ── 建议：数字统一 ── */
patch('docs/SUBMISSION.md', [
  // 焊盘 367 → 359
  ['367 焊盘', '359 焊盘'],
  // 缺陷 #1 的 110 → 111
  ['110 个相同坐标', '111 个相同坐标'],
  // §5.1 的「1 处」补跨文件口径
  ['- ✘ **钻孔文件去重（防重复钻孔）** —— 1 处钻孔坐标重复',
   '- ✘ **钻孔文件去重（防重复钻孔）** —— 1 处钻孔坐标重复（跨文件 111 个相同坐标）'],
  // §16「全部 PASS」→ 区分 pass 与带 warn
  ['（样本 A/B 的 DRC 全绿板上全部 PASS）',
   '（样本 A/B 的 DRC 全绿板上全部 pass —— 注：`island` 带 40 个孤铜 warn、`three-w` 带 20 条 3W 违规 warn、`silkscreen` 带 7 条提示，这些都是**真实提示**不是误报）'],
])

patch('docs/VALIDATION.md', [
  ['367 焊盘', '359 焊盘'],
  ['110 个相同坐标', '111 个相同坐标'],
  ['| 测试断言 | 515 |', '| 测试断言 | 516 |'],
])
patch('docs/VIDEO-SCRIPT.md', [
  ['确认 515 断言全绿', '确认 516 断言全绿'],
  ['110 个相同坐标', '111 个相同坐标'],
])
patch('README.md', [
  ['517 断言', '516 断言'],
  ['110 个相同坐标', '111 个相同坐标'],
])

/* ── 建议：Case 43 的两处 }|| 竖线转义 ── */
patch('README.md', [
  ['}|| 不丢记录', '}‖ 不丢记录'],
  ['body 含 }||', 'body 含 }‖'],
])

console.log(log.join('\n'))
console.log(`\n未命中: ${missed} 处`)
if (missed > 0) { console.log('✘ 有未命中'); process.exitCode = 1 }
else console.log('✔ 全部命中')
