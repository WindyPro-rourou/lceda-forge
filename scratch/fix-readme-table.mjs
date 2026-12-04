// README 测试表补 6 个新案例（40-45）+ 修 Case 09 的未转义竖线
import { readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = 'F:/lceda-forge'
const p = `${ROOT}/README.md`
let s = readFileSync(p, 'utf8')

// 每个案例的标题与覆盖点（人工归纳，与文件头注释一致）
const META = {
  40: ['评审驱动的高危修复回归', '大数组不爆栈 / NaN 光圈过滤 / trackRuleOf null 契约 / 三线宽 null 拒绝 / 铜层正则一致 / GND 正则无 \\b / 高速后缀 / isTestNet / 电阻正则'],
  41: ['xlsx 解析健壮性 + CRLF + 假 PASS', '自闭合 <c/> 不吞后格 / 立创编号不丢列 / colToIndex 上限 / 超限列不耗内存 / CRLF 检出 / LF 不误报 / BOM 缺 MPN 列 skip'],
  42: ['网表格式双支持', 'parseNetlistAuto 识别 JSON 与 Protel2 / 垃圾输入 unknown / 两种格式网络名一致 / JSON 网表能对账 / 0 网络 → skip 不假 PASS / 空引脚记录'],
  43: ['epcb2 分隔符 + 矩形铺铜', 'id 含 }|| 不丢记录 / body 含 }|| / 转义引号 / findSeparator 跳字符串内 / R 矩形语义（y 是底边）/ C 圆离散 / L 不回归'],
  44: ['第 5 轮评审的 CRITICAL 回归', '大焊盘 ≥164mil 不漏判 / POUR 设计区域不参与 union / T 型连接 / 顺序无关 / 长斜线压焊盘 / island quant / version 恢复 error / fixVersion 精确字节 / bom-pnp 全空 skip'],
  45: ['第 6 轮评审的 5 项必修', 'C6 bom 规则 12 用例 api/file 一致 / judgeBomRow 共享 / polyBBox R-aware / R 语义（y 底边）/ C 圆 / normalizeSheetPath 三种 Target / unescapeXml'],
}

const dir = `${ROOT}/test`
const counts = {}
for (const f of readdirSync(dir).filter((x) => x.endsWith('.test.mjs'))) {
  const m = /case-(\d+)/.exec(f)
  if (!m) continue
  counts[Number(m[1])] = (readFileSync(join(dir, f), 'utf8').match(/\btest\(/g) ?? []).length
}

const rows = []
for (const n of [40, 41, 42, 43, 44, 45]) {
  if (s.includes(`**Case ${n} `)) { console.log(`  — Case ${n} 已在表里`); continue }
  const [title, cover] = META[n]
  const file = readdirSync(dir).find((x) => x.startsWith(`case-${n}-`))
  if (file === undefined) { console.log(`  ✘ Case ${n} 文件不存在`); continue }
  rows.push(`| **Case ${n} · ${title}** | \`test/${file}\` | ${cover} | ${counts[n]} |`)
}

if (rows.length > 0) {
  const anchor = '| **Case 39 · runChecks 编排层与 export/order/apply/verify 的 CLI 覆盖**'
  const idx = s.indexOf(anchor)
  if (idx === -1) { console.log('✘ 找不到 Case 39 行'); process.exitCode = 1 }
  else {
    const lineEnd = s.indexOf('\n', idx)
    s = s.slice(0, lineEnd + 1) + rows.join('\n') + '\n' + s.slice(lineEnd + 1)
    console.log(`✔ 追加 ${rows.length} 行`)
  }
}

// 修 Case 09 的未转义竖线（破坏 Markdown 表格）
const before = s
s = s.replace(/(Case 09[^\n]*?)行尾缺 \|/g, '$1行尾缺 \\|')
if (s !== before) console.log('✔ Case 09 竖线已转义')
else console.log('  — Case 09 竖线未找到或已修')

// 修「8 类真实缺陷」→ 7 类
const b2 = s
s = s.split('命中 8 类真实缺陷').join('命中 7 类真实缺陷')
if (s !== b2) console.log('✔ README 的「8 类」→「7 类」')

writeFileSync(p, s, 'utf8')
console.log('\n断言数:', JSON.stringify(counts))
