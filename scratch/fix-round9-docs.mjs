// 修第 9 轮评审的文档必修 2 + 建议项（避免 PowerShell 吃反引号）
import { readFileSync, writeFileSync, existsSync } from 'node:fs'

const ROOT = 'F:/lceda-forge'
const BT = String.fromCharCode(96) // 反引号

const edits = [
  // 必修 2：复检实际不含 api 类；version 实际阻断
  ['docs/KNOWN-LIMITS.md',
    '| 可提交性以**复检**为准 | 复检跑全部**阻断项**（BLOCKING：drc / netlist / net-pcb / drill-dedup / drill-count / deliverable / bom-pnp / format / connectivity / erc / version），不是全量 25 项 |',
    '| 可提交性以**复检 + 初次并集**为准 | 复检跑 8 项可离线跑的阻断项（drill-dedup / drill-count / deliverable / bom-pnp / format / connectivity / erc / version）；api 类（drc / netlist / net-pcb）离线跑不了，由 `finish()` 从**初次检查**并入 verdict —— 取并集，避免在线模式下 DRC 失败被静默丢弃 |'],
  ['docs/KNOWN-LIMITS.md',
    '| `version` 不算阻断 | 需要人工判断 |',
    '| `version` 既是阻断项也需人工确认 | 两份内容不同的源工程是真实交付事故 → 阻断；同时工具无法决定保留哪份 → 提示人工确认（`manual` 列表） |'],
  ['README.md',
    '`version` 等需人工判断的项不算阻断',
    '`version` 等需人工判断的项**同时也是阻断项**（两份内容不同的源工程是真实事故）'],
  ['scratch/gen-submission.mjs',
    '- `version` 需人工判断保留哪份，**不算阻断**',
    '- `version` 既是阻断项也需人工确认保留哪份'],
  // 建议 4：WIKI-INDEX island 数字
  ['docs/WIKI-INDEX.md',
    'USB 灯 612 个三角形 → 9 个连通分量',
    'USB 灯 624 个三角形 → 20 个连通分量'],
  // 建议 10：ci.yml 注释
  ['.github/workflows/ci.yml',
    'Unit tests (25 assertions)',
    'Unit tests'],
]

for (const [f, a, b] of edits) {
  const p = `${ROOT}/${f}`
  if (!existsSync(p)) { console.log(`  ⚠ 不存在: ${f}`); continue }
  let s = readFileSync(p, 'utf8')
  const n = s.split(a).length - 1
  if (n > 0) { s = s.split(a).join(b); writeFileSync(p, s, 'utf8'); console.log(`  ✔ ${f}（${n} 处）`) }
  else console.log(`  — ${f}: 未找到`)
}

// 建议 9：VALIDATION 的 netlist 断词（跨行）
{
  const p = `${ROOT}/docs/VALIDATION.md`
  let s = readFileSync(p, 'utf8')
  const broken = `- ${BT}bom${BT} / \n${BT.slice(0, 0)}etlist${BT}`
  const before = s
  // 通用：把「反引号 + 换行 + 残缺词」修回
  s = s.replace(new RegExp(`${BT}bom${BT} / \\n${BT}?etlist${BT}`, 'g'), `${BT}bom${BT} / ${BT}netlist${BT}`)
  if (s !== before) { writeFileSync(p, s, 'utf8'); console.log('  ✔ docs/VALIDATION.md: netlist 断词已修') }
  else console.log('  — docs/VALIDATION.md: 未找到断词（可能已修）')
}
