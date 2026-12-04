---
name: lceda-forge
metadata:
  version: 0.1.0
  author: WindyPro-rourou
description: >
  嘉立创 EDA（EasyEDA Pro）工程的「验收与交付」工具：对 .eprj3 工程跑
  DRC 0 门禁、原理图↔PCB 网表一致性、BOM 立创编号可采购性、叠层/板框尺寸，
  并一键导出 Gerber/BOM/坐标/板信息交付包；支持终端 / Markdown / JSON / JUnit 报告。
  当任务涉及「检查 PCB 能不能打样 / DRC 归零 / 网表对不对 / BOM 有没有立创编号 /
  板框尺寸 / 导出 Gerber / 把 PCB 设计接入 CI」时使用。
---

# lceda-forge · PCB 工程验收手册

> 这不是画板工具，是**验收工具**。画完之后用它判断「能不能打样」。

## 0. 一分钟决策表

| 你想知道 | 用哪个命令 |
|---|---|
| 这块板 DRC 干净吗？ | `lceda-forge check --only drc` |
| 原理图和 PCB 的网表对得上吗？ | `lceda-forge check --only netlist` |
| BOM 每颗料都有立创编号吗？ | `lceda-forge check --only bom` |
| 板框尺寸/层数对不对？ | `lceda-forge check --only stackup`（**不需要开编辑器**） |
| 全都查一遍 + 出报告 | `lceda-forge check --md report.md --junit report.xml` |
| 出打样文件 | `lceda-forge export --out dist` |`n| 钻孔会不会重复钻？ | `lceda-forge check --only drill-dedup` |`n| 交付包缺不缺件？ | `lceda-forge check --only deliverable` |`n| 板框尺寸和 PCBInfo 对得上吗？ | `lceda-forge check --only gerber-geom` |`n| 工程文件有没有被改坏？ | `lceda-forge check --only format` |`n| 拿下单链接 | `lceda-forge order --kind pcb\\|components\\|smt`（只返回 URL） |
| 没有 EDA 也想看效果 | `lceda-forge check --demo` |

## 1. 前置：连接

```bash
node src/cli.js doctor
# ✔ 已连接：mcp · 4.1.97 · :49630
```

三档自动：`mcp`（桌面客户端，55–92ms）→ `cli`（桌面客户端，~3s）→ `bridge`（网页版 + Run API Gateway）。
连不上会返回**退出码 2**，并列出各档失败原因。

## 2. 退出码（CI 用）

| 码 | 含义 | CI 处理 |
|---|---|---|
| 0 | 全部通过 | 放行 |
| 1 | 有检查不通过 | 拦截 PR |
| 2 | 环境/连接错误 | 报错，不是设计问题 |

## 3. 四项检查怎么判

### 3.1 drc
- 调 `sch_Drc.check(true,false,true)` 或 `pcb_Drc.check(true,false,true)`（**必须第三参 true 才有明细**）
- `count === 0` → pass；否则 fail，逐条列出 `rule / message / primitives`

### 3.2 netlist
- 原理图：`sch_ManufactureData.getNetlistFile()` → `await f.text()`
- PCB：`pcb_Net.getAllNetsName()`
- 两个集合必须完全相等；缺/多都会 fail（缺=漏连，多=残留旧网络）

### 3.3 bom
- `sch_ManufactureData.getBomFile('BOM','csv')` → `await f.text()`
- 每行：Designator 非空、Quantity > 0、**Supplier Part 匹配 `^C\d{3,}$`**
- 缺列 / 缺编号 / 格式错 → fail

### 3.4 stackup（纯文件）
- 读 `<工程>/pcb/*.epcb2`，解析记录格式 `{shell}||{body}|`
- 层：`LAYER` 记录的 `layerId`
- 板框：`POLY` 且 `layerId === 11`（`EPCB_LayerId.BOARD_OUTLINE`），从 `path` 算 bbox
- 期望值来自 `lceda-forge.config.json` 的 `expect.sizeMm` / `expect.layerCount`

## 4. 配置

工程目录放 `lceda-forge.config.json`：

```json
{ "expect": { "sizeMm": [96.5, 49.5], "layerCount": [4], "minSizeMm": 20 } }
```

## 5. 常见问题

| 现象 | 原因 | 处理 |
|---|---|---|
| `✘ EDA 未连接` + 只有 bridge 失败 | 桌面客户端没开窗口 | 打开任意工程；或 `lceda-pro open` |
| `bridge: 桥已启动但没有编辑器连接` | 网页版没装/没启用 Run API Gateway | 装扩展并勾「允许外部交互」 |
| `netlist` 报「PCB 有、原理图没有」 | PCB 残留旧网络 | 重新「设计→导入变更」 |
| `bom` 报缺立创编号 | 器件不是从系统库选的 | 换带 LCSC 编号的器件 |
| `stackup` 报找不到板框 | `.epcb2` 里没有 layerId=11 的 POLY | 检查板框是否画在板框层 |

## 6. 已知限制（详版见 docs/KNOWN-LIMITS.md）

### 不可能清单（别试，会浪费大量时间）
- 经 API 重建铺铜、建**持久**原理图导线、给 PCB 焊盘赋网（返回 ok 但不落盘）
- 自动布线在密集 4 层板出可用结果（900s 上限，可能 routability=0）
- headless 下 JS 侧写文件；布局被 `importChanges` 毁掉后经 API 恢复

### 返回值骗人（写后必须回读）
`importChanges()` 返回 true 但导入 0 元件；`setState_Net` / `sch_PrimitiveWire.create` 返回成功但不落盘。

### 导出必带参数 + 超时
`getNetlistFile()` **无参会挂起**（实测 >60s）→ 用 `getNetlistFile('NET','Protel2')` + `Promise.race` 超时。

## 6.1 已知限制

- 不支持 SPICE 仿真、不支持 3D 光追导出（官方 CLI 也没有）。
- `stackup` 只做几何/层数，不做阻抗计算。
- `netlist` 解析 JLCEDA / Protel2 风格网表。

## 7. 报告格式

- 终端：人看
- `--json`：机器读（`{meta, summary, results}`）
- `--md`：贴 PR / issue
- `--junit`：GitHub Actions / Jenkins 原生消费
