# lceda-forge · 嘉立创 EDA 工程锻造厂`n`n[![CI](https://github.com/WindyPro-rourou/lceda-forge/actions/workflows/ci.yml/badge.svg)](https://github.com/WindyPro-rourou/lceda-forge/actions/workflows/ci.yml)

> 把「AI 画板」升级成**可复现、可审计、可 CI** 的 PCB 工程流水线。

`#嘉立创EDA AI生态热身赛`

---

## 1. 这是什么

`lceda-forge` 是一个面向 **嘉立创 EDA 专业版（EasyEDA Pro）** 的工程化工具：它不负责「再画一块板」，而是负责**把已经画出来的板子验证到可以打样、可以交付、可以回归**。

一句话对比：

| | AI 画板类工具 | **lceda-forge** |
|---|---|---|
| 目标 | 从 0 生成原理图/PCB | **把设计变成可交付的工程** |
| 检查 | 让 AI 顺手跑一下 DRC | **DRC / 网表 / BOM / 叠层 四项硬门禁，可进 CI** |
| 交付 | 手动导出 | **一条命令出 Gerber + BOM + 坐标 + 板信息 + manifest** |
| 回归 | 无 | **改一个焊盘，CI 立刻变红并指出是哪条规则** |

**核心洞察**：`.eprj3` 是**纯文本文件夹工程**，天生适合 Git。但现实中 PCB 设计仍然靠「人眼看编辑器」验收——`lceda-forge` 让 PCB 也能像软件一样做 **PR 质量门**。

---

## 2. 它解决什么问题（来自真实项目）

以下问题不是假设，来自我们用 AI 真实完成并下单打样的两块板（4 层 WORDO 单词机、USB 光感小板）：

| 真实痛点 | 后果 | `lceda-forge` 的应对 |
|---|---|---|
| AI 生成的原理图连线可能错，且**每次生成结果都不一样** | 打样回来是错板 | `netlist` 检查：原理图 ↔ PCB 网表逐网络比对 |
| BOM 里漏了立创编号 | SMT 贴片下不了单 / 要人工补 | `bom` 检查：逐行校验 `C+数字` |
| 板框尺寸/层数改错没人发现 | 外壳装不进 / 价格翻倍 | `stackup` 检查：静态解析 `.epcb2` 的 LAYER + POLY |
| DRC 跑完是 0，但换台机器/换个人又变红 | 无法回归 | 全部检查脚本化，进 CI |
| 交付文件散落各处，缺哪个不知道 | 下单前反复核对 | `export` 一键出包 + `manifest.json` |

---

## 3. 功能

### 3.1 四项设计校验

