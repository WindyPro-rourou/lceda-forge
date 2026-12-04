// 修第 9 轮评审的剩余建议项
import { readFileSync, writeFileSync, existsSync, statSync, readdirSync } from 'node:fs'

const ROOT = 'F:/lceda-forge'
const log = []

function patch(f, pairs) {
  const p = `${ROOT}/${f}`
  if (!existsSync(p)) { log.push(`⚠ 不存在: ${f}`); return }
  let s = readFileSync(p, 'utf8')
  const before = s
  for (const [a, b] of pairs) {
    if (s.includes(a)) s = s.split(a).join(b)
    else log.push(`⚠ ${f}: 未找到 ${JSON.stringify(a.slice(0, 50))}`)
  }
  if (s !== before) { writeFileSync(p, s, 'utf8'); log.push(`✔ ${f}`) }
}

// 建议 5：过度声称「全部 PASS」→ 区分 pass 与 pass 但带 warn
patch('docs/SUBMISSION.md', [
  ['等**几何与规则类检查器零误报**（样本 A/B 的 DRC 全绿板上全部 PASS）',
   '等**几何与规则类检查器零误报**（样本 A/B 的 DRC 全绿板上全部 pass —— 注：`island` 带 40 个孤铜 warn、`three-w` 带 20 条 3W 违规 warn，这些都是**真实提示**不是误报）'],
])

// 建议 7：README 的 110 → 111 + 补第 3 项失败
patch('README.md', [
  ['# ✘ 110 重复钻孔 + 3 个器件名不一致',
   '# ✘ 111 个相同坐标 + 3 个器件名不一致 + 1 个网络物理未连通'],
])

// 建议 8：§5.1 的「3 处钻孔坐标重复」→ 与实测 summary 统一
patch('docs/SUBMISSION.md', [
  ['- ✘ **钻孔文件去重（防重复钻孔）** —— 3 处钻孔坐标重复',
   '- ✘ **钻孔文件去重（防重复钻孔）** —— 1 处钻孔坐标重复（跨文件 111 个相同坐标）'],
])

// 建议 6：文档大小与代码规模（用实测值）
const kb = (p) => (statSync(p).size / 1024).toFixed(1)
const srcFiles = readdirSync(`${ROOT}/src`, { recursive: true }).filter((f) => f.endsWith('.js'))
const testFiles = readdirSync(`${ROOT}/test`).filter((f) => f.endsWith('.test.mjs'))
let srcSize = 0
for (const f of srcFiles) { try { srcSize += statSync(`${ROOT}/src/${f}`).size } catch { /* 目录 */ } }
let testSize = 0
for (const f of testFiles) testSize += statSync(`${ROOT}/test/${f}`).size

console.log(`实测：src ${srcFiles.length} 文件 / ${(srcSize / 1024).toFixed(1)}KB · test ${testFiles.length} 文件 / ${(testSize / 1024).toFixed(1)}KB`)
console.log(`README.md ${kb(`${ROOT}/README.md`)}KB`)

patch('docs/SUBMISSION.md', [
  ['| `src/` | 54 | 343KB |', `| \`src/\` | ${srcFiles.length} | ${(srcSize / 1024).toFixed(1)}KB |`],
  ['| `test/` | 45 | 272.9KB |', `| \`test/\` | ${testFiles.length} | ${(testSize / 1024).toFixed(1)}KB |`],
  ['| README.md | 24.9KB |', `| README.md | ${kb(`${ROOT}/README.md`)}KB |`],
])

// 建议 11：CI 全绿不可核实 → 改为「已配置」
patch('docs/SUBMISSION.md', [
  ['Node 20 / 22 / 24 ✅ CI 矩阵全绿', 'Node 20 / 22 / 24 · CI 矩阵已配置（见 `.github/workflows/ci.yml`）'],
])

console.log(log.join('\n'))
