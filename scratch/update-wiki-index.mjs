// 更新 WIKI-INDEX.md：clearance/erc/courtyard 已实现，补充官方阈值实测数据
import { readFileSync, writeFileSync } from 'node:fs'

const P = 'F:/lceda-forge/docs/WIKI-INDEX.md'
let s = readFileSync(P, 'utf8')

// 1) 安全间距条目：标注已实现 + 官方阈值
s = s.replace(
  '| **安全间距** | [safety-spacing](https://wiki.lceda.cn/zh-hans/design-production/pcb-design/knowledge-point/safety-spacing.html) | ✅ 可做 `clearance` 阈值表 |',
  '| **安全间距** | [safety-spacing](https://wiki.lceda.cn/zh-hans/design-production/pcb-design/knowledge-point/safety-spacing.html) | ✅ **已实现 `clearance`**（阈值见 §8） |',
)

// 2) 待办章节整体替换为「已完成 / 待办」
const todoStart = s.indexOf('## 7. 待办')
if (todoStart < 0) throw new Error('找不到 §7')

const tail = `## 7. 已实现的 wiki 规则

| wiki 章节 | 实现 | 说明 |
|---|---|---|
| 安全间距 | \`clearance\` | 线宽 vs 4mil 极限 / 过孔 vs 免费打样下限 / 非标钻头 / 铺铜到板框 / 20H 内缩 |
| 电压安全间距 | \`clearance\`（部分） | 20H 电源层内缩；**按电压分档的爬电距离尚未实现** |
| 钻孔工艺 | \`drill-dedup\` / \`drill-count\` | 跨文件 + 文件内坐标重复；PTH = 金属化孔 + 过孔 |
| 走线与载流 | \`dfm\` / \`design-rule\` | 线宽 vs 工艺下限；板子自己声明的规则 vs 实际 |
| 过孔设计 | \`via-dfm\` | 孔径 / 环宽 / 标准钻头尺寸 / 非金属化安装孔 |
| PCB 布局指导 | \`courtyard\` | 封装本体（layerId 48）重叠；COMPONENT→DEVICE→FOOTPRINT 链路 |
| 电气错误案例 | \`erc\` | 单脚网络 / 重复网络 / LED 无限流 / 空网络引脚 |
| 为什么必须查 DRC | \`connectivity\` | 补 DRC 盲区：焊盘级物理连通性（并查集 + 铺铜建模） |
| 工程输出文件 | \`deliverable\` / \`version\` | 四类交付物齐全；版本唯一性（同大小不同 SHA256） |
| 正负片 / 叠层 | \`stackup\` | 层表（use 过滤）+ 板框尺寸；多文档分段 + 墓碑过滤 |

## 8. 官方阈值（2026-12 核对，已写入代码）

来源：[PCB设计中的安全间距](https://wiki.lceda.cn/zh-hans/design-production/pcb-design/knowledge-point/safety-spacing.html)

| 项 | 官方原文 | 代码常量 | 实测真实板 |
|---|---|---|---|
| 最小线宽线距 | 「最小线宽线距为 4mil 或 3.5mil」 | \`WIKI.minTraceMil = 4\` | 7.99mil ✔ |
| 设计建议 | 「不应挑战工艺极限，通常 ≤6mil」 | \`WIKI.adviseTraceMil = 6\` | 7.99mil ✔ |
| 免费打样过孔 | 「免费打样过孔应大于 11.8/17.7mil」 | \`WIKI.freeSampleViaHoleMil = 11.8\` | 12mil ✔ |
| 标准钻头 | 「8/16、10/20、12/24、11.8/19.7、13.8/27.6、23.6/39.4mil」 | \`WIKI.standardViaHolesMil\` | 12mil（标准） |
| 20H 规则 | 「内缩 1mm，或必须 ≥20mil，优先 40mil」 | \`WIKI.pullback20HMmil = 20\` | 12mil（info） |

### 8.1 实测纠正（重要）

1. **铺铜到板框不是缺陷**：POUR 记录的 path 是**设计区域**，实际铜皮会按安全间距规则再内缩。
   真实量产板（DRC 全绿）的 POUR 多边形本身就画在 12mil 内缩处。
   → \`clearance\` 只在 <3mil（几乎贴边）时判 FAIL，3~20mil 给 info。
2. **20H 是建议不是强制**：官方明确「必须建立在内缩后 GND 平面仍然完整的前提下」。
   真实板用 12mil 内缩保证 GND 完整 → 只给 info，不阻断。
3. **via-dfm 原阈值有漏报**：原用 0.2mm（7.87mil）作孔径下限，比官方免费打样下限 11.8mil 更宽松，
   会漏报「免费打样做不了」的过孔 → 收紧到 0.2997mm。真实板 12mil，收紧后零误报。

## 9. 待办：下一批可自动化规则

1. **按电压分档的爬电距离**（wiki「电压安全间距」）：需要网络电压信息，当前网表里没有。
2. **\`silkscreen\` 检查**：位号是否被器件遮挡、极性标识缺失（wiki 丝印章节）。
3. **\`stackup\` 层序校验**：对照「四层板/六层板叠层参考」校验层序与参考平面完整性。
4. **孤铜检测**（wiki「孤铜定义与处理」）：铺铜多边形内的孤岛。
5. **3W / 20H 规则**（wiki「了解3W & 20H规则」）：线距 ≥3 倍线宽。
6. **电容谐振 / 滤波**（wiki「电容的谐振频率」）：需要器件模型，超出静态检查范围。
`

s = s.slice(0, todoStart) + tail
writeFileSync(P, s, 'utf8')
console.log('✔ WIKI-INDEX.md 已更新')
console.log('  已实现章节:', s.includes('## 7. 已实现的 wiki 规则'))
console.log('  官方阈值章节:', s.includes('## 8. 官方阈值'))
console.log('  实测纠正:', s.includes('### 8.1 实测纠正'))
console.log('  行数:', s.split('\n').length)
