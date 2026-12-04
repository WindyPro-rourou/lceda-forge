# 嘉立创 EDA Wiki 知识索引（可持续收集）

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
| **安全间距** | [safety-spacing](https://wiki.lceda.cn/zh-hans/design-production/pcb-design/knowledge-point/safety-spacing.html) | ✅ 可做 `clearance` 阈值表 |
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

## 7. 待办：下一批可自动化规则

1. **`clearance` 检查器**：按 wiki「安全间距」表设置分档阈值（信号/电源/高压），对 DRC 结果归类。
2. **`erc` 检查器**：LED 串阻、BJT 基极电阻、电源域电平（来自 wiki 错误案例 + 真实审计 `electrical.ok=false`）。
3. **`stackup` 增强**：对照「四层板/六层板叠层参考」校验层序与参考平面。
4. **`silkscreen` 检查**：位号是否被器件遮挡、极性标识缺失（wiki 丝印章节）。
5. **`courtyard` 检查**：封装本体 bbox 重叠（真实用户投诉过三次「元件超级重合」）。