| 检查 | 查什么 | 依据 |
|---|---|---|
| **drc** | DRC 违规数必须为 0，逐条列出规则/图元 | `sch_Drc.check(true,false,true)` / `pcb_Drc.check(true,false,true)` |
| **netlist** | 原理图网络集合 ↔ PCB 网络集合完全一致 | `sch_ManufactureData.getNetlistFile()` + `pcb_Net.getAllNetsName()` |
| **bom** | 每行有 Designator / Quantity>0 / 立创编号 `C\d+` | `sch_ManufactureData.getBomFile('BOM','csv')` |
| **stackup** | 板框存在、尺寸符合期望、层数符合期望 | **静态解析 `.epcb2`**（不需要打开编辑器） |`n| **drill-dedup** | PTH 全孔文件与 Via 单独文件不得有相同坐标（防重复钻孔） | 解析 `.DRL` Excellon 坐标集合求交集 |`n| **deliverable** | Gerber / BOM / PnP / 板信息 四类齐全且非空 | 交付目录扫描 + 归类 |`n| **gerber-geom** | GKO 板框实际尺寸 vs PCBInfo 声明尺寸（容差 0.1mm） | 解析 RS-274X 坐标 + PCBInfo Size |`n| **dfm** | 最小线宽 / 最小钻孔是否低于嘉立创工艺能力 | Gerber 光圈 + Excellon 刀具 |`n| **format** | `.epcb2`/`.esch2` 记录格式是否合法（BOM/缺竖线/非 DOCHEAD/坏载荷） | 行式记录解析（官方 `format validate` 未内置时等价实现） |`n| **drill-count** | PTH 孔数 = 金属化孔 + 过孔；NPTH 数量核对 | Excellon 计数 + PCBInfo 对账 |`n| **bom-pnp** | PnP Device 与 BOM MPN 逐位号一致（SMT 厂按此核对物料） | xlsx/csv 对账 + `_C123` 后缀归一化 |`n| **erc** | 单脚网络 / 重复网络 / LED 无限流（启发式） | Protel2 网表解析 |`n| **bom-file** | 交付目录里的 BOM（xlsx/csv）逐行审计，**不需要打开编辑器** | 零依赖 xlsx 读取 |`n| **design-rule** | 板子声明的线宽规则（JLCEDA JSON `designRule`）↔ 实际 Gerber 线宽 ↔ 工艺下限 | 读 `trackPhysics` + 光圈比对 |`n| **via-dfm** | 过孔钻孔直径 / 环宽 / 非金属化安装孔 | `.epcb2` 的 VIA / PAD 记录 |`n| **version** | 交付版本唯一性：同大小不同 SHA256 的源文件、跨日期混装 | SHA256 + mtime |`n| **courtyard** | 元件封装本体重叠（COMPONENT→DEVICE→FOOTPRINT 链路，layerId 48 本体轮廓） | 坐标变换 + 两两求交 |`n| **connectivity** | **焊盘级物理连通性**（补 DRC 盲区：DRC 只比对网表，不查焊盘是否真连上铜） | 并查集 + 铺铜多边形 + 线段求交 |`n`n### 3.6 自动修复（`fix`）`n`n检查只是第一步 —— `fix` 把能确定修对的问题真正修掉：`n`n| 修复项 | 做法 | 产物 |`n|---|---|---|`n| **重复钻孔** | 合并两个 PTH 钻孔文件，跨文件 + 文件内坐标去重 | `Drill_*_MERGED.DRL`（下单只传这一个） |`n| **器件名不一致** | 以 BOM 的 Manufacturer Part 为准改写 PnP Device | `*_PnP_FIXED.csv`（原文件不动） |`n| **版本冲突** | 把同大小不同 SHA256 的源文件归档 | `archive/`（保留一份，需人工确认） |`n`n原则：**永不原地破坏**（默认写到 `.lceda-forge-fixed/`）、**先看后做**（`--dry-run`）、`n**只修能确定修对的**（尺寸/电气/布局问题只给建议，见 `ADVISORY`）。`n`n真实闭环验证：`n```bash`nlceda-forge check --offline --dir ./delivery   # ✘ 110 重复钻孔 + 3 个器件名不一致`nlceda-forge fix --dir ./delivery --out ./fixed # ✔ 合并去重 + 改写 PnP`nlceda-forge check --offline --only drill-dedup,bom-pnp --dir ./fixed  # ✔ 全部通过`n````n`n### 3.7 一条龙流水线（`pipeline`）`n`n把「检查 → 修复 → 复检 → 导出 → 购物车 → 下单链接」串成一条命令，并给出**可提交性判定**：`n`n```bash`nlceda-forge pipeline --dir ./delivery --out ./out --sets 5`n````n`n```n  lceda-forge · 流水线`n  ────────────────────────────────────────────────────────`n  ✘ 设计校验           通过 11 · 失败 3 · 跳过 6 · 错误 0`n  ✔ 自动修复           修复 3 项：重复钻孔合并去重、器件名不一致修复、版本冲突归档`n  ✘ 修复后复检          复检 3 项：通过 2 · 失败 1（version 需人工确认保留哪份）`n  ✔ 生成购物车 CSV      45 个料号 · 合计 505 pcs · 跳过 1 行`n  ────────────────────────────────────────────────────────`n  结论：可以提交制造 ✔`n```

