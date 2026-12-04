// 更新 README：cost + HTML 报告 + 测试表
import { readFileSync, writeFileSync } from 'node:fs'

const P = 'F:/lceda-forge/README.md'
let s = readFileSync(P, 'utf8')

const rep = (a, b) => { if (s.includes(a)) s = s.replace(a, b); else console.log('⚠ 未找到:', a.slice(0, 60)) }

// 测试表新增两行
rep(
  '| **Case 26 · 交付对比** | `test/case-26-diff.test.mjs` | 文件差异 / 钻孔增删 / 板信息变化 / 网表新增 / 换料vs换编号 / 风险评估 / 相同无风险 / 文本渲染 / 优雅降级 | 9 |',
  '| **Case 26 · 交付对比** | `test/case-26-diff.test.mjs` | 文件差异 / 钻孔增删 / 板信息变化 / 网表新增 / 换料vs换编号 / 风险评估 / 相同无风险 / 文本渲染 / 优雅降级 | 9 |\n'
  + '| **Case 27 · 成本估算** | `test/case-27-cost.test.mjs` | 位号分类 / MPN 细化 / 区间收窄 / DNP 跳过 / 单价覆盖 / 面积层数 / 沉金 / 缺尺寸 / 焊点计费 / 扩展库 / 元件数估算 / 完整估算 / 无 BOM / 渲染 / 价格表 | 14 |\n'
  + '| **Case 28 · HTML 报告** | `test/case-28-html.test.mjs` | 转义 / 完整文档 / 单文件无外链 / 统计卡 / 结论着色 / findings 着色 / XSS 防护 / 截断 / 流水线 / 不可提交 | 10 |',
)

rep('# 195 个断言', '# 219 个断言')
rep('ℹ tests 195  ℹ pass 195  ℹ fail 0', 'ℹ tests 219  ℹ pass 219  ℹ fail 0')
rep('M5 CLI + 195 个测试断言', 'M5 CLI + 219 个测试断言')

// 追加两节
const anchor = '### 3.9 交付对比（`diff`）'
if (s.includes(anchor)) {
  const extra = '\n\n### 3.10 成本估算（`cost`）\n\n'
    + '下单前心里有数的**量级估算**（非官方报价）：\n\n'
    + '```bash\nlceda-forge cost --dir ./delivery --sets 5\n```\n\n'
    + '三块：**物料 + 板费 + 贴片费**。关键做法：\n'
    + '- 物料按 **MPN 细化区间**（ESP32 识别为 MCU、TPS 识别为电源 IC），比按位号粗分类准得多\n'
    + '- 板费按面积 + 层数 + 工艺（沉金更贵）\n'
    + '- 贴片费按**焊点数**（不是元件数），扩展库元件另加钱\n'
    + '- 明确声明「非立创官方报价」，受 MOQ/整盘包装/批量折扣影响\n\n'
    + '### 3.11 HTML 可视化报告\n\n'
    + '```bash\nlceda-forge check --dir ./delivery --html report.html\n```\n\n'
    + '**单文件**（无外链、无 JS、内联 CSS）、响应式、打印友好、XSS 安全 ——\n'
    + '可直接打开、邮件发送或作为 CI artifact 存档。\n'
  // 插到 anchor 所在小节之后（找下一个 ### 标题前）
  const idx = s.indexOf(anchor)
  const nextH = s.indexOf('\n### ', idx + anchor.length)
  if (nextH > 0) s = s.slice(0, nextH) + extra + s.slice(nextH)
  else s += extra
} else {
  console.log('⚠ 未找到 3.9 锚点，追加到末尾')
  s += '\n\n### 3.10 成本估算（`cost`）\n\n```bash\nlceda-forge cost --dir ./delivery --sets 5\n```\n\n'
    + '物料 + 板费 + 贴片费区间，按 MPN 细化；明确声明非官方报价。\n\n'
    + '### 3.11 HTML 可视化报告\n\n```bash\nlceda-forge check --dir ./delivery --html report.html\n```\n\n'
    + '单文件、无外链、无 JS、响应式、打印友好、XSS 安全。\n'
}

writeFileSync(P, s, 'utf8')
console.log('✔ README 已更新')
console.log('  cost 节:', s.includes('### 3.10 成本估算'))
console.log('  html 节:', s.includes('### 3.11 HTML'))
console.log('  219 断言:', s.includes('219 个断言'))
console.log('  case-28:', s.includes('Case 28'))
