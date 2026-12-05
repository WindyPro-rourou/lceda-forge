// 统一 516 → 533（4 处残留）+ 修 VIDEO-COMMANDS 的标签写法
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

// 516 → 533（实测 533/532/0/1）
patch('README.md', [['46 个测试案例（516 断言）', '46 个测试案例（533 断言）']])
patch('docs/SUBMISSION.md', [['（516/515/0/1 · 链接失效 0 · 残留 0）', '（533/532/0/1 · 链接失效 0 · 残留 0）']])
patch('docs/VALIDATION.md', [['| 测试断言 | 516 |', '| 测试断言 | 533 |']])
patch('docs/VIDEO-SCRIPT.md', [['# 确认 516 断言全绿', '# 确认 533 断言全绿']])

// VIDEO-COMMANDS 的单标签 → 双标签并列
patch('docs/VIDEO-COMMANDS.md', [
  ['`#嘉立创EDA CLI API AI硬件开发工具生态热身赛`',
   '`#嘉立创EDA AI生态热身赛`（活动页正文） / `#嘉立创EDA CLI API AI硬件开发工具生态热身赛`（灵感库参赛速查）'],
])
// VIDEO-SUBTITLES.srt 的字幕也统一
patch('docs/VIDEO-SUBTITLES.srt', [
  ['#嘉立创EDA CLI API AI硬件开发工具生态热身赛',
   '#嘉立创EDA AI生态热身赛  #嘉立创EDA CLI API AI硬件开发工具生态热身赛'],
])

console.log(log.join('\n'))
console.log(`\n未命中: ${missed} 处`)
if (missed > 0) { console.log('✘ 有未命中'); process.exitCode = 1 }
else console.log('✔ 全部命中')
