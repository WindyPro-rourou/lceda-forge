// 给关键文档补赛事标签 + 补 234/21 项数字
import { readFileSync, writeFileSync } from 'node:fs'

const TAG = '#嘉立创EDA AI生态热身赛'

for (const f of ['skill/SKILL.md', 'docs/VALIDATION.md', 'docs/COMPATIBILITY.md', 'docs/KNOWN-LIMITS.md', 'docs/WIKI-INDEX.md']) {
  const p = 'F:/lceda-forge/' + f
  let s = readFileSync(p, 'utf8')
  if (s.includes(TAG)) { console.log(f + ': 已有标签'); continue }
  // 在第一个标题行后插入标签行
  const lines = s.split('\n')
  let inserted = false
  for (let i = 0; i < lines.length; i++) {
    if (/^# /.test(lines[i])) {
      lines.splice(i + 1, 0, '', `> \`${TAG}\``)
      inserted = true
      break
    }
  }
  if (!inserted) lines.unshift(`> \`${TAG}\``, '')
  s = lines.join('\n')
  writeFileSync(p, s, 'utf8')
  console.log(f + ': 已加标签')
}

// SKILL.md 补 234 断言与 21 项
{
  const p = 'F:/lceda-forge/skill/SKILL.md'
  let s = readFileSync(p, 'utf8')
  if (!s.includes('234')) {
    s += '\n## 10. 规模\n\n- **21 项校验**（其中 16 项纯文件、不需要连接 EDA）\n- **234 个测试断言 / 29 个测试案例**\n- **3 个真实交付包验证**，命中 **8 类真实缺陷**\n- 14 个 CLI 命令\n'
    writeFileSync(p, s, 'utf8')
    console.log('SKILL.md: 已补规模章节')
  }
}

// VALIDATION.md 补规模数字
{
  const p = 'F:/lceda-forge/docs/VALIDATION.md'
  let s = readFileSync(p, 'utf8')
  if (!s.includes('234')) {
    s += '\n## 5. 验证规模\n\n| 项 | 数量 |\n|---|---|\n| 检查项 | 21 |\n| 测试断言 | 234 |\n| 测试案例 | 29 |\n| 真实交付包样本 | 3 |\n| 命中真实缺陷类 | 8 |\n'
    writeFileSync(p, s, 'utf8')
    console.log('VALIDATION.md: 已补规模章节')
  }
}

console.log('\n=== 最终扫描 ===')
const files = ['README.md', 'skill/SKILL.md', 'docs/VALIDATION.md', 'docs/KNOWN-LIMITS.md', 'docs/WIKI-INDEX.md', 'docs/VIDEO-SCRIPT.md', 'docs/COMPATIBILITY.md']
for (const f of files) {
  const s = readFileSync('F:/lceda-forge/' + f, 'utf8')
  const flags = []
  if (!s.includes(TAG)) flags.push('无标签')
  if (s.includes('`n')) flags.push('有`n残留')
  if (/219 个断言|186 个断言|166 个断言/.test(s)) flags.push('断言数过期')
  console.log('  ' + (flags.length ? '✘ ' : '✔ ') + f.padEnd(28) + flags.join(' '))
}