可提交性以**复检**结果为准（修复后的状态）；`version` 等需人工判断的项不算阻断。`n产物含 `pipeline-report.json` / `pipeline-report.md`。`n`n### 3.8 电路生成（`generate` / `apply`）`n`n把「需求 → 电路」做成**确定性管道**，而不是让模型直接吐坐标`n（那会导致元件重叠、导线不落盘）：`n`n```bash`nlceda-forge generate --spec examples/led.json --out ./generated`nlceda-forge apply --dir ./generated    # 写入画板（需连接编辑器）`n````n`n三层设计：`n1. **IR**（`Circuit`）：器件 + 引脚连接 + 网络名，与坐标无关`n2. **布局器**：栅格化自动摆放 + 碰撞检测 + **器件多时自动缩放**（40 个器件仍不重叠）`n3. **写入器**：优先 **Source API**（实测 4.1.97 可用，导线持久），可退回旧图元 API`n`n关键约束（来自真实踩坑）：`n- 旧 `sch_PrimitiveWire.create` 返回成功但**不落盘** → 必须用 `sch_SourcePrimitiveWire.add``n- 引脚坐标从 `sch_SourcePin.getGeometry` 读，不自己算`n- 坐标单位 10mil，A4 ≈ 1170×825，原点左下、Y 向上`n- 生成前先本地校验（引脚引用、电源地 flag、布局越界/重叠），全部通过才建议写画板`n`n### 3.9 交付对比（`diff`）`n`n改板后重新交付，需要回答「这次改了什么、会不会影响制造」：`n`n```bash`nlceda-forge diff --a ./delivery-1122 --b ./delivery-1204`n````n`n对比五层：**文件哈希 / 钻孔坐标 / 板信息 / 网表 / BOM**，并给风险评估：

| 维度 | 判定 |`n|---|---|`n| 板框尺寸、铜箔层数、网表、Gerber 铜层变化 | **高风险**（需重新确认层叠/阻抗/外壳） |`n| BOM 换料（MPN 变）、钻孔增删 | 中风险（需重新核对采购/贴片/孔位） |`n| 仅换立创编号（MPN 未变） | 低风险（只需确认供应商/库存） |`n`n> 关键区分：**「换料」只认 MPN 变了**；仅立创编号变是换供应商，不是换料。
> 真实数据验证：11-22 包 → 12-04 五套包，Gerber/网表/板信息**完全相同**，
> BOM 换料 0 / 仅换立创编号 42 —— 正是「换供应商不换料」。`n| **preflight** | 后端档位 / 当前文档类型 / 工程树 / 能力探测（typeof 扫描） | 一次性前置核对，可消掉约 1/4 的失败 |`n| **net-pcb** | 导出网表文件（.net）↔ PCB 实际网络集合（防产物与源不一致） | Protel2 解析 + `pcb_Net.getAllNetsName()` |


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

### 3.3 制造交付

`lceda-forge export --out dist` 产出：

```
dist/
├── Gerber_*.zip          # Gerber（含钻孔）
├── BOM_*.xlsx            # 物料清单
├── Pick_Place_*.xlsx     # 贴片坐标
├── PCB_INFO_*            # 板信息
└── manifest.json         # 本次导出的元数据（档位/文件/降级项）
```

### 3.4 购物车 / 下单\n\n```bash\n# BOM CSV → 立创购物车导入 CSV（两列：商品编号,购买数量；自动合并同 C 号、×套数、跳过 DNP）\nnode src/cli.js cart --bom BOM.csv --sets 5 --out cart-import.csv\n\n# 生成下单链接（只返回 URL，不自动打开/付款）\nnode src/cli.js order --kind pcb\nnode src/cli.js order --kind smt\n```\n\n### 3.5 四种报告

`终端`（人看）、`Markdown`（贴 PR）、`JSON`（机器读）、`JUnit XML`（CI 原生消费）。

---

## 4. 目标验收表

> 评审可直接按此表逐项复现。所有命令在仓库根目录执行，无需安装任何依赖。

