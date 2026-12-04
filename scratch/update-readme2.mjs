// 修 README：加 clearance 到检查表、更新计数、Case 29 行
import { readFileSync, writeFileSync } from 'node:fs'

const P = 'F:/lceda-forge/README.md'
let s = readFileSync(P, 'utf8')
const rep = (a, b) => { if (s.includes(a)) s = s.replace(a, b); else console.log('⚠ 未找到:', a.slice(0, 70)) }

// 1) 检查表加 clearance（接在 connectivity 后）
rep(
  '| **connectivity** | **焊盘级物理连通性**（补 DRC 盲区：DRC 只比对网表，不查焊盘是否真连上铜） | 并查集 + 铺铜多边形 + 线段求交 |',
  '| **connectivity** | **焊盘级物理连通性**（补 DRC 盲区：DRC 只比对网表，不查焊盘是否真连上铜） | 并查集 + 铺铜多边形 + 线段求交 |\n'
  + '| **clearance** | **安全间距**（官方 wiki 阈值：线宽 4mil 极限 / 免费打样过孔 >11.8mil / 非标钻头 / 铺铜到板框 / 20H 内缩） | Gerber 光圈 + VIA/POUR 记录 |',
)

// 2) 标题计数
rep('### 3.1 二十项设计校验（`check`）', '### 3.1 二十一项设计校验（`check`）')
rep('A6 | 二十项校验覆盖设计→制造全链路', 'A6 | 二十一项校验覆盖设计→制造全链路')
rep('A13 | 219 个测试断言（28 个测试案例），CI 三版本矩阵全绿', 'A13 | 234 个测试断言（29 个测试案例），CI 三版本矩阵全绿')
rep('node --test        # 219 个断言，28 个测试案例', 'node --test        # 234 个断言，29 个测试案例')
rep('# 219 个断言', '# 234 个断言')
rep('ℹ tests 219  ℹ pass 219  ℹ fail 0', 'ℹ tests 234  ℹ pass 234  ℹ fail 0')
rep('M5 CLI + 219 个测试断言', 'M5 CLI + 234 个测试断言')
rep('![Tests](https://img.shields.io/badge/tests-219%20assertions-brightgreen)', '![Tests](https://img.shields.io/badge/tests-234%20assertions-brightgreen)')
rep('| **A13** | 219 个测试断言', '| **A13** | 234 个测试断言')

// 3) Case 29 行
rep(
  '| **Case 28 · HTML 报告** | `test/case-28-html.test.mjs` | 转义 / 完整文档 / 单文件无外链 / 统计卡 / 结论着色 / findings 着色 / XSS 防护 / 截断 / 流水线 / 不可提交 | 10 |',
  '| **Case 28 · HTML 报告** | `test/case-28-html.test.mjs` | 转义 / 完整文档 / 单文件无外链 / 统计卡 / 结论着色 / findings 着色 / XSS 防护 / 截断 / 流水线 / 不可提交 | 10 |\n'
  + '| **Case 29 · 安全间距** | `test/case-29-clearance.test.mjs` | wiki 阈值表 / 线宽低于极限 / 极限区 warn / 达标 / 过孔低于免费打样下限 / 标准 12mil / 非标钻头 / 达标非标 / 铺铜贴边 / **12mil 不误报（回归）** / 20H info / 20H 达标 / 空目录 / 阈值覆盖 / 证据完整 | 15 |',
)

// 4) 新增 3.12 官方阈值章节
if (!s.includes('### 3.12 官方工艺阈值')) {
  const anchor = '## 4. 目标验收表'
  const extra = '### 3.12 官方工艺阈值（`clearance` 的依据）\n\n'
    + '来源：[嘉立创 wiki「PCB设计中的安全间距」](https://wiki.lceda.cn/zh-hans/design-production/pcb-design/knowledge-point/safety-spacing.html)（2026-12 核对）\n\n'
    + '| 项 | 官方原文 | 代码常量 | 真实板实测 |\n'
    + '|---|---|---|---|\n'
    + '| 最小线宽线距 | 「最小线宽线距为 4mil 或 3.5mil」 | `WIKI.minTraceMil = 4` | 7.99mil ✔ |\n'
    + '| 设计建议 | 「不应挑战工艺极限，通常 ≤6mil」 | `WIKI.adviseTraceMil = 6` | 7.99mil ✔ |\n'
    + '| 免费打样过孔 | 「免费打样过孔应大于 11.8/17.7mil」 | `WIKI.freeSampleViaHoleMil = 11.8` | 12mil ✔ |\n'
    + '| 标准钻头 | 「8/16、10/20、12/24、11.8/19.7、13.8/27.6、23.6/39.4mil」 | `WIKI.standardViaHolesMil` | 12mil（标准） |\n'
    + '| 20H 规则 | 「内缩 1mm，或必须 ≥20mil，优先 40mil」 | `WIKI.pullback20HMmil = 20` | 12mil（info） |\n\n'
    + '**两处实测纠正**：\n'
    + '- **误报已修**：铺铜多边形是**设计区域**，实际铜皮会按安全间距规则再内缩；真实量产板（DRC 全绿）的 POUR 本身就画在 12mil 内缩处 → 改为 `<3mil` 才 FAIL，3~20mil 只给 info\n'
    + '- **漏报已修**：`via-dfm` 原用 0.2mm（7.87mil）作孔径下限，比官方免费打样下限 11.8mil 更宽松 → 收紧到 0.2997mm；真实板 12mil，收紧后零误报\n\n'
  if (s.includes(anchor)) s = s.replace(anchor, extra + anchor)
  else console.log('⚠ 未找到验收表锚点')
}

writeFileSync(P, s, 'utf8')
console.log('✔ README.md 已更新')
console.log('  clearance 行:', s.includes('| **clearance** |'))
console.log('  234 断言:', s.includes('234'))
console.log('  21 项:', /二十一项|21 项/.test(s))
console.log('  Case 29:', s.includes('Case 29'))
console.log('  3.12 阈值节:', s.includes('### 3.12 官方工艺阈值'))
