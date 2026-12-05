---
name: lceda-forge
metadata:
  version: 0.2.0
  author: WindyPro-rourou
description: >
  嘉立创 EDA（EasyEDA Pro）工程的**全流程**工具链：检查 → 修复 → 生成 → 导出 → 成本 → 下单。
  25 项设计校验（DRC / 网表 / BOM / 叠层 / 钻孔去重 / 安全间距 / 元件重叠 / 物理连通性 …）、
  自动修复 + 修复后复检、一条龙流水线（给「能不能提交制造」判定）、电路生成（IR → 布局 → 官方 API 代码）、
  交付包五层对比、成本估算、四种报告格式。纯 Node.js、零运行时依赖、纯文件检查可进 CI。
  当任务涉及「检查 PCB 能不能打样 / DRC 归零 / 网表对不对 / BOM 有没有立创编号 / 板框尺寸 /
  钻孔会不会重复 / 元件有没有重叠 / 焊盘有没有真连上铜 / 导出 Gerber / 生成电路 /
  改板后对比 / 估算成本 / 把 PCB 设计接入 CI」时使用。
---

# lceda-forge · 嘉立创 EDA 工程锻造厂

> `#嘉立创EDA AI生态热身赛（活动页正文） / #嘉立创EDA CLI API AI硬件开发工具生态热身赛（灵感库参赛速查）`

> **不是画板工具，也不是纯验收工具** —— 是从「画完」到「能提交制造」的完整闭环。
> 画板本身仍用嘉立创 EDA；本工具负责**检查、修复、生成骨架、导出、对比、估价、下单**。

## 0. 一分钟决策表

| 你想知道 / 想做 | 用哪个命令 |
|---|---|
| **这块板现在能不能提交制造？** | `lceda-forge pipeline --dir ./delivery --out ./out` |
| 全部查一遍 + 出报告 | `lceda-forge check --dir ./delivery --html report.html` |
| DRC 干净吗？ | `check --only drc` |
| 原理图和 PCB 网表对得上吗？ | `check --only netlist` |
| 导出的 .net 和 PCB 实际网络一致吗？ | `check --only net-pcb` |
| BOM 每颗料都有立创编号吗？ | `check --only bom`（连 EDA）/ `check --only bom-file`（纯文件） |
| PnP 的 Device 和 BOM 的 MPN 一致吗？ | `check --only bom-pnp` |
| 板框尺寸 / 层数对不对？ | `check --only stackup`（**不需要开编辑器**） |
| 钻孔会不会重复钻？ | `check --only drill-dedup`（跨文件 + 文件内） |
| 钻孔数量和 PCBInfo 对得上吗？ | `check --only drill-count` |
| 线宽 / 线距 / 过孔符合官方工艺吗？ | `check --only clearance`（官方 wiki 阈值） |
| 板子自己声明的线宽规则和实际一致吗？ | `check --only design-rule` |
| 过孔孔径 / 环宽够不够？ | `check --only via-dfm` |
| **元件有没有叠在一起？** | `check --only courtyard` |
| **焊盘有没有真的连上铜？**（DRC 不查这个） | `check --only connectivity` |
| 位号丝印看得清吗？ | `check --only silkscreen` |
| 铺铜有没有留下孤铜？ | `check --only island` |
| 高速信号线距够不够（3W）？ | `check --only three-w` |
| 叠层有没有参考平面？ | `check --only stackup-quality` |
| 电气规则（单脚网络 / LED 无限流 / 空网络引脚） | `check --only erc` |
| 交付包缺不缺件？ | `check --only deliverable` |
| 目录里有几份源工程、哪个是最终版？ | `check --only version` |
| 板框 GKO 和 PCBInfo 对得上吗？ | `check --only gerber-geom` |
| 工程文件有没有被改坏？ | `check --only format` |
| 连得上 EDA 吗？当前文档对吗？ | `check --only preflight` |
| **把查出来的问题修掉** | `lceda-forge fix --dir ./delivery --dry-run` |
| **生成一个电路** | `lceda-forge generate --spec circuit.json --out ./gen` |
| **改板后这次改了什么** | `lceda-forge diff --a ./old --b ./new` |
| **这板要花多少钱** | `lceda-forge cost --dir ./delivery --sets 5` |
| 出打样文件 | `lceda-forge export --out dist` |
| BOM → 立创购物车 | `lceda-forge cart --bom BOM.xlsx --sets 5 --out cart.csv` |
| 拿下单链接 | `lceda-forge order --kind pcb\|components\|smt\|layout\|shell`（只返回 URL） |
| 没有 EDA 也想看效果 | `lceda-forge check --demo` |
| 有哪些检查项 | `lceda-forge list` |