| # | 立项目标 | 复现命令 | 预期结果 | 自动化验证 |
|---|---|---|---|---|
| **A1** | 三档连接可自检 | `node src/cli.js doctor --demo` | 输出 `demo 档位可用`，退出码 0 | `case-05e` |
| **A2** | DRC 0 门禁 | `node src/cli.js check --demo` | `DRC 0 违规` ✔，退出码 0 | `case-01a` |
| **A3** | DRC 违规可定位 | `node src/cli.js check --demo --scenario fail` | 列出 `Clearance`、`L1x` 图元，退出码 **1** | `case-01b` |
| **A4** | 网表一致性 | `node src/cli.js check --demo --scenario fail` | 指出 `原理图有、PCB 没有：MID` | `case-02c` |
| **A5** | BOM 立创编号 | `node src/cli.js check --demo --scenario fail` | 指出 `C1：缺立创编号` | `case-03b` |
| **A6** | 叠层/板框静态校验（无需 EDA） | `node src/cli.js check --offline --dir test-fixtures/e2e-project` | 解析出 4 层 / 96.52×49.53mm，退出码 0 | `case-04a/04b` |`n| **A6.1** | 钻孔重复检测 | `node src/cli.js check --offline --dir test-fixtures/drill-duplicate` | 报出 `2 个相同坐标`，退出码 1 | `case-06b` |`n| **A6.2** | 交付包完整性 | `node src/cli.js check --offline --dir test-fixtures/delivery-complete` | 四类齐全，退出码 0 | `case-06d` |`n| **A6.3** | 板框尺寸交叉校验 | `node src/cli.js check --offline --only gerber-geom --dir test-fixtures/gerber-mismatch` | 报出 `59.995×40.005 vs 57.44×39.75`，退出码 1 | `case-07d` |`n| **A6.4** | DFM 工艺能力 | `node src/cli.js check --offline --only dfm --dir test-fixtures/dfm-bad` | 报出线宽 0.08mm / 钻孔 0.15mm 低于能力，退出码 1 | `case-08b` |`n| **A6.5** | 工程文件格式 | `node src/cli.js check --offline --only format --dir test-fixtures/format-bad` | 报出 BOM / 缺 DOCHEAD，退出码 1 | `case-09f` |`n| **A6.7** | 孔数对账 | `node src/cli.js check --offline --only drill-count --dir test-fixtures/drill-count-bad` | PTH 5 ≠ 2+1，退出码 1 | `case-11d` |`n| **A6.6** | 下单链接（不自动付款） | `node src/cli.js order --demo --kind pcb` | 打印链接，退出码 0 | `order --demo` |`n| **A13** | 演示视频 | 见 `docs/VIDEO-SCRIPT.md` | 3 分钟完整演示 + 话题 | 人工 |
| **A14** | 多模型兼容 | 见 `docs/COMPATIBILITY.md` | T1–T3 通过记录 | 人工 |
| **A7** | 报告落盘 | `node src/cli.js check --demo --junit r.xml --md r.md` | 两个文件生成且格式合法 | `case-05c` |
| **A8** | 机器可读 | `node src/cli.js check --demo --json` | 合法 JSON，含 `summary`/`results` | `case-05d` |
| **A9** | 退出码语义 | 见 A2/A3 | 0=通过 / 1=不通过 / 2=环境错误 | `case-05a/05b/05f` |
| **A10** | 制造交付包 | `node src/cli.js export --out dist` | 4 类产物 + `manifest.json` | 需真实客户端 |
| **A11** | CI 集成 | push / PR | Actions 自动跑 `npm test` | 本仓 CI |
| **A12** | Agent 可用 | `skill/SKILL.md` | AI 按文档可独立完成校验 | 文档 |

---

## 5. 快速开始

### 5.1 不需要 EDA 的 30 秒体验（推荐先跑这个）

```bash
git clone https://github.com/WindyPro-rourou/lceda-forge.git
cd lceda-forge
node src/cli.js check --demo                # 全绿
node src/cli.js check --demo --scenario fail # 变红，看清每条问题
node --test                                  # 219 个断言
```

### 5.2 接入真实工程

