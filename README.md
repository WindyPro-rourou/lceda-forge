# lceda-forge · 嘉立创 EDA 工程锻造厂

> 面向硬件工程师与 AI Agent 的**全流程**嘉立创 EDA（EasyEDA Pro）工具链：
> **检查 → 修复 → 生成 → 导出 → 成本 → 下单** 一条龙，纯 Node.js、零运行时依赖。
>
> 只用官方能力：官方客户端 CLI / MCP / 官方扩展 Run API Gateway + 官方 `eda.*` API。

[![CI](https://github.com/WindyPro-rourou/lceda-forge/actions/workflows/ci.yml/badge.svg)](https://github.com/WindyPro-rourou/lceda-forge/actions/workflows/ci.yml)
![Node](https://img.shields.io/badge/node-%E2%89%A520-informational)
![License](https://img.shields.io/badge/license-MIT-green)
![Tests](https://img.shields.io/badge/tests-547%20assertions-brightgreen)

`#嘉立创EDA AI生态热身赛（活动页正文） / #嘉立创EDA CLI API AI硬件开发工具生态热身赛（灵感库参赛速查）`

> 📄 **赛事提交报告**：[docs/SUBMISSION.md](docs/SUBMISSION.md) —— 全部数字由脚本真实运行采集，原始数据见 `docs/evidence/submit-evidence.json`

---

## 1. 它解决什么问题

真实项目里反复出现的返工原因（除最后一行外，均在本次三套真实交付包上验证过）：

| 痛点 | 本工具 |
|---|---|
| Gerber 里两个钻孔文件有 **111 个相同坐标** → 板厂重复钻孔 | `check --only drill-dedup` 精确报出坐标；`fix` 合并去重 |
| PnP 的 Device 与 BOM 的 MPN 不一致 → SMT 厂拒收/贴错 | `check --only bom-pnp`；`fix` 以 BOM 为准改写 |
| 板框 GKO 实测 59.995mm，PCBInfo 写 57.44mm | `check --only gerber-geom` |
| 交付目录里两个 `.epcb2` **同大小不同 SHA256** → 不知道哪个是最终版 | `check --only version` |
| **DRC 全零但有悬空焊盘**（DRC 不查焊盘是否真连上铜；本次样本 A 实测 12 个空网络焊盘） | `check --only connectivity`（并查集 + 铺铜建模） |
| AI 画板时元件**超级重合**（用户投诉 3 次） | `generate` 的布局器带碰撞检测 + 自动缩放 |
| 原理图导线「创建成功但不落盘」 | `generate` 强制用 **Source API** |
| 改板后不知道这次改了什么 | `diff` 五层对比 + 风险分级 |
| 下单前不知道要花多少钱 | `cost` 物料 + 板费 + 贴片费区间 |

---

## 2. 快速开始

```bash
# 本项目未发布到 npm，直接 clone 运行：
git clone https://github.com/WindyPro-rourou/lceda-forge.git        # 或直接 node src/cli.js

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
| `mcp` | 桌面客户端 v4.1.70+ 内置 MCP HTTP 常驻服务 | **55–92ms**（单机单次观测，2026-12-04，未做统计） |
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

> 实测：未加入 PATH 时也能自动找到 `F:\lceda-pro\lceda-pro.exe` 并连上 MCP
> （端口是**动态分配**的，`doctor` 会返回实际端口，如 `:49630` / `:49631`）。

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
lceda-forge check --offline --dir ./delivery   # ✘ 111 个相同坐标 + 3 个器件名不一致 + 1 个网络物理未连通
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
  ✘ 设计校验           通过 17 · 失败 3 · 跳过 5 · 错误 0
  ✔ 自动修复           修复 2 项：重复钻孔合并去重、器件名不一致修复
  ✘ 修复后复检          复检 8 项：通过 7 · 失败 1（version 需人工确认保留哪份）
  – 导出制造交付包        离线/无连接，跳过
  ✔ 生成购物车 CSV      45 个料号 · 合计 505 pcs · 跳过 1 行
  – 生成下单链接         离线/无连接，跳过
  ────────────────────────────────────────────────────────
  结论：暂不可提交 ✘
  原因：还有 1 个阻断项未清零：connectivity
```

> 上面是**真实交付包**（`F:\GPT-goal\WORDO_4L_LOWCOST_FINAL_20261122`）的实测输出 ——
> 样本 A 有真实 GND 断网（9 个焊盘不在任何实际铜皮内），`connectivity` 是阻断项，
> 所以 pipeline 判「暂不可提交」。**工具不会对有断网的板子放行。**

可提交性以**复检 + 初次检查的并集**为准：复检跑 8 项可离线跑的阻断项，
api 类（drc / netlist / net-pcb）由 `finish()` 从初次检查并入 ——
避免在线模式下 DRC 失败被静默丢弃。
`version` 等需人工判断的项**同时也是阻断项**（两份内容不同的源工程是真实事故）。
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
| A13 | 547 个测试断言（47 个测试案例），本地三条发布命令全绿 | ✅ |
| A14 | 真实交付包验证（3 个样本，命中 7 类真实缺陷） | ✅ |
| A15 | **官方 `eda.*` API 契约测试**（case-46，锁定 5 个 api 类检查器确实调官方 API） | ✅ |
| A16 | **多模型兼容性实测**（DeepSeek + MiniMax，T1–T5 全通过） | ✅ |
| A17 | **演示视频**（`docs/demo.mp4`，6 镜头真实命令输出 + 字幕） | ✅ |

### 4.1 赛事规则核对（2026-12-05）

> 规则：[活动页](https://oshwhub.com/activities/ai-hardware-tool-ecosystem) /
> [灵感库](https://oshwhub.com/article/article_lmecuseu) · 赛道：**工具生态赛道**
> 详细逐条核对见 [docs/SUBMISSION.md §0](docs/SUBMISSION.md)

| 规则要求 | 本项目 |
|---|---|
| GitHub 公开仓库 + 中文 README + 目标验收表 | ✅ 本文件 §4 |
| ≥3 个可运行测试案例 + 预期结果 | ✅ **47 个案例 / 533 断言**（远超）；3 个案例的完整预期见 §5.1 |
| 真实连续 Commit 记录 | ✅ 单日 14 轮交叉评审，几十个连续 commit |
| 实际功能 + 可验证价值 | ✅ 3 套真实交付包命中 7 类真实缺陷 |
| 统一参赛话题 | ✅ `#嘉立创EDA CLI API AI硬件开发工具生态热身赛` |
| 项目演示视频 | ✅ [docs/demo.mp4](docs/demo.mp4)（1920×1080 / 67.9s，脚本离屏渲染，输出为实跑结果） |
| 模型兼容性实测 | ✅ 2 家（见 [docs/COMPATIBILITY.md](docs/COMPATIBILITY.md)），持续补测中 |
| 实质接入嘉立创 EDA | ✅ `.epcb2` 解析 20 项 + 官方连接器 5 项（case-46 契约测试锁定） |

---

## 5. 测试

```bash
node --test        # 547 个断言，47 个测试案例
npm run check      # 语法 + 链接检查
npm run demo       # 演示模式（不需要装 EDA）
```

### 5.1 三个可运行案例的预期结果（规则要求）

> 规则：「仓库须包含至少 3 个可运行的测试案例。README 中写明安装步骤、运行命令和各案例的预期结果。」
> 下面 3 个案例**不依赖 EDA 环境**，`git clone` 后直接可跑。

#### 案例 1 · 全绿判定（`check --demo`）

```bash
node src/cli.js check --demo
```

**预期结果**（exit code 0）：

```
  合计 25 项：通过 15 · 失败 0 · 跳过 10 · 错误 0
  结论：通过 ✔
```

- 通过 15 项（纯文件检查 + 内置夹具）
- 跳过 10 项（需要连接编辑器或真实 Gerber/DRL/epcb2 —— 演示目录没有）
- **退出码 0**（全部通过或跳过 = 成功）

#### 案例 2 · 失败定位（`check --demo --scenario fail`）

```bash
node src/cli.js check --demo --scenario fail
```

**预期结果**（exit code 1）：

```
  ✘ DRC 0 违规                 PCB DRC 有 2 条违规
      × Clearance：铜皮间距 3.2mil < 6mil  [L10, L11]
      × BoardOutline：板框未闭合  [POLY1]
  ✘ 网表一致性（原理图 ↔ PCB）         网表不一致：缺 1 个 / 多 1 个
      × 原理图有、PCB 没有：MID
  ✘ BOM 可采购性（立创编号）           BOM 有 1 处问题（共 2 行）
  合计 25 项：通过 12 · 失败 3 · 跳过 10 · 错误 0
  结论：不通过 ✘
```

- 3 项失败，每条都能定位到**具体图元 / 网络名 / 位号**
- **退出码 1**（有业务失败 = 不可提交）

#### 案例 3 · 真实制造事故复现（重复钻孔）

```bash
node src/cli.js check --offline --only drill-dedup --dir test-fixtures/drill-duplicate
```

**预期结果**（exit code 1）：

```
  ✘ 钻孔文件去重（防重复钻孔）            1 处钻孔坐标重复
      × Drill_PTH_Through.DRL 与 Drill_PTH_Through_Via.DRL 有 2 个相同坐标（会重复钻孔）  [0.1,0.2 0.3,0.4]
  合计 1 项：通过 0 · 失败 1 · 跳过 0 · 错误 0
  结论：不通过 ✘
```

**为什么这是制造风险**：同一物理位置在两个钻孔文件里各出现一次，板厂按各文件分别下钻 →
同一孔被钻两次 → 孔径扩大/偏心、破坏焊盘环宽与孔壁镀铜，重则钻穿断裂、焊盘剥离（批量报废级）。

**配套的自动修复**（`--dry-run` 不落盘）：

```bash
node src/cli.js fix --dry-run --dir test-fixtures/drill-duplicate --out ./out
```

预期：`修复 3 项 · 生效 1 项` —— 合并两个 DRL 为 `Drill_PTH_Through_MERGED.DRL` 并跨文件去重
（去掉重复 2 个 → 合并后 3 孔唯一坐标），另 2 项因前置条件不满足跳过（器件名修复需 BOM+PnP、版本归档需多份源工程）。

#### 退出码契约

| 退出码 | 含义 | 场景 |
|---|---|---|
| `0` | 成功 / 全部通过或跳过 | `check --demo` 全绿 |
| `1` | 业务失败（有检查项 fail） | `--scenario fail`、真实缺陷 |
| `2` | 环境或用法错误 | 目录不存在、未知选项、`--offline --only drc`（需连接） |

---

### 5.2 全部测试案例

| 案例 | 文件 | 覆盖 | 测试数 |
|---|---|---|---|
| **Case 01 · DRC 0 门禁** | `test/case-01-drc.test.mjs` | DRC 0 违规 → pass / DRC 有违规 → fail 并给出明细 / DRC 调用失败 → error | 3 |
| **Case 02 · 原理图 ↔ PCB 网表一致性** | `test/case-02-netlist.test.mjs` | 解析 JLCEDA 网表 → 网络名集合 / 两边一致 → pass / 原理图有、PCB 没有 → fail 并点名缺失网络 / PCB 多出网络 → fail / 没有 PCB → skip | 5 |
| **Case 03 · BOM 可采购性（立创编号）** | `test/case-03-bom.test.mjs` | 全部有立创编号 → pass / 某行缺立创编号 → fail 并点名位号 / 立创编号格式不对 → fail / 缺「立创编号」列 → fail 且提示表头 / 数量为 0 / 空 → fail / 逗号分隔也能解析 | 9 |
| **Case 04 · 叠层与板框尺寸（纯文件解析，不需要打开 EDA）** | `test/case-04-stackup.test.mjs` | 解析 .epcb2 → 层数/板框尺寸正确 / 期望尺寸 96.5×49.5mm / 期望尺寸不符 → fail / 没有 pcb/ 目录 → skip / 缺板框 → fail 并明确说「没有 layerId=11 的 POLY」 | 5 |
| **Case 05 · CLI 端到端（真实子进程，验证退出码 / 报告产物）** | `test/case-05-cli-e2e.test.mjs` | check --demo → 退出码 0，输出全绿 / check --demo --scenario fail → 退出码 1 / --junit 与 --md 会真实落盘且内容可解析 / --json 输出可被机器解析 / doctor --demo → 0；list → 列出**全部**检查项 / 未知命令 → 退出码 2 | 6 |
| **Case 06 · 制造交付检查（钻孔去重 + 交付包完整性）** | `test/case-06-delivery.test.mjs` | 解析 Excellon → 坐标与单位正确 / PTH 与 Via 坐标重叠 → fail 并给出重复数 / 文件内重复坐标 → fail / 两个钻孔文件互不重叠 → pass / 交付包四类齐全 → pass / 交付包缺 BOM/PnP/信息 → fail 且逐类点名 / 源工程目录 / coordSet/intersect 工具函数 | 8 |
| **Case 07 · Gerber 板框尺寸 vs PCBInfo** | `test/case-07-gerber.test.mjs` | 解析 Gerber / 解析 PCBInfo Size / PCBInfo 用 mm 也能解析 / 板框与 PCBInfo 不一致 → fail / 一致 → pass / 没有 GKO → skip / 期望尺寸配置不符 → fail | 7 |
| **Case 08 · DFM 可制造性（线宽 / 钻孔）** | `test/case-08-dfm.test.mjs` | 解析 Gerber 光圈 / 线宽 0.08mm + 钻孔 0.15mm → 双项 fail / 线宽 0.25mm + 钻孔 0.3mm → pass / 阈值可通过配置放宽/收紧 / 源工程目录 | 5 |
| **Case 09 · 工程文件格式合法性** | `test/case-09-format.test.mjs` | 合法记录文件 → ok / 缺 DOCHEAD → 不合法并点名 / 行尾缺 \| → 报行号 / 末行缺 `|` → 合法 / UTF-8 BOM → 报错 / 载荷不是 JSON → 报错 / 目录级检查 —— 好工程 pass / 坏工程 fail / 非文件夹工程 → skip | 8 |
| **Case 10 · BOM → 立创购物车导入 CSV** | `test/case-10-cart.test.mjs` | 同 C 号合并 + ×套数 + DNP 跳过 / 生成的 CSV 只有两列且表头固定 / 缺立创编号列 → 明确报错 / 套数非法时回落为 1 / 文件级 cartFromBom 真实落盘 / 支持 xlsx 输入 | 6 |
| **Case 11 · PCBInfo 解析 + 钻孔数量对账** | `test/case-11-pcbinfo.test.mjs` | 解析真实中文 PCBInfo / 兼容英文旧格式 Space : 3937 x 3937 mil / 孔数一致 → pass / 孔数不一致 → fail 并给出期望值 / 没有 PCBInfo → skip / 没有 DRL → skip | 6 |
| **Case 12 · BOM ↔ PnP 器件名对账** | `test/case-12-bom-pnp.test.mjs` | 一致 → pass / 器件名不一致 → fail 并点名位号 / _C12345 后缀归一化 / 解析 PnP CSV 表头 / 缺 PnP → skip | 5 |
| **Case 13 · ERC 电气规则（网表级）** | `test/case-13-erc.test.mjs` | 解析 Protel2 网表 / 单脚网络 / 重复网络 / LED 无限流 → 报出 / 干净网表 → pass / LED 与电阻串联 → 不产生「缺限流」提示 / 没有 .net → skip | 5 |
| **Case 14 · 预检（连接/文档/能力）** | `test/case-14-preflight.test.mjs` | 健康上下文 → pass / 没有打开文档 → fail / 未知文档类型 → fail 并给出期望值 / 铺铜重建不可用 → info 提示 / importChanges 可用 → 给出快照警告 / 没有 PCB → warn / 调用失败 → error / listCallable 能找到不可枚举的原型方法 / demo 连接器支持预检 | 9 |
| **Case 15 · 网表文件 ↔ PCB 网络一致性** | `test/case-15-net-pcb.test.mjs` | 网表 ⊆ PCB → pass / 网表有、PCB 没有 → fail / 大小写差异不算问题 / 没有 PCB 网络可读 → skip / 没有 .net 文件 → skip / 没有连接器 | 6 |
| **Case 16 · 自动开会话 + 预检降级 + 能力探测形状** | `test/case-16-session.test.mjs` | 客户端在跑但没窗口 → doctor 标 recoverable / 客户端根本没运行 → recoverable=false / openSession 成功后 doctor 变 ok / 预检子查询超时 → 降级为 warn 而不是 FAIL / 预检探测形状 —— 生成的代码必须用 eda.<ns>.<method> / 预检包含 Source … | 8 |
| **Case 17 · 零依赖 xlsx 读取** | `test/case-17-xlsx.test.mjs` | colToIndex 列字母换算 / parseSharedStrings 取 <si><t> 文本 / parseSheet 处理共享字符串 / 内联 / 数值 / 空格补齐 / 非 ZIP 输入 → 明确报错 / rowsToCsv 转义逗号与引号 / 读取真实形态 xlsx / readTable 统一 CSV 与 xlsx 输出形状 / ZIP… | 8 |
| **Case 18 · JLCEDA JSON 网表 + 设计规则** | `test/case-18-jlceda-net.test.mjs` | parseJlcedaJson 从 pinInfoMap 重建网络 / 空网络引脚被收集 / 组件属性含立创编号与 JLCPCB Part Class / trackRuleOf 取 isDefault 的那组 / parseNetlistAuto 自动识别两种格式 / ERC 报告空网络引脚与单脚网络 / design-rule 读出声明规则 / 声… | 9 |
| **Case 19 · 采购版 BOM 的列名兼容 + 组合立创编号 + 合计行** | `test/case-19-bom-columns.test.mjs` | 官方导出的 10 列表头 / 采购版表头 / 极简两列表头 / 厂商料号不会被误认成立创编号 / 组合立创编号解析 / isValidLcsc 接受单个与组合 / 合计行被跳过 | 7 |
| **Case 20 · 过孔 DFM + 交付版本唯一性** | `test/case-20-via-version.test.mjs` | 12/24mil 过孔 → pass / 孔太小 / 环宽太小 / 非金属化安装孔 → info 提示核对间距 / 没有 .epcb2 → skip / 两个 .epcb2 同大小不同内容 → fail / 单个源文件 → pass / 空目录 → skip | 10 |
| **Case 21 · 元件本体重叠（courtyard）** | `test/case-21-courtyard.test.mjs` | 两个元件相距很远 → pass / 两个元件本体重叠 → fail 并给出面积 / 不同层不算重叠 / 没有本体轮廓时退化为焊盘包围盒 → warn 不 fail / 没有 .epcb2 → skip / toBoard 旋转 90° / 底层先 y=-y 再旋转 / overlapOf 只在真正相交时返回重叠量 / footprintBodies /… | 9 |
| **Case 22 · 物理连通性（焊盘级并查集）** | `test/case-22-connectivity.test.mjs` | 走线把两个焊盘连起来 → pass / 走线缺失 → 同一网络两个焊盘不连通 → fail / 铺铜把焊盘连起来 → pass / 空网络焊盘 → warn / 位号从 ATTR 记录解析 / 网络名取自 body.padNet / pointInPolygon 射线法 / polygonOf 处理 POUR 的嵌套 path / 没有 .epcb2 … | 11 |
| **Case 23 · 自动修复（fix）** | `test/case-23-fix.test.mjs` | 跨文件 + 文件内重复 → 合并后零重复 / dry-run 不落盘 / 无重复时不动手 / renderExcellon 产出的文件能被自己的解析器读回 / PnP Device 与 BOM 不一致 → 以 BOM 为准改写 / 修好的 PnP 能过检查 / 一致时不动手 / 同大小源文件 → 归档重复的那份 / runFixes 汇总 + only… | 10 |
| **Case 24 · 流水线编排（check → fix → recheck → cart）** | `test/case-24-pipeline.test.mjs` | 有问题 → 修复 → 复检通过 → 判定可提交 / 干净工程 → 无需修复、判定可提交 / 离线时 api 类检查自动 skip / skip 跳过阶段 / cart 阶段生成购物车 CSV / 报告 Markdown 含结论与阶段表 / STAGES / BLOCKING / MANUAL_REVIEW 定义完整 | 9 |
| **Case 25 · 电路生成（IR → 布局 → 官方 API 代码）** | `test/case-25-generate.test.mjs` | normalizeCircuit 由 pins 反推 nets / 位号重复 → 报错 / 缺库名 → 报错 / 空电路 → 报错 / validateCircuit 抓出引用不存在的引脚 / validateCircuit 提示电源/地未标 flag / validateCircuit 提示单引脚网络 / placeCircuit 不重叠且在图框内 … | 20 |
| **Case 26 · 交付包对比（diff）** | `test/case-26-diff.test.mjs` | diffFiles 分出相同/变化/独有 / diffDrill 报出新增孔 / diffPcbInfo 报出尺寸与层数变化 / diffNetlist 报出新增网络 / diffBom 区分「换料」与「仅换立创编号」 / diffPackages 给出风险评估 / 完全相同的两个目录 → 无风险 / renderDiffText 输出可读 / 缺 P… | 9 |
| **Case 27 · 成本估算** | `test/case-27-cost.test.mjs` | categoryOf 按位号分类 / refineByMpn 识别 MCU / 电源 IC / Type-C / MPN 细化后区间比类别粗估更准 / estimateBom 跳过 DNP 并按套数放大 / priceOverrides 覆盖单价 / estimateBoard 按面积与层数 / estimateBoard 沉金更贵 / estimat… | 14 |
| **Case 28 · HTML 可视化报告** | `test/case-28-html.test.mjs` | escapeHtml 转义五个危险字符 / 报告是完整 HTML 文档 / 单文件 —— 无外链、无 script / 统计卡与进度条数值正确 / 结论在有失败时为红 / findings 渲染并按级别着色 / XSS 防护 —— 恶意内容被转义 / findings 超过 12 条时截断并提示总数 / 流水线报告含阶段与可提交性判定 / 流水线不可提… | 10 |
| **Case 29 · 安全间距（clearance）** | `test/case-29-clearance.test.mjs` | 官方 wiki 阈值表完整 / 线宽低于 4mil 极限 → fail / 线宽在 4~6mil 极限区 → warn 不阻断 / 线宽 ≥6mil → pass 无提示 / 过孔孔径低于免费打样下限 11.8mil → fail / 标准 12/24mil 过孔 → pass / 非标钻头尺寸 → warn / 达标但非标的孔径 / 铺铜贴板框 / … | 15 |
| **Case 30 · 丝印可读性（silkscreen）** | `test/case-30-silkscreen.test.mjs` | 层 ID 常量与实测一致 / textBox 按 origin + fontSize 估算包围盒 / textBox 处理旋转 180° / textBox 处理多行文本 / 位号齐全、字号正常 → pass / 位号缺失 → fail / 字号过小 → warn；极小 → fail / 位号层与元件层不匹配 → fail / 底层元件 + 底层丝印 … | 15 |
| **Case 31 · 孤铜检测（铺铜连通分量）** | `test/case-31-island.test.mjs` | 阈值与常量 / parsePourFills 单位转 mil / parseRing 去重首尾重复点 / parseRing 正确处理 ARC / parseRing 正确处理多 ring / 细长碎片边界判为退化 / copperComponents 按共享顶点合并 / 不共享顶点的三角形是独立分量 / 大铜皮 → pass / 极小孤铜 → war… | 20 |
| **Case 32 · 3W 规则（高速信号串扰）** | `test/case-32-three-w.test.mjs` | 阈值与官方一致 / isHighSpeed 识别官方列举的高速信号 / isHighSpeed 排除电源与普通信号 / isDifferentialPair 识别差分对 / isDifferentialPair 排除非差分对 / 中心距 ≥3W → pass / 中心距 <3W → warn / 官方示例验证 —— 5mil 线宽对应 15mil 中心… | 21 |
| **Case 33 · 叠层质量（参考平面 / 信号层相邻）** | `test/case-33-stackup-quality.test.mjs` | 官方方案表完整 / classifyLayer 识别纯信号层 / classifyLayer 识别带参考铺铜的信号层 / classifyLayer 识别纯地平面 / classifyLayer 识别纯电源平面 / classifyLayer 识别空层 / matchPlan 匹配官方方案 / matchPlan 部分匹配给相似度 / matchPla… | 17 |
| **Case 34 · 鲁棒性（fuzz / 边界输入）** | `test/case-34-robustness.test.mjs` | 空目录不崩溃 / 空 .epcb2 文件不崩溃 / 只有空行 / 空白字符 / 截断的 JSON 行 / 非法 JSON body / 缺少分隔符 / 坐标为 NaN / Infinity / 坐标为 null / undefined / 数组为空 / 类型错误 / 负数 / 零 / 超大坐标 / 畸形 Gerber / Excellon / PCBInfo | 26 |
| **Case 35 · bom-file 全分支覆盖** | `test/case-35-bom-file.test.mjs` | 完整官方 BOM → pass / 缺立创编号列 → fail / 空表 / 有立创编号但缺位号 → fail / 坏 C 号格式 → fail / 多个问题同时报 / 没有 BOM 文件 → skip / 损坏的 xlsx → 不崩溃 / 采购版表头 / 组合 C 号 C17414 / 合计行被跳过 / DNP 行 | 14 |
| **Case 36 · 真实交付包回归** | `test/case-36-real-boards.test.mjs` | 真实板回归基线说明 | 4 |
| **Case 37 · 修复闭环与 supersededMap** | `test/case-37-fix-closedloop.test.mjs` | supersededMap 识别 drill-dedup 合并产物 / supersededNames 剥离 _MERGED / _FIXED 后缀并展开扩展名变体 / supersededNames 处理 drill-dedup 的 supersededAll / supersededNames 对空 fixes 返回空 Set / supersed… | 19 |
| **Case 38 · CLI 选项白名单自校验** | `test/case-38-cli-flags.test.mjs` | 白名单覆盖所有命令 / 白名单包含所有实际读取的 flag / 白名单不含未使用的 flag / 允许的 flag 都在白名单里 / 未知选项 → 退出码 2 / 未知命令 → 退出码 2 / 位置参数被拒绝 / --only 未知检查器 → 退出码 2 / 目录不存在 → 退出码 2 / order --kind 非法值 → 退出码 2 / cost… | 14 |
| **Case 39 · runChecks 编排层与 export/order/apply/verify 的 CLI 覆盖** | `test/case-39-orchestration.test.mjs` | listChecks 返回全部检查器且字段规范 / listChecks 的 id 唯一 / listChecks 至少 25 项 / only 只跑指定检查器 / only 单个检查器 / only 为空数组 → 跑全部 / only 含未知 id → 该项被忽略 / only 全是未知 id → 空结果 / 检查器抛异常 → status:erro… | 28 |
| **Case 40 · 评审驱动的高危修复回归** | `test/case-40-review-high.test.mjs` | 大数组不爆栈 / NaN 光圈过滤 / trackRuleOf null 契约 / 三线宽 null 拒绝 / 铜层正则一致 / GND 正则无 \b / 高速后缀 / isTestNet / 电阻正则 | 18 |
| **Case 41 · xlsx 解析健壮性 + CRLF + 假 PASS** | `test/case-41-xlsx-format.test.mjs` | 自闭合 <c/> 不吞后格 / 立创编号不丢列 / colToIndex 上限 / 超限列不耗内存 / CRLF 检出 / LF 不误报 / BOM 缺 MPN 列 skip | 14 |
| **Case 42 · 网表格式双支持** | `test/case-42-netlist-formats.test.mjs` | parseNetlistAuto 识别 JSON 与 Protel2 / 垃圾输入 unknown / 两种格式网络名一致 / JSON 网表能对账 / 0 网络 → skip 不假 PASS / 空引脚记录 | 12 |
| **Case 43 · epcb2 分隔符 + 矩形铺铜** | `test/case-43-epcb2-separator.test.mjs` | id 含 }&#124;&#124; 不丢记录 / body 含 }&#124;&#124; / 转义引号 / findSeparator 跳字符串内 / R 矩形语义（y 是底边）/ C 圆离散 / L 不回归 | 16 |
| **Case 44 · 第 5 轮评审的 CRITICAL 回归** | `test/case-44-review-round5.test.mjs` | 大焊盘 ≥164mil 不漏判 / POUR 设计区域不参与 union / T 型连接 / 顺序无关 / 长斜线压焊盘 / island quant / version 恢复 error / fixVersion 精确字节 / bom-pnp 全空 skip | 16 |
| **Case 45 · 第 6 轮评审的 5 项必修** | `test/case-45-review-round6.test.mjs` | C6 bom 规则 12 用例 api/file 一致 / judgeBomRow 共享 / polyBBox R-aware / R 语义（y 底边）/ C 圆 / normalizeSheetPath 三种 Target / unescapeXml | 20 |

> **真实项目验证报告**（3 个真实样本，命中 7 类真实缺陷）：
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
├── action/                GitHub Action（CI 里跑 lceda-forge）
├── src/
│   ├── cli.js              CLI 入口（14 个命令）
│   ├── connector/          三档官方连接（mcp / cli / bridge + 失败转移）
│   ├── checks/             25 个检查器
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
├── scratch/               一次性脚本（证据采集 / 文档生成 / 历史修复脚本）
├── test/                   47 个测试案例（533 断言）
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
| DeepSeek / Claude / GPT | ✅ 纯 CLI，已实测 DeepSeek + MiniMax（见 docs/COMPATIBILITY.md） |

详见 [docs/COMPATIBILITY.md](docs/COMPATIBILITY.md)。

---

## 10. 许可

MIT · 作者 [WindyPro-rourou](https://github.com/WindyPro-rourou)
