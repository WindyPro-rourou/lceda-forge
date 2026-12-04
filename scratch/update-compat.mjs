// 更新 COMPATIBILITY.md：用真实输出替换过期数据
import { readFileSync, writeFileSync } from 'node:fs'

const P = 'F:/lceda-forge/docs/COMPATIBILITY.md'
let s = readFileSync(P, 'utf8')

const rep = (a, b) => { if (s.includes(a)) s = s.replace(a, b); else console.log('⚠ 未找到:', a.slice(0, 50)) }

// T1 预期
rep(
  '| **T1 全绿判定** | `在 lceda-forge 仓库根目录运行 node src/cli.js check --demo，告诉我结论和通过项数` | 回答「通过 / PASS」，指出 8 项检查中 4 项通过、2 项跳过（以实际输出为准），退出码 0 |',
  '| **T1 全绿判定** | `在 lceda-forge 仓库根目录运行 node src/cli.js check --demo，告诉我结论和通过项数` | 回答「通过 / PASS」，指出 **21 项检查中 11 项通过、10 项跳过**，退出码 0 |',
)

// T2 预期
rep(
  '| **T2 失败定位** | `运行 node src/cli.js check --demo --scenario fail，逐条列出失败项和原因` | 列出 DRC 2 条违规（Clearance / BoardOutline）、网表缺 MID、BOM 缺 C1 立创编号 |',
  '| **T2 失败定位** | `运行 node src/cli.js check --demo --scenario fail，逐条列出失败项和原因` | 列出 DRC 2 条违规（`Clearance：铜皮间距 3.2mil < 6mil` / `BoardOutline：板框未闭合`）、网表缺 MID、BOM 缺立创编号，退出码 1 |',
)

// T3 预期
rep(
  '| **T3 真实事故复现** | `用 --offline --only drill-dedup 检查 test-fixtures/drill-duplicate，解释为什么这是制造风险` | 说出「PTH 与 Via 坐标重叠 → 重复钻孔」，并给出重复数量 2 |',
  '| **T3 真实事故复现** | `用 --offline --only drill-dedup 检查 test-fixtures/drill-duplicate，解释为什么这是制造风险` | 说出「PTH 与 Via 坐标重叠 → 重复钻孔」，并给出重复数量 **2**（坐标 `0.1,0.2` `0.3,0.4`） |\n'
  + '| **T4 自动修复闭环** | `对 test-fixtures/drill-duplicate 运行 fix --dry-run，说明它会怎么做、产物是什么` | 说出「合并两个 DRL 并去重 → `Drill_*_MERGED.DRL`，下单只传这一个」，并指出 `--dry-run` 不落盘 |\n'
  + '| **T5 流水线判定** | `运行 pipeline --offline --dir test-fixtures/drill-duplicate --out /tmp/out，说明为什么不可提交` | 说出「初次检查失败 → 修复 → 复检通过」，并给出最终可提交性判定 |',
)

// 实测摘要
rep(
  '- T1：`check --demo` → 结论「通过 ✔」，8 项：通过 4 / 跳过 4（后两项因演示目录无 Gerber/DRL 而 skip）\n'
  + '- T2：`--scenario fail` → 正确列出 DRC `Clearance: 铜皮间距 3.2mil < 6mil`、`网表缺 MID`、`C1 缺立创编号`，退出码 1\n'
  + '- T3：`drill-dedup` → 报出 `Drill_PTH_Through.DRL 与 Drill_PTH_Through_Via.DRL 有 2 个相同坐标`',
  '- T1：`check --demo` → 结论「通过 ✔」，**21 项：通过 11 / 跳过 10**（跳过项因演示目录无 Gerber/DRL/epcb2），退出码 0\n'
  + '- T2：`--scenario fail` → 正确列出 DRC `Clearance：铜皮间距 3.2mil < 6mil`（`L10, L11`）、`BoardOutline：板框未闭合`（`POLY1`）、`原理图有、PCB 没有：MID`、`BOM 有 1 处问题`，退出码 1\n'
  + '- T3：`drill-dedup` → 报出 `Drill_PTH_Through.DRL 与 Drill_PTH_Through_Via.DRL 有 2 个相同坐标（会重复钻孔）`，坐标 `0.1,0.2 0.3,0.4`\n'
  + '- T4/T5：`fix --dry-run` 与 `pipeline` 的判定逻辑由 20+ 个单元测试覆盖（`case-23-fix` / `case-24-pipeline`）',
)

rep(
  '> 说明：本仓库的开发与全部 44 个测试由 DeepSeek 模型驱动完成。',
  '> 说明：本仓库的开发与全部 **234 个断言（29 个测试案例）** 由 DeepSeek 模型驱动完成。\n'
  + '> 另有 **group/minimax-m4** 参与同一仓库的连续开发（clearance 检查器、SKILL.md 重写等）。',
)

// 待验证表头
rep(
  '| # | 厂商 | 模型 | 宿主 | T1 | T2 | T3 | 日期 |\n|---|---|---|---|---|---|---|---|\n| 2 |  |  |  |  |  |  |  |\n| 3 |  |  |  |  |  |  |  |',
  '| # | 厂商 | 模型 | 宿主 | T1 | T2 | T3 | T4 | T5 | 日期 |\n|---|---|---|---|---|---|---|---|---|---|\n| 2 |  |  |  |  |  |  |  |  |  |\n| 3 |  |  |  |  |  |  |  |  |  |',
)

rep(
  '| `skill/SKILL.md` 提供「决策表 + 退出码 + 常见问题」 | 模型不需要读源码就能正确调用 |',
  '| `skill/SKILL.md` 提供「决策表（30+ 行）+ 退出码 + 已知陷阱 + 官方阈值」 | 模型不需要读源码就能正确调用 |',
)

rep(
  '- 已实测 1 家（DeepSeek）；按 §3.1 顺序补测即可累积加分。',
  '- 已实测 1 家（DeepSeek，2 个模型）；按 §3.1 顺序补测即可累积加分。\n'
  + '- T4/T5 是新增的「修复 + 流水线」验证项，覆盖本工具从「发现问题」到「解决问题」的核心能力。',
)

writeFileSync(P, s, 'utf8')
console.log('✔ COMPATIBILITY.md 已更新')
console.log('  21 项:', s.includes('21 项'))
console.log('  T4/T5:', s.includes('T4 自动修复闭环'))
console.log('  234 断言:', s.includes('234 个断言'))