前置：安装 **嘉立创 EDA 专业版客户端 v4.1.70+**（内置 CLI/MCP），打开任意工程窗口。

```bash
# 1) 自检连接
node src/cli.js doctor
#    ✔ 已连接：mcp · 4.1.97 · :49630

# 2) 校验工程（.eprj3 目录）
node src/cli.js check --dir "C:/Users/me/Documents/LCEDA-Pro/projects/MyBoard"

# 3) 导出打样包
node src/cli.js export --out dist

# 4) 一条命令走完
node src/cli.js verify --dir ./MyBoard --out dist
```

### 5.3 配置文件（可选）

在工程目录放 `lceda-forge.config.json`：

```json
{
  "expect": {
    "sizeMm": [96.5, 49.5],
    "layerCount": [4],
    "minSizeMm": 20
  }
}
```

---

## 6. 三个可运行测试案例（赛事要求）

| 案例 | 文件 | 覆盖 | 断言数 |
|---|---|---|---|
| **Case 01 · DRC** | `test/case-01-drc.test.mjs` | 0 违规通过 / 有违规失败 / 调用失败不静默 | 3 |
| **Case 02 · 网表** | `test/case-02-netlist.test.mjs` | 解析 / 一致 / 缺网络 / 多网络 / 无 PCB 跳过 | 5 |
| **Case 03 · BOM** | `test/case-03-bom.test.mjs` | 齐全 / 缺编号 / 格式错 / 缺列 / 数量 0 / 逗号分隔 | 6 |
| **Case 04 · 叠层** | `test/case-04-stackup.test.mjs` | 解析 / 尺寸匹配 / 尺寸不符 / 无 PCB 目录 / 缺板框 | 5 |
| **Case 05 · CLI E2E** | `test/case-05-cli-e2e.test.mjs` | 退出码 / JUnit / Markdown / JSON / doctor / 未知命令 | 6 |`n| **Case 06 · 制造交付** | `test/case-06-delivery.test.mjs` | Excellon 解析 / 钻孔去重 / 交付包齐全 / 缺件 / 源工程跳过 | 7 |`n| **Case 07 · Gerber 几何** | `test/case-07-gerber.test.mjs` | Gerber 解析 / PCBInfo mil&mm / 尺寸不符 / 一致 / 无 GKO 跳过 / 期望不符 | 7 |`n| **Case 08 · DFM** | `test/case-08-dfm.test.mjs` | 光圈解析 / 线宽钻孔超限 / 合格 / 阈值可配 / 源工程跳过 | 5 |`n| **Case 09 · 文件格式** | `test/case-09-format.test.mjs` | 合法 / 缺 DOCHEAD / 缺竖线 / BOM / 坏载荷 / 目录级 / 跳过 | 7 |`n| **Case 10 · 购物车** | `test/case-10-cart.test.mjs` | 同 C 号合并 / ×套数 / DNP 跳过 / 两列 CSV / 缺列报错 / 落盘 | 5 |`n| **Case 11 · PCBInfo/孔数** | `test/case-11-pcbinfo.test.mjs` | 中文 PCBInfo 解析 / 英文兼容 / 孔数一致 / 不一致 / 无 PCBInfo / 无 DRL | 6 |`n| **Case 12 · BOM/PnP** | `test/case-12-bom-pnp.test.mjs` | 一致 / 器件名不一致 / 后缀归一化 / PnP 表头 / 缺 PnP 跳过 | 5 |`n| **Case 13 · ERC** | `test/case-13-erc.test.mjs` | 网表解析 / 单脚 / 重复网络 / LED 无限流 / 干净网表 / 跳过 | 5 |`n| **Case 14 · 预检** | `test/case-14-preflight.test.mjs` | 健康 / 无文档 / 未知类型 / 能力缺失 / importChanges 警告 / 无 PCB / 调用失败 / 不可枚举方法 / demo | 9 |`n| **Case 15 · 网表↔PCB** | `test/case-15-net-pcb.test.mjs` | 子集通过 / 缺失 fail / 大小写归一 / 无 PCB 网络 / 无 .net / 离线跳过 | 6 |`n| **Case 16 · 会话/降级** | `test/case-16-session.test.mjs` | recoverable 判定 / 自动开会话 / 预检超时降级 / 探测形状 / Source API 探测 / 超时保护 / 连接性错误识别 | 8 |`n| **Case 17 · xlsx** | `test/case-17-xlsx.test.mjs` | 列换算 / 共享字符串 / sheet 解析 / 非 ZIP 报错 / CSV 转义 / 真实 xlsx / 统一表格 / ZIP entry | 8 |`n| **Case 18 · JLCEDA 网表** | `test/case-18-jlceda-net.test.mjs` | pinInfoMap 重建网络 / 空网络引脚 / 组件属性 / 线宽规则 / 格式自动识别 / ERC / design-rule / 低于工艺 / Protel2 skip | 9 |`n| **Case 19 · BOM 列名** | `test/case-19-bom-columns.test.mjs` | 官方/采购版/极简表头 / 厂商料号不误认 / 组合编号解析 / 有效性 / 合计行跳过 | 7 |`n| **Case 20 · 过孔/版本** | `test/case-20-via-version.test.mjs` | 过孔合格 / 孔太小 / 环宽太小 / 安装孔 / 无文件 / 版本冲突 / 单文件 / 空目录 | 8 |`n| **Case 21 · 元件重叠** | `test/case-21-courtyard.test.mjs` | 相距很远 / 重叠报面积 / 不同层 / 焊盘包围盒退化 / 无文件 / 旋转 / 底层镜像 / overlapOf / 解析链路 | 9 |`n| **Case 22 · 物理连通** | `test/case-22-connectivity.test.mjs` | 走线连通 / 缺失 fail / 铺铜连通 / 空网络焊盘 / ATTR 位号 / padNet 字段 / 点在多边形 / 嵌套 path / 无文件 / 分组数 | 10 |`n| **Case 23 · 自动修复** | `test/case-23-fix.test.mjs` | 合并去重 / dry-run / 无重复不动 / 渲染可读回 / PnP 改写 / 修好能过检（闭环）/ 一致不动 / 版本归档 / only 过滤 / ADVISORY | 10 |`n| **Case 24 · 流水线** | `test/case-24-pipeline.test.mjs` | 修复→复检→可提交 / 干净工程 / 离线 skip / 跳阶段 / cart / 报告 / 阶段定义 | 7 |`n| **Case 25 · 电路生成** | `test/case-25-generate.test.mjs` | IR 归一 / 位号重复 / 缺库名 / 空电路 / 引脚校验 / flag 提示 / 单脚网络 / 布局不重叠 / 40 器件自适应 / 重叠检测 / 越界检测 / Source API / 旧 API 退回 / getGeometry / 单脚跳过 / 电源地标志 / 无 flag 跳过 / 完整方案 / 校验失败 / 确定性 | 20 |`n| **Case 26 · 交付对比** | `test/case-26-diff.test.mjs` | 文件差异 / 钻孔增删 / 板信息变化 / 网表新增 / 换料vs换编号 / 风险评估 / 相同无风险 / 文本渲染 / 优雅降级 | 9 |
| **Case 27 · 成本估算** | `test/case-27-cost.test.mjs` | 位号分类 / MPN 细化 / 区间收窄 / DNP 跳过 / 单价覆盖 / 面积层数 / 沉金 / 缺尺寸 / 焊点计费 / 扩展库 / 元件数估算 / 完整估算 / 无 BOM / 渲染 / 价格表 | 14 |
| **Case 28 · HTML 报告** | `test/case-28-html.test.mjs` | 转义 / 完整文档 / 单文件无外链 / 统计卡 / 结论着色 / findings 着色 / XSS 防护 / 截断 / 流水线 / 不可提交 | 10 |

运行：

```bash
node --test
# ℹ tests 219  ℹ pass 219  ℹ fail 0
```

---

## 7. CI 集成（GitHub Actions）

仓库自带 `.github/workflows/ci.yml`：每次 push / PR 跑 `check + test`。

在你的工程里用（可选）：

```yaml
name: PCB Check
on: [push, pull_request]
jobs:
  pcb:
    runs-on: windows-latest   # 需要桌面客户端时用 windows
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 22 }
      - run: node src/cli.js check --dir ./board --junit pcb-report.xml
      - if: always()
        uses: actions/upload-artifact@v4
        with: { name: pcb-report, path: pcb-report.xml }
