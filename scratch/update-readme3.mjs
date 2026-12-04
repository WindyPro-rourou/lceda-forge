// 在 README 加赛事提交报告入口 + 更新文档清单
import { readFileSync, writeFileSync } from 'node:fs'

const P = 'F:/lceda-forge/README.md'
let s = readFileSync(P, 'utf8')
const rep = (a, b) => { if (s.includes(a)) s = s.replace(a, b); else console.log('⚠ 未找到:', a.slice(0, 60)) }

// 1) 开头加提交报告链接
rep(
  '`#嘉立创EDA AI生态热身赛`',
  '`#嘉立创EDA AI生态热身赛`\n\n> 📄 **赛事提交报告**：[docs/SUBMISSION.md](docs/SUBMISSION.md) —— 全部数字由脚本真实运行采集，原始数据见 `research/submit-evidence.json`',
)

// 2) 文档章节加 SUBMISSION.md
rep(
  '> **真实项目验证报告**（3 个真实样本，命中 8 类真实缺陷）：\n> [docs/VALIDATION.md](docs/VALIDATION.md)',
  '> **真实项目验证报告**（3 个真实样本，命中 8 类真实缺陷）：\n> [docs/VALIDATION.md](docs/VALIDATION.md)\n>\n> **赛事提交报告**（硬指标 / 功能矩阵 / 缺陷清单 / 修复闭环 / 复现命令）：\n> [docs/SUBMISSION.md](docs/SUBMISSION.md)',
)

// 3) 目录结构加 SUBMISSION
rep(
  '├── docs/                   VALIDATION / KNOWN-LIMITS / COMPATIBILITY / WIKI-INDEX / VIDEO-SCRIPT',
  '├── docs/                   SUBMISSION（赛事提交报告）/ VALIDATION / KNOWN-LIMITS / COMPATIBILITY / WIKI-INDEX / VIDEO-SCRIPT',
)

writeFileSync(P, s, 'utf8')
console.log('✔ README.md 已更新')
console.log('  提交报告链接:', s.includes('docs/SUBMISSION.md'))
console.log('  目录结构:', s.includes('SUBMISSION（赛事提交报告）'))