## 1. 前置：连接

```bash
lceda-forge doctor
# ✔ 已连接：mcp · 4.1.97.04b092ac · :49630
```

三档自动择优：`mcp`（桌面客户端，55–92ms）→ `cli`（桌面客户端，2.9–5s）→ `bridge`（网页版 + Run API Gateway，≈300ms）。

- 客户端在跑但**没有编辑器窗口**时会自动开一个（`--no-open` 禁用）
- 客户端可执行文件自动探测：环境变量 → PATH → Windows 逐盘符常见布局 → 注册表
- 连不上返回**退出码 2**，并列出各档失败原因

**纯文件检查不需要连接**（`--offline`）：stackup / drill-dedup / drill-count / deliverable / version /
gerber-geom / dfm / format / bom-file / bom-pnp / erc / design-rule / via-dfm / courtyard / connectivity / clearance。

## 2. 退出码（CI 用）

| 码 | 含义 |
|---|---|
| 0 | 全部通过 / 命令成功 |
| 1 | 有检查失败（业务问题） |
| 2 | 环境或用法错误（连不上 EDA、参数缺失） |

`pipeline` 的退出码：`0` = 可以提交制造；`1` = 暂不可提交。

## 3. 典型工作流

### 3.1 交付前验收（最常用）

```bash
# 一步到位：检查 → 修复 → 复检 → 购物车，给可提交性判定
lceda-forge pipeline --dir ./delivery --out ./out --sets 5
# 结论：取决于阻断项是否清零（样本 A 实测「暂不可提交 ✘ · connectivity 未清零」）
```

### 3.2 CI 门禁（不装 EDA）

```bash
lceda-forge check --offline --dir ./delivery --junit report.xml
# GitHub Actions 直接读 JUnit
```

### 3.3 修问题（先看后做）

```bash
lceda-forge check --offline --dir ./delivery        # ✘ 111 个相同坐标 + 3 个器件名不一致
lceda-forge fix --dir ./delivery --dry-run          # 看将要改什么
lceda-forge fix --dir ./delivery --out ./fixed      # 真正落盘（默认不覆盖原文件）
lceda-forge check --offline --only drill-dedup,bom-pnp --dir ./fixed   # ✔ 通过
```

### 3.4 生成电路

```bash
lceda-forge generate --spec examples/led.json --out ./generated   # 不接触 EDA
lceda-forge apply --dir ./generated                              # 写入画板
```

## 4. 自动修复能修什么

| 修复项 | 做法 | 产物 |
|---|---|---|
| 重复钻孔 | 合并两个 PTH 文件，跨文件 + 文件内坐标去重 | `Drill_*_MERGED.DRL`（下单只传这一个） |
| 器件名不一致 | 以 BOM 的 MPN 为准改写 PnP Device | `*_PnP_FIXED.csv`（原文件不动） |
| 版本冲突 | 归档同大小不同 SHA256 的源文件 | `archive/`（需人工确认保留哪份） |

**三条铁律**：永不原地破坏（默认写 `.lceda-forge-fixed/`）、先看后做（`--dry-run`）、
只修能确定修对的（尺寸 / 电气 / 布局问题只给建议）。

## 5. 已知陷阱（真实踩坑，务必先读）