```

`action/action.yml` 也提供了 composite action 封装。

---

## 8. 架构

```
src/
├── connector/          统一连接层（mcp / cli / bridge + 失败转移）
├── checks/             四项校验（每项可单独跑、可单独测）
├── format/epcb2.js     .epcb2 静态解析（LAYER / POLY / 记录格式）
├── export/             Gerber / BOM / 坐标 / 信息 → 本地交付包
├── report/             text / markdown / json / junit
├── demo.js             内置演示连接器（无 EDA 也能跑通全流程）
└── cli.js              命令行入口（退出码：0/1/2）
```

设计原则：
- **零运行时依赖**（只用 Node 内置模块，含自研 xlsx 读取与 ZIP 展开）`n- **Gerber ZIP 自动展开**：真实交付包的 Gerber 通常是压缩包，工具会自动展开到临时目录后检查→ CI 快、离线可用、无供应链风险；
- **每个校验是纯函数式模块** → 可单测、可组合；
- **连接层与校验层解耦** → 换后端不影响规则。

---

## 9. 已知限制（不虚构能力）`n`n> 完整版（含「不可能清单」与返回值骗人清单）：[docs/KNOWN-LIMITS.md](docs/KNOWN-LIMITS.md)`n> 演示视频脚本：[docs/VIDEO-SCRIPT.md](docs/VIDEO-SCRIPT.md) · 多模型兼容记录：[docs/COMPATIBILITY.md](docs/COMPATIBILITY.md)`n> 官方 Wiki 知识索引（可持续收集）：[docs/WIKI-INDEX.md](docs/WIKI-INDEX.md)`n> **真实项目验证报告**（3 个真实样本，命中 110 处重复钻孔 + 2.55mm 尺寸差 + L1/R1/R3 器件名错误）：[docs/VALIDATION.md](docs/VALIDATION.md)

