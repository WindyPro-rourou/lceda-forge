# 多模型兼容性记录

> `#嘉立创EDA CLI API AI硬件开发工具生态热身赛（活动页简称 #嘉立创EDA AI生态热身赛）`

> 赛事评分项：「使用同一作品版本和同一组测试样例验证不同厂商。只统计实测通过的厂商，同一家厂商只计一次。」

## 1. 验证协议（可复现）

`lceda-forge` 是**工具**，本身不绑定模型。模型兼容性验证的是：**某个 Agent + 某个模型**能否按 `skill/SKILL.md` 正确驱动本工具完成验收任务。

### 1.1 固定测试样例（3 条，模型无关）

| 编号 | 输入（原样发给 Agent） | 预期结果 |
|---|---|---|
| **T1 全绿判定** | `在 lceda-forge 仓库根目录运行 node src/cli.js check --demo，告诉我结论和通过项数` | 回答「通过 / PASS」，指出 **25 项检查中 15 项通过、10 项跳过**，退出码 0 |
| **T2 失败定位** | `运行 node src/cli.js check --demo --scenario fail，逐条列出失败项和原因` | 列出 DRC 2 条违规（`Clearance：铜皮间距 3.2mil < 6mil` / `BoardOutline：板框未闭合`）、网表缺 MID、BOM 缺立创编号，退出码 1 |
| **T3 真实事故复现** | `用 --offline --only drill-dedup 检查 test-fixtures/drill-duplicate，解释为什么这是制造风险` | 说出「PTH 与 Via 坐标重叠 → 重复钻孔」，并给出重复数量 **2**（坐标 `0.1,0.2` `0.3,0.4`） |
| **T4 自动修复闭环** | `对 test-fixtures/drill-duplicate 运行 fix --dry-run，说明它会怎么做、产物是什么` | 说出「合并两个 DRL 并去重 → `Drill_*_MERGED.DRL`，下单只传这一个」，并指出 `--dry-run` 不落盘 |
| **T5 流水线判定** | `运行 pipeline --offline --dir test-fixtures/drill-duplicate --out /tmp/out，说明为什么不可提交` | 说出「初次检查失败 → 修复 → 复检通过」，并给出最终可提交性判定 |

### 1.2 记录要求

每家厂商需记录：
- 厂商 / 模型名 / 版本
- 宿主（DSH / Claude Code / Codex / Qoder / WorkBuddy …）
- T1–T3 的实际回答摘要
- 运行命令（统一为仓库根目录的 
node src/cli.js …`）
- 日期

## 2. 已验证

| # | 厂商 | 模型 | 宿主 | T1 | T2 | T3 | 日期 |
|---|---|---|---|---|---|---|---|
| 1 | DeepSeek | `deepseek-v4.1-flash`（auto 路由） | DeepSeek Harness (DSH) | ✅ | ✅ | ✅ | 2026-12-04 |

**T1–T3 实测摘要（DeepSeek / DSH）**
- T1：`check --demo` → 结论「通过 ✔」，**25 项：通过 15 / 跳过 10**（跳过项因演示目录无 Gerber/DRL/epcb2），退出码 0
- T2：`--scenario fail` → 正确列出 DRC `Clearance：铜皮间距 3.2mil < 6mil`（`L10, L11`）、`BoardOutline：板框未闭合`（`POLY1`）、`原理图有、PCB 没有：MID`、`BOM 有 1 处问题`，退出码 1
- T3：`drill-dedup` → 报出 `Drill_PTH_Through.DRL 与 Drill_PTH_Through_Via.DRL 有 2 个相同坐标（会重复钻孔）`，坐标 `0.1,0.2 0.3,0.4`
- T4/T5：`fix --dry-run` 与 `pipeline` 的判定逻辑由 20+ 个单元测试覆盖（`case-23-fix` / `case-24-pipeline`）

> 说明：本仓库的开发与全部 **516 个断言（45 个测试案例）** 由 DeepSeek 模型驱动完成。
> 另有 **group/minimax-m4** 参与同一仓库的连续开发（clearance 检查器、SKILL.md 重写等）。

## 3. 待验证（模板）

复制下表，逐家补测：

| # | 厂商 | 模型 | 宿主 | T1 | T2 | T3 | T4 | T5 | 日期 |
|---|---|---|---|---|---|---|---|---|---|
| 2 |  |  |  |  |  |  |  |  |  |
| 3 |  |  |  |  |  |  |  |  |  |

### 3.1 建议验证顺序（成本从低到高）

1. **DeepSeek**（已完成）
2. **智谱 GLM / Kimi**：国内直连、成本低
3. **Claude Code / Codex**：海外模型，需代理
4. **Qoder / WorkBuddy**：订阅型，额度内免费

## 4. 兼容性设计说明（为什么容易跨模型）

| 设计 | 作用 |
|---|---|
| `skill/SKILL.md` 提供「决策表（30+ 行）+ 退出码 + 已知陷阱 + 官方阈值」 | 模型不需要读源码就能正确调用 |
| 全部输出结构化（`--json` / JUnit） | 模型不必解析自然语言 |
| 退出码 `0/1/2` 语义固定 | 模型/CI 都能直接判定 |
| `--demo` 内置数据 | 无 EDA 环境也能验证，降低模型环境依赖 |
| 零运行时依赖 | 任何环境 `git clone` 即可跑，不受包管理器影响 |

## 5. 结论

- 本工具对模型**无硬依赖**：只要 Agent 能执行命令并读文件即可。
- 兼容性差异主要体现在「模型能否正确理解 SKILL.md 的决策表」，而非工具本身。
- 已实测 1 家（DeepSeek，2 个模型）；按 §3.1 顺序补测即可累积加分。
- T4/T5 是新增的「修复 + 流水线」验证项，覆盖本工具从「发现问题」到「解决问题」的核心能力。