| 陷阱 | 后果 | 正确做法 |
|---|---|---|
| `getNetlistFile()` 无参 | 挂起 >60s | 传 `('NET','Protel2')` + 超时保护 |
| `importChanges()` 不传 force | 返回 true 但什么都不导入 | 先快照 `.epcb2` 再决定；`force=true` 会重置布局 |
| 旧 `sch_PrimitiveWire.create` | 返回成功但**不落盘** | 用 `sch_SourcePrimitiveWire.add`（4.1.97 实测可用） |
| 旧 `setState_Net` | 返回 ok 实际不保存 | PCB 侧 Source API 尚未提供，需在编辑器手动赋网 |
| `pcb_PrimitivePour` 无 `rebuild` | 无法经 API 重建铺铜 | 在编辑器手动重建后再跑 DRC |
| `autoRouting` | 900s 硬上限，超时不保留中间结果；密集 4 层板 routability 可能为 0 | 分区布线或手工关键线 |
| `saveFileToFileSystem` | 无 force 参数；headless 下抛 FileReader 错误 | 经 stdout 回传文件内容 |
| DRC 的 Connection | 只比对原理图↔PCB 网表，**不查焊盘是否真连上铜** | 用 `check --only connectivity` |
| DRC 幂等性 | 同一轮验证重复跑会累积条目 | 一轮验证只跑一次 |
| DRC 条目的 `obj1.suffix` | **不是**图元 ID | 真 ID 在 `objs` 数组 |
| 下单 URL API | 4.1.115+ 才有；实测 4.1.97 缺失 | `order` 会明确报「当前板不满足下单条件」 |
| Gerber 里的 DRL | 多个文件含相同坐标 → 重复钻孔 | `check --only drill-dedup` + `fix` |
| POUR 多边形 | 是**设计区域**，实际铜皮会按间距规则再内缩 | 不要把「铺铜到板框 <20mil」直接判 FAIL |

## 6. 报告格式

```bash
lceda-forge check --dir ./d --json                     # 机器可读（stdout）
lceda-forge check --dir ./d --md report.md             # Markdown
lceda-forge check --dir ./d --junit report.xml         # GitHub Actions
lceda-forge check --dir ./d --html report.html         # 单文件可视化（无外链/无 JS/打印友好）
```

`pipeline` 额外产出 `pipeline-report.{json,md}`。

## 7. 官方阈值速查（嘉立创 wiki，2026-12 核对）

| 项 | 极限值 | 建议值 |
|---|---|---|
| 最小线宽 / 线距 | 4mil（0.1016mm） | ≤6mil（0.1524mm） |
| 免费打样过孔 | >11.8/17.7mil | 12/24mil（标准钻头） |
| 标准钻头尺寸 | 8 / 10 / 12 / 11.8 / 13.8 / 23.6 mil | 用标准尺寸，避免切割误差 |
| 20H 电源层内缩 | ≥20mil | 优先 40mil（前提：内缩后 GND 平面仍完整） |

## 8. 目录约定

```
delivery/
├── Gerber.zip            ← 自动展开后检查（不需要手工解压）
├── BOM.xlsx              ← bom-file / bom-pnp / cart / cost 读它
├── Pick_Place.xlsx       ← bom-pnp 读它
├── board_PCBInfo.txt     ← drill-count / gerber-geom / cost 读它
├── board.net             ← erc / net-pcb / design-rule 读它
└── source/*.epcb2        ← stackup / via-dfm / courtyard / connectivity / clearance 读它
```

## 9. 参考

- 真实项目验证报告（7 类真实缺陷）：`docs/VALIDATION.md`
- 已知限制详表：`docs/KNOWN-LIMITS.md`
- 官方 wiki 索引：`docs/WIKI-INDEX.md`
- 兼容性：`docs/COMPATIBILITY.md`

## 10. 规模

- **25 项校验**（其中 20 项纯文件、不需要连接 EDA）
- **533 个测试断言 / 46 个测试案例**
- **3 个真实交付包验证**，命中 **7 类真实缺陷**
- 14 个 CLI 命令