1. **不支持 SPICE 仿真**：官方 `lceda-pro` CLI 没有仿真命令，仿真需在编辑器内手动做或外部工具。
2. **不支持 3D 光追输出**：需要手动在客户端打开。
3. **`stackup` 只做静态几何**：读 `.epcb2` 的 LAYER/POLY，不做阻抗计算（后续路线）。
4. **`netlist` 依赖网表格式**：当前支持 JLCEDA / Protel2 风格；其他格式需扩展解析器。
5. **需要 Node ≥ 20.11**。

---

## 10. 路线图

- [x] M1 连接层（三档 + 失败转移）
- [x] M2 二十项校验（preflight / drc / netlist / net-pcb / bom / bom-file / stackup / drill-dedup / drill-count / deliverable / version / gerber-geom / dfm / format / bom-pnp / erc / design-rule / via-dfm / courtyard / connectivity）
- [x] M3 制造交付导出
- [x] M4 报告（text/md/json/junit）
- [x] M5 CLI + 219 个测试断言
- [ ] M6 GitHub Action 上架 + 真实工程端到端录像
- [ ] M7 DFM 规则集（线宽/间距/孔径/环宽）
- [ ] M8 阻抗/叠层规划器
- [ ] M9 与 DSH / Claude Code / Codex 的多模型兼容性矩阵

---

## 11. 相关

- 嘉立创 EDA CLI 文档：<https://prodocs.easyeda.com/cn/api/guide/cli.html>
- For AI 指南：<https://prodocs.lceda.cn/public/storage/texts/api/guide/cli-for-ai.html>
- 官方 CLI 仓库：<https://github.com/easyeda/easyeda-client-cli>

## 12. 许可

Apache-2.0
