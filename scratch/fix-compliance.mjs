// 第 15 轮合规审查的必修项（严格模式：未命中即 exit 1）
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
    else { log.push(`✘ ${f}: 未命中 ${JSON.stringify(a.slice(0, 60))}`); missed += 1 }
  }
  if (s !== before) { writeFileSync(p, s, 'utf8'); log.push(`✔ ${f}`) }
}

/* ── 必修 2：话题定性反了 —— 活动页正文标签是短标签 ── */
// 活动页「统一参赛话题」正文：#嘉立创EDA AI生态热身赛
// 灵感库「参赛速查」：#嘉立创EDA CLI API AI硬件开发工具生态热身赛
// → 两个并列，都不称「规则原文」
const OLD_TAG_NOTE = '#嘉立创EDA CLI API AI硬件开发工具生态热身赛（活动页简称 #嘉立创EDA AI生态热身赛）'
const NEW_TAG_NOTE = '#嘉立创EDA AI生态热身赛（活动页正文） / #嘉立创EDA CLI API AI硬件开发工具生态热身赛（灵感库参赛速查）'

for (const f of ['README.md', 'skill/SKILL.md', 'docs/SUBMISSION.md', 'docs/VALIDATION.md',
  'docs/COMPATIBILITY.md', 'docs/KNOWN-LIMITS.md', 'docs/WIKI-INDEX.md',
  'docs/VIDEO-SCRIPT.md', 'docs/REVIEW-LOG.md', 'docs/VIDEO-COMMANDS.md']) {
  patch(f, [[OLD_TAG_NOTE, NEW_TAG_NOTE]])
}
patch('scratch/gen-submission.mjs', [
  ["const TAG = '#嘉立创EDA CLI API AI硬件开发工具生态热身赛（活动页简称 #嘉立创EDA AI生态热身赛）'",
   `// **合规审查修正**：两个官方页面要求不一致 ——
 //   活动页「统一参赛话题」正文：#嘉立创EDA AI生态热身赛
 //   灵感库「参赛速查」：#嘉立创EDA CLI API AI硬件开发工具生态热身赛
 // → 两个并列保留，不称「规则原文」（原先定性反了）。
const TAG = '#嘉立创EDA AI生态热身赛（活动页正文） / #嘉立创EDA CLI API AI硬件开发工具生态热身赛（灵感库参赛速查）'`],
])

/* ── 建议 6：npm i -g lceda-forge 是 404（registry 无此包） ── */
patch('README.md', [
  ['npm i -g lceda-forge', '# 本项目未发布到 npm，直接 clone 运行：\ngit clone https://github.com/WindyPro-rourou/lceda-forge.git'],
])

/* ── 建议 9：README §7 目录结构补 action/ 与 scratch/ ── */
patch('README.md', [
  ['├── src/', '├── action/                GitHub Action（CI 里跑 lceda-forge）\n├── src/'],
  ['├── test/', '├── scratch/               一次性脚本（证据采集 / 文档生成 / 历史修复脚本）\n├── test/'],
])

/* ── 建议 11：README §9 的「Claude/GPT ✅」是推论非实测 ── */
patch('README.md', [
  ['纯 CLI，任意 Agent 可调用', '纯 CLI，已实测 DeepSeek + MiniMax（见 docs/COMPATIBILITY.md）'],
])

/* ── 低：VIDEO-COMMANDS 的本机临时路径（录屏会露馅） ── */
{
  const p = `${ROOT}/docs/VIDEO-COMMANDS.md`
  let s = readFileSync(p, 'utf8')
  const before = s
  s = s.replace(/F:\\dsh-admited\\data\\tmp\\[^\s\\]*/g, '<临时目录>')
  s = s.replace(/F:\/dsh-admited\/data\/tmp\/[^\s/]*/g, '<临时目录>')
  if (s !== before) { writeFileSync(p, s, 'utf8'); log.push('✔ docs/VIDEO-COMMANDS.md（本机路径脱敏）') }
  else log.push('— docs/VIDEO-COMMANDS.md: 无本机路径')
}

console.log(log.join('\n'))
console.log(`\n未命中: ${missed} 处`)
if (missed > 0) { console.log('✘ 有未命中'); process.exitCode = 1 }
else console.log('✔ 全部命中')
