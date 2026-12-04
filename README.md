# lceda-forge · 嘉立创 EDA 工程锻造厂

> 面向硬件工程师与 AI Agent 的**全流程**嘉立创 EDA（EasyEDA Pro）工具链：
> **检查 → 修复 → 生成 → 导出 → 成本 → 下单** 一条龙，纯 Node.js、零运行时依赖。
>
> 只用官方能力：官方客户端 CLI / MCP / 官方扩展 Run API Gateway + 官方 `eda.*` API。

[![CI](https://github.com/WindyPro-rourou/lceda-forge/actions/workflows/ci.yml/badge.svg)](https://github.com/WindyPro-rourou/lceda-forge/actions/workflows/ci.yml)
![Node](https://img.shields.io/badge/node-%E2%89%A520-informational)
![License](https://img.shields.io/badge/license-MIT-green)
![Tests](https://img.shields.io/badge/tests-303%20assertions-brightgreen)

`#嘉立创EDA AI生态热身赛`

> 📄 **赛事提交报告**：[docs/SUBMISSION.md](docs/SUBMISSION.md) —— 全部数字由脚本真实运行采集，原始数据见 `research/submit-evidence.json`

---

## 1. 它解决什么问题

真实项目里反复出现的返工原因（全部在真实交付包上验证过）：

| 痛点 | 本工具 |
|---|---|
| Gerber 里两个钻孔文件有 **110 个相同坐标** → 板厂重复钻孔 | `check --only drill-dedup` 精确报出坐标；`fix` 合并去重 |
| PnP 的 Device 与 BOM 的 MPN 不一致 → SMT 厂拒收/贴错 | `check --only bom-pnp`；`fix` 以 BOM 为准改写 |
| 板框 GKO 实测 59.995mm，PCBInfo 写 57.44mm | `check --only gerber-geom` |
| 交付目录里两个 `.epcb2` **同大小不同 SHA256** → 不知道哪个是最终版 | `check --only version` |
| **DRC 全零但有 15 个悬空焊盘**（DRC 不查焊盘是否真连上铜） | `check --only connectivity`（并查集 + 铺铜建模） |
| AI 画板时元件**超级重合**（用户投诉 3 次） | `generate` 的布局器带碰撞检测 + 自动缩放 |
| 原理图导线「创建成功但不落盘」 | `generate` 强制用 **Source API** |
| 改板后不知道这次改了什么 | `diff` 五层对比 + 风险分级 |
| 下单前不知道要花多少钱 | `cost` 物料 + 板费 + 贴片费区间 |

---

## 2. 快速开始

```bash
npm i -g lceda-forge        # 或直接 node src/cli.js

# 1) 不装 EDA 也能跑：纯文件检查（真实交付包目录）
lceda-forge check --offline --dir ./delivery

# 2) 一条龙：检查 → 修复 → 复检 → 购物车，给「能不能提交制造」判定
lceda-forge pipeline --dir ./delivery --out ./out --sets 5

# 3) 不装 EDA 也能看：演示模式
lceda-forge check --demo

# 4) 连着 EDA 时：导出交付包 + 跑 DRC
lceda-forge doctor
lceda-forge verify --dir ./project --out ./dist
```

---

## 3. 功能全景

### 3.1 二十五项设计校验（`check`）

| 检查项 | 查什么 | 手段 |
|---|---|---|
| **preflight** | 后端档位 / 当前文档类型 / 工程树 / 能力探测（typeof 扫描） | 一次性前置核对，可消掉约 1/4 的失败 |
| **drc** | 官方 DRC | `eda.pcb_Drc.check` |
| **netlist** | 原理图 ↔ PCB 网络一致性 | `getNetlistFile` + `pcb_Net` diff |
| **net-pcb** | 导出网表文件（.net）↔ PCB 实际网络集合（防产物与源不一致） | Protel2 解析 + `pcb_Net.getAllNetsName()` |
| **bom** | BOM 可采购性（立创编号） | 官方 BOM 导出 |
| **bom-file** | 交付目录里的 BOM（xlsx/csv）逐行审计，**不需要打开编辑器** | 零依赖 xlsx 读取 |
| **stackup** | 叠层与板框尺寸（多文档分段 + 墓碑过滤） | `.epcb2` 静态解析 |
| **drill-dedup** | 钻孔文件**跨文件 + 文件内**坐标重复 | Excellon 解析 |
| **drill-count** | PTH 孔数 = 金属化孔 + 过孔；NPTH 核对 | Excellon 计数 + PCBInfo 对账 |
| **deliverable** | 四类交付物齐全（Gerber ZIP 自动展开） | 文件扫描 + ZIP 展开 |
| **version** | 交付版本唯一性：同大小不同 SHA256、跨日期混装 | SHA256 + mtime |
| **gerber-geom** | Gerber 板框 vs PCBInfo；铜层数 vs 声明 | RS-274X 解析 |
| **dfm** | 线宽 / 钻孔 vs 工艺下限 | Gerber 光圈 + 钻孔 |
| **format** | 工程文件格式合法性（墓碑识别 + 末行无分隔符） | 逐行校验 |
| **bom-pnp** | PnP Device 与 BOM MPN 逐位号一致（SMT 厂按此核对物料） | xlsx/csv 对账 + `_C123` 后缀归一化 |
| **erc** | 单脚网络 / 重复网络 / LED 无限流（启发式）/ 空网络引脚 | Protel2 + JLCEDA JSON 双格式网表 |
| **design-rule** | 板子声明的线宽规则 ↔ 实际 Gerber 线宽 ↔ 工艺下限 | 读 `trackPhysics` + 光圈比对 |
| **via-dfm** | 过孔钻孔直径 / 环宽 / 非金属化安装孔 | `.epcb2` 的 VIA / PAD 记录 |
| **courtyard** | 元件封装本体重叠（COMPONENT→DEVICE→FOOTPRINT 链路） | 坐标变换 + 两两求交 |
| **connectivity** | **焊盘级物理连通性**（补 DRC 盲区：DRC 只比对网表，不查焊盘是否真连上铜） | 并查集 + 铺铜多边形 + 线段求交 |
| **clearance** | **安全间距**（官方 wiki 阈值：线宽 4mil 极限 / 免费打样过孔 >11.8mil / 非标钻头 / 铺铜到板框 / 20H 内缩） | Gerber 光圈 + VIA/POUR 记录 |
| **silkscreen** | 丝印可读性（位号缺失 / 字号过小 / 层不匹配 / 字号不统一 / 与相邻元件重叠） | ATTR + STRING + COMPONENT |
| **island** | **孤铜检测**（铺铜连通分量：三角形是三角剖分不是孤铜） | POURED.pourFill 并查集 |
| **three-w** | **3W 规则**（高速信号中心距 ≥3 倍线宽；差分对豁免） | LINE 平行对分析 |
| **stackup-quality** | 叠层质量（参考平面 / 信号层相邻 / 与官方 4/6 层方案比对） | LAYER + POUR + LINE |

### 3.2 三档官方连接（自动择优 + 失败转移）

| 档位 | 条件 | 实测每次调用 |
|---|---|---|
| `mcp` | 桌面客户端 v4.1.70+ 内置 MCP HTTP 常驻服务 | **55–92ms** |
| `cli` | 桌面客户端内置 CLI | 2.9–5s |
| `bridge` | 网页/在线版 + 官方扩展 Run API Gateway | ≈300ms |

规则：
- `auto`（默认）按 `mcp → cli → bridge` 探测，**谁真的连着就用谁**；
- 执行遇到「未连接 / 没有会话 / 未找到 CLI」这类连接性错误 → 换下一档重试一次；
- **业务错误绝不重试**（代码已执行过，重跑会重复落图元）；
- **客户端在跑但没有编辑器窗口时，自动开一个**（`doctor().recoverable === true`；`--no-open` 可禁用）。

**客户端自动探测**（无需手工配置路径）：
1. 环境变量 `LCEDA_FORGE_CLI` / `LCEDA_PRO_BIN` / `EASYEDA_PRO_BIN`
2. `PATH`
3. Windows 逐盘符扫描常见布局（`lceda-pro/`、`EasyEDA-Pro/`、`lichuang_eda/lceda-pro/`、`Program Files/…`）
4. 注册表 `Uninstall` 的 `InstallLocation`

> 实测：未加入 PATH 时也能自动找到 `F:\lceda-pro\lceda-pro.exe` 并连上 MCP（`:49630`）。

**覆盖档位**：`--backend auto|mcp|cli|bridge` 或环境变量 `LCEDA_FORGE_BACKEND`。

> 桥的连接语义：`/health` 的 `edaConnected:true` 才代表编辑器已连；只有 `service:easyeda-bridge` 表示仅服务在跑（`idle`，执行必失败）。

### 3.3 制造交付（`export` / `verify`）

`lceda-forge export --out dist` 产出：
- Gerber ZIP（`getGerberFile`）
- BOM xlsx（`getBomFile('BOM','xlsx')`）
- 贴片坐标 xlsx（`getPickAndPlaceFile`）
- 板信息 txt（`getPcbInfoFile`）
- `manifest.json`（文件清单 + 字节数 + 生成时间）

### 3.4 购物车 / 下单

```bash
# BOM CSV/xlsx → 立创购物车导入 CSV（两列：商品编号,购买数量；自动合并同 C 号、×套数、跳过 DNP）
node src/cli.js cart --bom BOM.xlsx --sets 5 --out cart-import.csv

# 生成下单链接（只返回 URL，不自动打开/付款）
node src/cli.js order --kind pcb
node src/cli.js order --kind smt
```

### 3.5 四种报告

`--json` / `--md <path>` / `--junit <path>`（GitHub Actions 可直读）/ `--html <path>`（单文件可视化）

### 3.6 自动修复（`fix`）

检查只是第一步 —— `fix` 把能确定修对的问题真正修掉：

| 修复项 | 做法 | 产物 |
|---|---|---|
| **重复钻孔** | 合并两个 PTH 钻孔文件，跨文件 + 文件内坐标去重 | `Drill_*_MERGED.DRL`（下单只传这一个） |
| **器件名不一致** | 以 BOM 的 Manufacturer Part 为准改写 PnP Device | `*_PnP_FIXED.csv`（原文件不动） |
| **版本冲突** | 把同大小不同 SHA256 的源文件归档 | `archive/`（保留一份，需人工确认） |

原则：**永不原地破坏**（默认写到 `.lceda-forge-fixed/`）、**先看后做**（`--dry-run`）、
**只修能确定修对的**（尺寸/电气/布局问题只给建议，见 `ADVISORY`）。

真实闭环验证：
```bash
lceda-forge check --offline --dir ./delivery   # ✘ 110 重复钻孔 + 3 个器件名不一致
lceda-forge fix --dir ./delivery --out ./fixed # ✔ 合并去重 + 改写 PnP
lceda-forge check --offline --only drill-dedup,bom-pnp --dir ./fixed  # ✔ 全部通过
```

### 3.7 一条龙流水线（`pipeline`）

把「检查 → 修复 → 复检 → 导出 → 购物车 → 下单链接」串成一条命令，并给出**可提交性判定**：

```bash
lceda-forge pipeline --dir ./delivery --out ./out --sets 5
```

```
  lceda-forge · 流水线
  ────────────────────────────────────────────────────────
  ✘ 设计校验           通过 11 · 失败 3 · 跳过 6 · 错误 0
  ✔ 自动修复           修复 3 项：重复钻孔合并去重、器件名不一致修复、版本冲突归档
  ✘ 修复后复检          复检 3 项：通过 2 · 失败 1（version 需人工确认保留哪份）
  ✔ 生成购物车 CSV      45 个料号 · 合计 505 pcs · 跳过 1 行
  ────────────────────────────────────────────────────────
  结论：可以提交制造 ✔
```

可提交性以**复检**结果为准（修复后的状态）；`version` 等需人工判断的项不算阻断。
产物含 `pipeline-report.json` / `pipeline-report.md` / `pipeline-report.html`。

### 3.8 电路生成（`generate` / `apply`）

把「需求 → 电路」做成**确定性管道**，而不是让模型直接吐坐标
（那会导致元件重叠、导线不落盘）：

```bash
lceda-forge generate --spec examples/led.json --out ./generated
lceda-forge apply --dir ./generated    # 写入画板（需连接编辑器）
```

三层设计：
1. **IR**（`Circuit`）：器件 + 引脚连接 + 网络名，与坐标无关
2. **布局器**：栅格化自动摆放 + 碰撞检测 + **器件多时自动缩放**（40 个器件仍不重叠）
3. **写入器**：优先 **Source API**（实测 4.1.97 可用，导线持久），可退回旧图元 API

关键约束（来自真实踩坑）：
- 旧 `sch_PrimitiveWire.create` 返回成功但**不落盘** → 必须用 `sch_SourcePrimitiveWire.add`
- 引脚坐标从 `sch_SourcePin.getGeometry` 读，不自己算
- 坐标单位 10mil，A4 ≈ 1170×825，原点左下、Y 向上
- 生成前先本地校验（引脚引用、电源地 flag、布局越界/重叠），全部通过才建议写画板

### 3.9 交付对比（`diff`）

改板后重新交付，需要回答「这次改了什么、会不会影响制造」：

```bash
lceda-forge diff --a ./delivery-1122 --b ./delivery-1204
```

对比五层：**文件哈希 / 钻孔坐标 / 板信息 / 网表 / BOM**，并给风险评估：

| 维度 | 判定 |
|---|---|
| 板框尺寸、铜箔层数、网表、Gerber 铜层变化 | **高风险**（需重新确认层叠/阻抗/外壳） |
| BOM 换料（MPN 变）、钻孔增删 | 中风险（需重新核对采购/贴片/孔位） |
| 仅换立创编号（MPN 未变） | 低风险（只需确认供应商/库存） |

> 关键区分：**「换料」只认 MPN 变了**；仅立创编号变是换供应商，不是换料。
> 真实数据验证：11-22 包 → 12-04 五套包，Gerber/网表/板信息**完全相同**，
> BOM 换料 0 / 仅换立创编号 42 —— 正是「换供应商不换料」。

### 3.10 成本估算（`cost`）

下单前心里有数的**量级估算**（非官方报价）：

```bash
lceda-forge cost --dir ./delivery --sets 5
```

三块：**物料 + 板费 + 贴片费**。关键做法：
- 物料按 **MPN 细化区间**（ESP32 识别为 MCU、TPS 识别为电源 IC），比按位号粗分类准得多
- 板费按面积 + 层数 + 工艺（沉金更贵）
- 贴片费按**焊点数**（不是元件数），扩展库元件另加钱
- 明确声明「非立创官方报价」，受 MOQ/整盘包装/批量折扣影响

### 3.11 HTML 可视化报告

```bash
lceda-forge check --dir ./delivery --html report.html
```

**单文件**（无外链、无 JS、内联 CSS）、响应式、打印友好、XSS 安全 ——
可直接打开、邮件发送或作为 CI artifact 存档。

---

### 3.12 官方工艺阈值（`clearance` 的依据）

来源：[嘉立创 wiki「PCB设计中的安全间距」](https://wiki.lceda.cn/zh-hans/design-production/pcb-design/knowledge-point/safety-spacing.html)（2026-12 核对）

| 项 | 官方原文 | 代码常量 | 真实板实测 |
|---|---|---|---|
| 最小线宽线距 | 「最小线宽线距为 4mil 或 3.5mil」 | `WIKI.minTraceMil = 4` | 7.99mil ✔ |
| 设计建议 | 「不应挑战工艺极限，通常 ≤6mil」 | `WIKI.adviseTraceMil = 6` | 7.99mil ✔ |
| 免费打样过孔 | 「免费打样过孔应大于 11.8/17.7mil」 | `WIKI.freeSampleViaHoleMil = 11.8` | 12mil ✔ |
| 标准钻头 | 「8/16、10/20、12/24、11.8/19.7、13.8/27.6、23.6/39.4mil」 | `WIKI.standardViaHolesMil` | 12mil（标准） |
| 20H 规则 | 「内缩 1mm，或必须 ≥20mil，优先 40mil」 | `WIKI.pullback20HMmil = 20` | 12mil（info） |

**两处实测纠正**：
- **误报已修**：铺铜多边形是**设计区域**，实际铜皮会按安全间距规则再内缩；真实量产板（DRC 全绿）的 POUR 本身就画在 12mil 内缩处 → 改为 `<3mil` 才 FAIL，3~20mil 只给 info
- **漏报已修**：`via-dfm` 原用 0.2mm（7.87mil）作孔径下限，比官方免费打样下限 11.8mil 更宽松 → 收紧到 0.2997mm；真实板 12mil，收紧后零误报

## 4. 目标验收表

| # | 目标 | 状态 |
|---|---|---|
| A1 | 只用官方能力（CLI / MCP / 官方扩展桥 + `eda.*`） | ✅ |
| A2 | 三档自动择优 + 连接性失败转移，业务错误不重试 | ✅ |
| A3 | 零运行时依赖（Node 内置模块；含自研 xlsx 读取与 ZIP 展开） | ✅ |
| A4 | 纯文件检查可进 CI（不需要装 EDA） | ✅ |
| A5 | 每条结论可追溯到文件/坐标/位号 | ✅ |
| A6 | 二十五项校验覆盖设计→制造全链路 | ✅ |
| A7 | 自动修复 + 修复后复检（闭环验证） | ✅ |
| A8 | 一条龙流水线给出可提交性判定 | ✅ |
| A9 | 电路生成（IR → 布局 → 官方 API 代码） | ✅ |
| A10 | 交付包五层对比 + 风险分级 | ✅ |
| A11 | 成本估算（物料/板费/贴片，按 MPN 细化） | ✅ |
| A12 | 四种报告格式（JSON/Markdown/JUnit/HTML） | ✅ |
| A13 | 303 个测试断言（33 个测试案例），CI 三版本矩阵全绿 | ✅ |
| A14 | 真实交付包验证（3 个样本，命中 8 类真实缺陷） | ✅ |

---

## 5. 测试

```bash
node --test        # 303 个断言，33 个测试案例
npm run check      # 语法 + 链接检查
npm run demo       # 演示模式（不需要装 EDA）
```

| 案例 | 文件 | 覆盖 | 断言数 |
|---|---|---|---|
| **Case 1 · DRC** | `test/case-01-drc.test.mjs` | 0 违规 / 有违规 / 调用失败 | 3 |
| **Case 2 · 网表** | `test/case-02-netlist.test.mjs` | 一致 / 不一致 / 空 / 字段解析 | 5 |
| **Case 3 · BOM** | `test/case-03-bom.test.mjs` | 立创编号 / 格式错 / 缺列 / 表头变体 | 5 |
| **Case 4 · 叠层** | `test/case-04-stackup.test.mjs` | 层数 / 板框尺寸 / 期望值 / 无文件 | 6 |
| **Case 5 · CLI** | `test/case-05-cli.test.mjs` | 退出码 / 报告落盘 / JSON / 未知命令 | 6 |
| **Case 6 · 交付** | `test/case-06-delivery.test.mjs` | 钻孔重复 / 文件内重复 / 交付齐全 / 缺失 | 6 |
| **Case 7 · 导出** | `test/case-07-export.test.mjs` | Gerber/BOM/PnP/Info 落盘 / 失败处理 | 5 |
| **Case 8 · 下单** | `test/case-08-order.test.mjs` | 五种下单种类 / 失败 / 不自动打开 | 5 |
| **Case 9 · 格式** | `test/case-09-format.test.mjs` | BOM/CRLF/缺分隔符/末行无分隔符/非 DOCHEAD/坏 JSON/缺 id | 8 |
| **Case 10 · 购物车** | `test/case-10-cart.test.mjs` | 合并 / ×套数 / DNP / 两列 / 缺列 / 落盘 / xlsx | 6 |
| **Case 11 · PCBInfo/孔数** | `test/case-11-pcbinfo.test.mjs` | 中文 PCBInfo 解析 / 英文兼容 / 孔数一致 / 不一致 / 无 PCBInfo / 无 DRL | 6 |
| **Case 12 · BOM/PnP** | `test/case-12-bom-pnp.test.mjs` | 一致 / 器件名不一致 / 后缀归一化 / PnP 表头 / 缺 PnP 跳过 | 5 |
| **Case 13 · ERC** | `test/case-13-erc.test.mjs` | 网表解析 / 单脚 / 重复网络 / LED 无限流 / 干净网表 / 跳过 | 5 |
| **Case 14 · 预检** | `test/case-14-preflight.test.mjs` | 健康 / 无文档 / 未知类型 / 能力缺失 / importChanges 警告 / 无 PCB / 调用失败 / 不可枚举方法 / demo | 9 |
| **Case 15 · 网表↔PCB** | `test/case-15-net-pcb.test.mjs` | 子集通过 / 缺失 fail / 大小写归一 / 无 PCB 网络 / 无 .net / 离线跳过 | 6 |
| **Case 16 · 会话/降级** | `test/case-16-session.test.mjs` | recoverable 判定 / 自动开会话 / 预检超时降级 / 探测形状 / Source API 探测 / 超时保护 / 连接性错误识别 | 8 |
| **Case 17 · xlsx** | `test/case-17-xlsx.test.mjs` | 列换算 / 共享字符串 / sheet 解析 / 非 ZIP 报错 / CSV 转义 / 真实 xlsx / 统一表格 / ZIP entry | 8 |
| **Case 18 · JLCEDA 网表** | `test/case-18-jlceda-net.test.mjs` | pinInfoMap 重建网络 / 空网络引脚 / 组件属性 / 线宽规则 / 格式自动识别 / ERC / design-rule / 低于工艺 / Protel2 skip | 9 |
| **Case 19 · BOM 列名** | `test/case-19-bom-columns.test.mjs` | 官方/采购版/极简表头 / 厂商料号不误认 / 组合编号解析 / 有效性 / 合计行跳过 | 7 |
| **Case 20 · 过孔/版本** | `test/case-20-via-version.test.mjs` | 过孔合格 / 孔太小 / 环宽太小 / 安装孔 / 无文件 / 版本冲突 / 单文件 / 空目录 | 8 |
| **Case 21 · 元件重叠** | `test/case-21-courtyard.test.mjs` | 相距很远 / 重叠报面积 / 不同层 / 焊盘包围盒退化 / 无文件 / 旋转 / 底层镜像 / overlapOf / 解析链路 | 9 |
| **Case 22 · 物理连通** | `test/case-22-connectivity.test.mjs` | 走线连通 / 缺失 fail / 铺铜连通 / 空网络焊盘 / ATTR 位号 / padNet 字段 / 点在多边形 / 嵌套 path / 无文件 / 分组数 | 10 |
| **Case 23 · 自动修复** | `test/case-23-fix.test.mjs` | 合并去重 / dry-run / 无重复不动 / 渲染可读回 / PnP 改写 / 修好能过检（闭环）/ 一致不动 / 版本归档 / only 过滤 / ADVISORY | 10 |
| **Case 24 · 流水线** | `test/case-24-pipeline.test.mjs` | 修复→复检→可提交 / 干净工程 / 离线 skip / 跳阶段 / cart / 报告 / 阶段定义 | 7 |
| **Case 25 · 电路生成** | `test/case-25-generate.test.mjs` | IR 归一 / 位号重复 / 缺库名 / 空电路 / 引脚校验 / flag 提示 / 单脚网络 / 布局不重叠 / 40 器件自适应 / 重叠检测 / 越界检测 / Source API / 旧 API 退回 / getGeometry / 单脚跳过 / 电源地标志 / 无 flag 跳过 / 完整方案 / 校验失败 / 确定性 | 20 |
| **Case 26 · 交付对比** | `test/case-26-diff.test.mjs` | 文件差异 / 钻孔增删 / 板信息变化 / 网表新增 / 换料vs换编号 / 风险评估 / 相同无风险 / 文本渲染 / 优雅降级 | 9 |
| **Case 27 · 成本估算** | `test/case-27-cost.test.mjs` | 位号分类 / MPN 细化 / 区间收窄 / DNP 跳过 / 单价覆盖 / 面积层数 / 沉金 / 缺尺寸 / 焊点计费 / 扩展库 / 元件数估算 / 完整估算 / 无 BOM / 渲染 / 价格表 | 14 |
| **Case 28 · HTML 报告** | `test/case-28-html.test.mjs` | 转义 / 完整文档 / 单文件无外链 / 统计卡 / 结论着色 / findings 着色 / XSS 防护 / 截断 / 流水线 / 不可提交 | 10 |
| **Case 30 · 丝印** | `test/case-30-silkscreen.test.mjs` | 层 ID / textBox / 旋转 / 多行 / 齐全 / 缺失 / 字号 / 层不匹配 / 底层 / **遮挡只给 info（回归）** / 远离 / 字号不统一 / 自由文字 / 无文件 / 阈值覆盖 | 15 |
| **Case 31 · 孤铜** | `test/case-31-island.test.mjs` | 阈值 / 单位转 mil / 首尾去重 / 退化判定 / **共享顶点合并（三角剖分不误报）** / 独立分量 / 大铜皮 / 极小残留 / 疑似 / keepIsland / 关联 POUR / POUR 已删 / 多个 / 描边 / pourFill 空 / 无 POURED / 无文件 / 阈值覆盖 | 17 |
| **Case 32 · 3W 规则** | `test/case-32-three-w.test.mjs` | 阈值 / 高速识别 / 电源排除 / 差分对识别 / 非差分对 / ≥3W / <3W / **官方示例 5mil+15mil** / 14mil 违规 / 差分对豁免 / 同网络 / 不同层 / 垂直 / 投影不重叠 / 短平行 / 普通信号 / 无文件 / 阈值覆盖 / 违规明细 | 19 |
| **Case 33 · 叠层质量** | `test/case-33-stackup-quality.test.mjs` | 官方方案表 / 纯信号层 / **带参考铺铜的信号层（回归）** / 地平面 / 电源平面 / 空层 / 方案匹配 / 部分匹配 / 层数不符 / 四层标准无 warn / 全信号 warn / **S-G-P-S 电源参考只 info（回归）** / 2 层跳过 / 正交 / 无文件 / 证据完整 | 17 |
| **Case 29 · 安全间距** | `test/case-29-clearance.test.mjs` | wiki 阈值表 / 线宽低于极限 / 极限区 warn / 达标 / 过孔低于免费打样下限 / 标准 12mil / 非标钻头 / 达标非标 / 铺铜贴边 / **12mil 不误报（回归）** / 20H info / 20H 达标 / 空目录 / 阈值覆盖 / 证据完整 | 15 |

> **真实项目验证报告**（3 个真实样本，命中 8 类真实缺陷）：
> [docs/VALIDATION.md](docs/VALIDATION.md)
>
> **赛事提交报告**（硬指标 / 功能矩阵 / 缺陷清单 / 修复闭环 / 复现命令）：
> [docs/SUBMISSION.md](docs/SUBMISSION.md)

---

## 6. 已知限制

详见 [docs/KNOWN-LIMITS.md](docs/KNOWN-LIMITS.md)。要点：

- `importChanges()` 返回 true 但可能什么都不导入；传 `force=true` 会重置布局
- 旧 `sch_PrimitiveWire.create` / `setState_Net` 不落盘 → **改用 Source API**（实测 4.1.97 可用）
- **没有 API 重建铺铜**（`pcb_PrimitivePour.rebuild` 不存在）→ 需在编辑器手动重建后再跑 DRC
- `autoRouting` 900s 硬上限，超时不保留中间结果；密集 4 层板 routability 可能为 0
- `getNetlistFile()` 无参会挂起 >60s → 必须传 `('NET','Protel2')` + 超时保护
- 下单 URL API 需客户端 4.1.115+（实测 4.1.97 缺失）
- `saveFileToFileSystem` 无 force 参数；headless 下抛 FileReader 错误

---

## 7. 目录结构

```
lceda-forge/
├── src/
│   ├── cli.js              CLI 入口（14 个命令）
│   ├── connector/          三档官方连接（mcp / cli / bridge + 失败转移）
│   ├── checks/             20 个检查器
│   ├── format/             解析层（epcb2 / netlist / excellon / gerber / pcbinfo / xlsx / table / footprint / connectivity）
│   ├── fix/                自动修复 + 流水线编排
│   ├── generate/           电路生成（IR → 布局 → 官方 API 代码）
│   ├── diff/               交付包对比
│   ├── cost/               成本估算
│   ├── export/             制造交付包导出
│   ├── report/             JSON / Markdown / JUnit / HTML 报告
│   ├── cart.js             立创购物车 CSV
│   ├── order.js            下单链接
│   └── demo.js             演示模式连接器
├── test/                   33 个测试案例（303 断言）
├── test-fixtures/          夹具（含真实 xlsx）
├── examples/               电路描述示例
├── docs/                   SUBMISSION（赛事提交报告）/ VALIDATION / KNOWN-LIMITS / COMPATIBILITY / WIKI-INDEX / VIDEO-SCRIPT
├── skill/SKILL.md          Agent 技能说明
└── .github/workflows/      CI（Node 20/22/24 矩阵）
```

---

## 8. 面向 AI Agent

`skill/SKILL.md` 提供完整的技能说明：何时用哪个命令、每个检查项的判定标准、
已知陷阱与推荐工作流。Agent 可以直接把它当工具说明书。

```bash
# 典型 Agent 工作流
lceda-forge doctor                                   # 先确认连接
lceda-forge check --dir ./delivery --json            # 机器可读
lceda-forge fix --dir ./delivery --dry-run           # 先看要改什么
lceda-forge pipeline --dir ./delivery --out ./out    # 一条龙
```

---

## 9. 兼容性

| 环境 | 状态 |
|---|---|
| Node 20 / 22 / 24 | ✅ CI 矩阵全绿 |
| Windows / Linux / macOS | ✅ 纯 Node，无平台依赖 |
| 嘉立创 EDA Pro 桌面客户端 4.1.97 | ✅ 实测（MCP + CLI） |
| 嘉立创 EDA Pro 网页版 + Run API Gateway | ✅ bridge 档 |
| DeepSeek / Claude / GPT | ✅ 纯 CLI，任意 Agent 可调用 |

详见 [docs/COMPATIBILITY.md](docs/COMPATIBILITY.md)。

---

## 10. 许可

MIT · 作者 [WindyPro-rourou](https://github.com/WindyPro-rourou)
