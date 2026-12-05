# 嘉立创 EDA Wiki 知识索引（可持续收集）

> `#嘉立创EDA AI生态热身赛（活动页正文） / #嘉立创EDA CLI API AI硬件开发工具生态热身赛（灵感库参赛速查）`

> 官方知识库：<https://wiki.lceda.cn/zh-hans/>（嘉立创EDA教育与文档中心）
> 本文件是**可自动化规则**的索引：每条注明「能否变成 lceda-forge 的检查器」。
> 持续补充方式：新增页面时在对应分组加一行，并标注 `check:` 状态。

## 1. PCB 设计流程与规范

| 页面 | 链接 | 可自动化 |
|---|---|---|
| 原理图绘制规范 | [schematic-guidance](https://wiki.lceda.cn/zh-hans/design-production/pcb-design/schematic-guidance.html) | ⏳ 可做「单脚网络 / 空网络 / 网络命名」检查 |
| **工程最终可输出文件** | [project-output-files](https://wiki.lceda.cn/zh-hans/design-production/pcb-design/project-output-files.html) | ✅ 已用于 `deliverable`（四类齐全） |
| PCB 设计布局指导 | [layout-guidance](https://wiki.lceda.cn/zh-hans/design-production/pcb-design/layout-guidance.html) | ⏳ 元件间距/极性/朝向规则 |
| PCB 设计走线指导 | [routing-guidance](https://wiki.lceda.cn/zh-hans/design-production/pcb-design/routing-guidance.html) | ⏳ 45°/禁直角/线宽规则 |
| 四层板设计规范 | [four-layer-board-layout](https://wiki.lceda.cn/zh-hans/design-production/pcb-design/four-layer-board-layout.html) | ⏳ 叠层顺序校验（`stackup` 可扩展） |
| FPC 参数介绍 | [fpc-parameter](https://wiki.lceda.cn/zh-hans/design-production/pcb-design/fpc-parameter-introduction.html) | ❌ 人工 |

## 2. 常用知识点（可直接量化的）

| 主题 | 链接 | 可自动化 |
|---|---|---|
| **安全间距** | [safety-spacing](https://wiki.lceda.cn/zh-hans/design-production/pcb-design/knowledge-point/safety-spacing.html) | ✅ **已实现 `clearance`**（阈值见 §8） |
| **电流与线宽** | [electricity&wire](https://wiki.lceda.cn/zh-hans/design-production/pcb-design/knowledge-point/electricity&wire.html) | ✅ 可做「线宽-载流」反查（需网表电流标注） |
| 电压安全间距 | [vol-creepage](https://wiki.lceda.cn/zh-hans/design-production/pcb-design/knowledge-point/vol-creepage-clearance.html) | ⏳ 按电压分档 |
| 孤铜定义与处理 | [solitary-copper](https://wiki.lceda.cn/zh-hans/design-production/pcb-design/knowledge-point/solitary-copper.html) | ⏳ 需铜皮几何分析 |
| 过孔盖油/开窗 | [via-cover-oil](https://wiki.lceda.cn/zh-hans/design-production/pcb-design/knowledge-point/via-cover-oil.html) | ⏳ 解析阻焊层 |
| 盘中孔 | [via-in-pad](https://wiki.lceda.cn/zh-hans/design-production/pcb-design/knowledge-point/via-in-pad.html) | ⏳ 焊盘-过孔重叠 |
| 两层板设计规范 | [two-layer-spec](https://wiki.lceda.cn/zh-hans/design-production/pcb-design/knowledge-point/two-layer-board-specification.html) | ⏳ |
| 六层板叠层参考 | [six-layer](https://wiki.lceda.cn/zh-hans/design-production/pcb-design/knowledge-point/six-layer-laminated-board.html) | ⏳ 叠层模板 |
| 电容过孔扇出 | [cap-via-fanout](https://wiki.lceda.cn/zh-hans/design-production/pcb-design/knowledge-point/cap-via-fan-out.html) | ⏳ |
| 3W & 20H 规则 | [3w-20h](https://wiki.lceda.cn/zh-hans/design-production/pcb-design/knowledge-point/3w-20h.html) | ⏳ 高速板 |
| 差分信号 | [difference-pairs](https://wiki.lceda.cn/zh-hans/design-production/pcb-design/knowledge-point/difference-pairs.html) | ⏳ |
| 特性阻抗 / 阻抗匹配 | [impedance](https://wiki.lceda.cn/zh-hans/design-production/pcb-design/knowledge-point/characteristic-impedance.html) | ❌ 需叠层参数 |
| 热焊盘与散热过孔 | [thermal-pad-via](https://wiki.lceda.cn/zh-hans/design-production/pcb-design/knowledge-point/pcb-thermal-pad-via.html) | ⏳ |
| 立碑现象 | [tombstone](https://wiki.lceda.cn/zh-hans/design-production/pcb-design/knowledge-point/tombstone-effect.html) | ⏳ 焊盘对称性 |

## 3. 常见模块设计（可作为「设计审查清单」）

电源：[LDO](https://wiki.lceda.cn/zh-hans/design-production/pcb-design/moduler-design/ldo-moduler.html) ·
[DC-DC](https://wiki.lceda.cn/zh-hans/design-production/pcb-design/moduler-design/dc-dc-moduler.html) ·
时钟：[晶振](https://wiki.lceda.cn/zh-hans/design-production/pcb-design/moduler-design/crystal-oscillator-circuit.html) ·
存储：[SD-Card](https://wiki.lceda.cn/zh-hans/design-production/pcb-design/moduler-design/sd-card.html) ·
[SIM](https://wiki.lceda.cn/zh-hans/design-production/pcb-design/moduler-design/sim.html) ·
[EMMC](https://wiki.lceda.cn/zh-hans/design-production/pcb-design/moduler-design/emmc.html) ·
[LPDDR4](https://wiki.lceda.cn/zh-hans/design-production/pcb-design/moduler-design/lpddr4.html) ·
显示：[MIPI](https://wiki.lceda.cn/zh-hans/design-production/pcb-design/moduler-design/mipi.html) ·
[eDP](https://wiki.lceda.cn/zh-hans/design-production/pcb-design/moduler-design/edp.html) ·
[HDMI](https://wiki.lceda.cn/zh-hans/design-production/pcb-design/moduler-design/hdmi.html) ·
有线：[USB](https://wiki.lceda.cn/zh-hans/design-production/pcb-design/moduler-design/usb-interface.html) ·
[以太网](https://wiki.lceda.cn/zh-hans/design-production/pcb-design/moduler-design/ethernet.html) ·
射频/音频：[天线](https://wiki.lceda.cn/zh-hans/design-production/pcb-design/moduler-design/antenna.html) ·
[RF](https://wiki.lceda.cn/zh-hans/design-production/pcb-design/moduler-design/rf-sig.html) ·
[Audio](https://wiki.lceda.cn/zh-hans/design-production/pcb-design/moduler-design/audio.html)

## 4. 电子设计错误 & 解决办法（真实案例，可反推检查项）

- [三极管基极直连 GPIO](https://wiki.lceda.cn/zh-hans/design-production/design-error-solve/error-01.html) → 可做「BJT 基极限流」ERC
- [TPS5430 带载纹波较大](https://wiki.lceda.cn/zh-hans/design-production/design-error-solve/error-02.html) → 电源布局审查
- [电流突变导致单片机重启](https://wiki.lceda.cn/zh-hans/design-production/design-error-solve/error-03.html) → 去耦/电源完整性

## 5. PCB 生产工艺（理解「为什么这些检查重要」）

[生产流程总览](https://wiki.lceda.cn/zh-hans/design-production/pcb-production/process.html)：
[MI](https://wiki.lceda.cn/zh-hans/design-production/pcb-production/process/mi.html) →
[钻孔](https://wiki.lceda.cn/zh-hans/design-production/pcb-production/process/drilling.html) →
[沉铜](https://wiki.lceda.cn/zh-hans/design-production/pcb-production/process/coppering.html) →
[线路](https://wiki.lceda.cn/zh-hans/design-production/pcb-production/process/circuit.html) →
[图电](https://wiki.lceda.cn/zh-hans/design-production/pcb-production/process/graphical-plating.html) →
[AOI](https://wiki.lceda.cn/zh-hans/design-production/pcb-production/process/aoi.html) →
[阻焊](https://wiki.lceda.cn/zh-hans/design-production/pcb-production/process/solder_resist.html) →
[字符](https://wiki.lceda.cn/zh-hans/design-production/pcb-production/process/character.html) →
[喷锡](https://wiki.lceda.cn/zh-hans/design-production/pcb-production/process/hasl.html) →
[AVI](https://wiki.lceda.cn/zh-hans/design-production/pcb-production/process/avi.html) →
[测试](https://wiki.lceda.cn/zh-hans/design-production/pcb-production/process/test.html) →
[锣边/V-CUT](https://wiki.lceda.cn/zh-hans/design-production/pcb-production/process/v-cut.html) →
[QC](https://wiki.lceda.cn/zh-hans/design-production/pcb-production/process/qc.html) →
[包装发货](https://wiki.lceda.cn/zh-hans/design-production/pcb-production/process/pack.html)

> **钻孔**一节直接解释了我们为什么做 `drill-dedup`：钻孔是按文件逐孔下钻的，
> 同一坐标出现两次就是两次下钻。

## 6. 选型参考（人工为主）

[芯片架构](https://wiki.lceda.cn/zh-hans/design-production/electronic-selection/chip-architecture.html) ·
[Type-C](https://wiki.lceda.cn/zh-hans/design-production/electronic-selection/realize-typec.html) ·
[电阻](https://wiki.lceda.cn/zh-hans/design-production/electronic-selection/resistor-selection.html) ·
[电容](https://wiki.lceda.cn/zh-hans/design-production/electronic-selection/capacitor-selection.html) ·
[电感](https://wiki.lceda.cn/zh-hans/design-production/electronic-selection/inductor-selection.html) ·
[TVS](https://wiki.lceda.cn/zh-hans/design-production/electronic-selection/board-level-protection-selection.html) ·
[电源芯片](https://wiki.lceda.cn/zh-hans/design-production/electronic-selection/power-management-selection.html)

## 7. 已实现的 wiki 规则

| wiki 章节 | 实现 | 说明 |
|---|---|---|
| 安全间距 | `clearance` | 线宽 vs 4mil 极限 / 过孔 vs 免费打样下限 / 非标钻头 / 铺铜到板框 / 20H 内缩 |
| 电压安全间距 | `clearance`（部分） | 20H 电源层内缩；**按电压分档的爬电距离尚未实现** |
| 钻孔工艺 | `drill-dedup` / `drill-count` | 跨文件 + 文件内坐标重复；PTH = 金属化孔 + 过孔 |
| 走线与载流 | `dfm` / `design-rule` | 线宽 vs 工艺下限；板子自己声明的规则 vs 实际 |
| 过孔设计 | `via-dfm` | 孔径 / 环宽 / 标准钻头尺寸 / 非金属化安装孔 |
| PCB 布局指导 | `courtyard` | 封装本体（layerId 48）重叠；COMPONENT→DEVICE→FOOTPRINT 链路 |
| 电气错误案例 | `erc` | 单脚网络 / 重复网络 / LED 无限流 / 空网络引脚 |
| 为什么必须查 DRC | `connectivity` | 补 DRC 盲区：焊盘级物理连通性（并查集 + 铺铜建模） |
| 工程输出文件 | `deliverable` / `version` | 四类交付物齐全；版本唯一性（同大小不同 SHA256） |
| 正负片 / 叠层 | `stackup` | 层表（use 过滤）+ 板框尺寸；多文档分段 + 墓碑过滤 |

## 8. 官方阈值（2026-12 核对，已写入代码）

来源：[PCB设计中的安全间距](https://wiki.lceda.cn/zh-hans/design-production/pcb-design/knowledge-point/safety-spacing.html)

| 项 | 官方原文 | 代码常量 | 实测真实板 |
|---|---|---|---|
| 最小线宽线距 | 「最小线宽线距为 4mil 或 3.5mil」 | `WIKI.minTraceMil = 4` | 7.99mil ✔ |
| 设计建议 | 「不应挑战工艺极限，通常 ≤6mil」 | `WIKI.adviseTraceMil = 6` | 7.99mil ✔ |
| 免费打样过孔 | 「免费打样过孔应大于 11.8/17.7mil」 | `WIKI.freeSampleViaHoleMil = 11.8` | 12mil ✔ |
| 标准钻头 | 「8/16、10/20、12/24、11.8/19.7、13.8/27.6、23.6/39.4mil」 | `WIKI.standardViaHolesMil` | 12mil（标准） |
| 20H 规则 | 「内缩 1mm，或必须 ≥20mil，优先 40mil」 | `WIKI.pullback20HMmil = 20` | 12mil（info） |

### 8.1 实测纠正（重要）

1. **铺铜到板框不是缺陷**：POUR 记录的 path 是**设计区域**，实际铜皮会按安全间距规则再内缩。
   真实量产板（DRC 全绿）的 POUR 多边形本身就画在 12mil 内缩处。
   → `clearance` 只在 <3mil（几乎贴边）时判 FAIL，3~20mil 给 info。
2. **20H 是建议不是强制**：官方明确「必须建立在内缩后 GND 平面仍然完整的前提下」。
   真实板用 12mil 内缩保证 GND 完整 → 只给 info，不阻断。
3. **via-dfm 原阈值有漏报**：原用 0.2mm（7.87mil）作孔径下限，比官方免费打样下限 11.8mil 更宽松，
   会漏报「免费打样做不了」的过孔 → 收紧到 0.2997mm。真实板 12mil，收紧后零误报。

## 9. 本轮新增（4 项，全部实测校正）

| 检查器 | wiki 依据 | 关键实测纠正 |
|---|---|---|
| `silkscreen` | PCB常见丝印标识 / 位号丝印快速调整 | 位号与相邻元件本体轮廓重叠**不是缺陷**（丝印印在阻焊层、贴装前完成）→ 只给 info |
| `island` | 孤铜定义与处理 | 三角形是**三角剖分**不是孤铜（USB 灯 624 个三角形 → 20 个连通分量）→ 用并查集按共享顶点合并 |
| `three-w` | 了解3W & 20H规则 | 3W 是**中心距**不是边缘间距；只适用高速信号；差分对豁免；电源主干（BAT_P）不算差分 |
| `stackup-quality` | 六层板通用叠层参考 | 内层「走线+铺铜」是正常的带参考信号层；四层标准 S-G-P-S 底层参考电源平面不算问题 |

## 10. 剩余待办

1. **按电压分档的爬电距离**（wiki「电压安全间距」）：需要网络电压信息，当前网表里没有。
2. **电容谐振 / 滤波**（wiki「电容的谐振频率」）：需要器件模型，超出静态检查范围。
3. **走线不跨参考平面分割区**（叠层原则 4）：需要铺铜多边形与走线的空间交集计算。
4. **相邻层正交布线的量化判定**（wiki「PCB相邻层建议正交布线」）：当前只标注方向，未量化。
