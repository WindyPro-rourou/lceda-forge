// 更新 gen-submission.mjs：加入 4 个新检查器的说明 + 修过期数字
import { readFileSync, writeFileSync } from 'node:fs'

// 1) 给 gen-submission.mjs 补 4 个新检查器描述
{
  const P = 'F:/lceda-forge/scratch/gen-submission.mjs'
  let s = readFileSync(P, 'utf8')
  s = s.replace(
    "  clearance: '**安全间距**（官方 wiki 阈值：线宽 4mil 极限 / 免费打样过孔 / 非标钻头 / 铺铜到板框 / 20H）',",
    "  clearance: '**安全间距**（官方 wiki 阈值：线宽 4mil 极限 / 免费打样过孔 / 非标钻头 / 铺铜到板框 / 20H）',\n"
    + "  silkscreen: '丝印可读性（位号缺失 / 字号过小 / 层不匹配 / 字号不统一 / 与相邻元件重叠）',\n"
    + "  island: '**孤铜检测**（铺铜连通分量：三角形是三角剖分不是孤铜）',\n"
    + "  'three-w': '**3W 规则**（高速信号中心距 ≥3 倍线宽；差分对豁免）',\n"
    + "  'stackup-quality': '叠层质量（参考平面 / 信号层相邻 / 与官方 4/6 层方案比对）',",
  )
  // 硬指标表里的「21 项」等由 e.checks.length 动态生成，无需改
  // 缺陷清单加 4 条新发现
  s = s.replace(
    "L.push('> **第 2 类是本轮新增**：`drill-dedup` 原先只查跨文件重复，漏了两个 DRL 各自内部的 1 个重复坐标')\nL.push('> （`Drill_PTH_Through.DRL` 160 孔 / 159 唯一）。')",
    "L.push('> **第 2 类是本轮新增**：`drill-dedup` 原先只查跨文件重复，漏了两个 DRL 各自内部的 1 个重复坐标')\n"
    + "L.push('> （`Drill_PTH_Through.DRL` 160 孔 / 159 唯一）。')\n"
    + "L.push('')\n"
    + "L.push('### 4.1 新增 4 个检查器时发现的真实问题')\n"
    + "L.push('')\n"
    + "L.push('| 检查器 | 发现的真实问题 | 处理 |')\n"
    + "L.push('|---|---|---|')\n"
    + "L.push('| `silkscreen` | 14 个位号与相邻元件本体轮廓重叠（样本 A） | **误报**：丝印印在阻焊层、贴装前完成，器件盖住丝印不影响焊接 → 改为只给 info |')\n"
    + "L.push('| `island` | 162 个「孤铜」（样本 B） | **误报**：三角形是同一铜皮的三角剖分 → 改用并查集按共享顶点合并（612 三角形 → 9 连通分量） |')\n"
    + "L.push('| `three-w` | 173 对「3W 违规」（样本 A） | **误报**：3W 是中心距不是边缘间距、只适用高速信号、差分对豁免 → 修正后 22 对真实违规 |')\n"
    + "L.push('| `stackup-quality` | 18 条「无参考平面」（样本 A） | **误报**：内层「走线+铺铜」是正常的带参考信号层 → 记录 hasRef 后归零 |')\n"
    + "L.push('')\n"
    + "L.push('**四处在真实量产板（DRC 全绿）上都曾误报，全部基于实测数据修正。**')",
  )
  writeFileSync(P, s, 'utf8')
  console.log('✔ gen-submission.mjs 已更新')
}

// 2) 修 VIDEO-SCRIPT.md 与 COMPATIBILITY.md 的过期数字
for (const [f, pairs] of [
  ['docs/VIDEO-SCRIPT.md', [
    ['234 个断言', '303 个断言'],
    ['29 个测试案例', '33 个测试案例'],
    ['21 项校验', '25 项校验'],
    ['21 项自动校验', '25 项自动校验'],
  ]],
  ['docs/COMPATIBILITY.md', [
    ['234 个断言', '303 个断言'],
    ['29 个测试案例', '33 个测试案例'],
    ['21 项：通过 11 / 跳过 10', '25 项：通过 15 / 跳过 10'],
    ['**21 项：通过 11 / 跳过 10**', '**25 项：通过 15 / 跳过 10**'],
    ['21 项', '25 项'],
  ]],
]) {
  const P = 'F:/lceda-forge/' + f
  let s = readFileSync(P, 'utf8')
  for (const [a, b] of pairs) s = s.split(a).join(b)
  writeFileSync(P, s, 'utf8')
  console.log('✔', f)
}
