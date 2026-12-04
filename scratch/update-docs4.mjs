// 同步文档：4 个新检查器（silkscreen / island / three-w / stackup-quality）
import { readFileSync, writeFileSync } from 'node:fs'

const rep = (s, a, b, label) => {
  if (s.includes(a)) return s.replace(a, b)
  console.log('⚠ 未找到:', label ?? a.slice(0, 50))
  return s
}

// ── README.md ──
{
  const P = 'F:/lceda-forge/README.md'
  let s = readFileSync(P, 'utf8')

  s = rep(s,
    '| **clearance** | **安全间距**（官方 wiki 阈值：线宽 4mil 极限 / 免费打样过孔 >11.8mil / 非标钻头 / 铺铜到板框 / 20H 内缩） | Gerber 光圈 + VIA/POUR 记录 |',
    '| **clearance** | **安全间距**（官方 wiki 阈值：线宽 4mil 极限 / 免费打样过孔 >11.8mil / 非标钻头 / 铺铜到板框 / 20H 内缩） | Gerber 光圈 + VIA/POUR 记录 |\n'
    + '| **silkscreen** | 丝印可读性（位号缺失 / 字号过小 / 层不匹配 / 字号不统一 / 与相邻元件重叠） | ATTR + STRING + COMPONENT |\n'
    + '| **island** | **孤铜检测**（铺铜连通分量：三角形是三角剖分不是孤铜） | POURED.pourFill 并查集 |\n'
    + '| **three-w** | **3W 规则**（高速信号中心距 ≥3 倍线宽；差分对豁免） | LINE 平行对分析 |\n'
    + '| **stackup-quality** | 叠层质量（参考平面 / 信号层相邻 / 与官方 4/6 层方案比对） | LAYER + POUR + LINE |',
    'README 检查表')

  s = rep(s, '### 3.1 二十一项设计校验（`check`）', '### 3.1 二十五项设计校验（`check`）', 'README 标题')
  s = rep(s, 'A6 | 二十一项校验覆盖设计→制造全链路', 'A6 | 二十五项校验覆盖设计→制造全链路', 'README A6')
  s = rep(s, '| **A13** | 234 个测试断言（29 个测试案例），CI 三版本矩阵全绿 |', '| **A13** | 303 个测试断言（33 个测试案例），CI 三版本矩阵全绿 |', 'README A13')
  s = rep(s, 'node --test        # 234 个断言，29 个测试案例', 'node --test        # 303 个断言，33 个测试案例', 'README 测试命令')
  s = rep(s, '![Tests](https://img.shields.io/badge/tests-234%20assertions-brightgreen)', '![Tests](https://img.shields.io/badge/tests-303%20assertions-brightgreen)', 'README 徽章')

  // 追加 4 个 Case 行
  s = rep(s,
    '| **Case 29 · 安全间距** | `test/case-29-clearance.test.mjs` |',
    '| **Case 30 · 丝印** | `test/case-30-silkscreen.test.mjs` | 层 ID / textBox / 旋转 / 多行 / 齐全 / 缺失 / 字号 / 层不匹配 / 底层 / **遮挡只给 info（回归）** / 远离 / 字号不统一 / 自由文字 / 无文件 / 阈值覆盖 | 15 |\n'
    + '| **Case 31 · 孤铜** | `test/case-31-island.test.mjs` | 阈值 / 单位转 mil / 首尾去重 / 退化判定 / **共享顶点合并（三角剖分不误报）** / 独立分量 / 大铜皮 / 极小残留 / 疑似 / keepIsland / 关联 POUR / POUR 已删 / 多个 / 描边 / pourFill 空 / 无 POURED / 无文件 / 阈值覆盖 | 17 |\n'
    + '| **Case 32 · 3W 规则** | `test/case-32-three-w.test.mjs` | 阈值 / 高速识别 / 电源排除 / 差分对识别 / 非差分对 / ≥3W / <3W / **官方示例 5mil+15mil** / 14mil 违规 / 差分对豁免 / 同网络 / 不同层 / 垂直 / 投影不重叠 / 短平行 / 普通信号 / 无文件 / 阈值覆盖 / 违规明细 | 19 |\n'
    + '| **Case 33 · 叠层质量** | `test/case-33-stackup-quality.test.mjs` | 官方方案表 / 纯信号层 / **带参考铺铜的信号层（回归）** / 地平面 / 电源平面 / 空层 / 方案匹配 / 部分匹配 / 层数不符 / 四层标准无 warn / 全信号 warn / **S-G-P-S 电源参考只 info（回归）** / 2 层跳过 / 正交 / 无文件 / 证据完整 | 17 |\n'
    + '| **Case 29 · 安全间距** | `test/case-29-clearance.test.mjs` |',
    'README Case 30-33')

  writeFileSync(P, s, 'utf8')
  console.log('✔ README.md')
}

// ── docs/WIKI-INDEX.md ──
{
  const P = 'F:/lceda-forge/docs/WIKI-INDEX.md'
  let s = readFileSync(P, 'utf8')
  const i = s.indexOf('## 9. 待办')
  if (i > 0) {
    s = s.slice(0, i) + `## 9. 本轮新增（4 项，全部实测校正）

| 检查器 | wiki 依据 | 关键实测纠正 |
|---|---|---|
| \`silkscreen\` | PCB常见丝印标识 / 位号丝印快速调整 | 位号与相邻元件本体轮廓重叠**不是缺陷**（丝印印在阻焊层、贴装前完成）→ 只给 info |
| \`island\` | 孤铜定义与处理 | 三角形是**三角剖分**不是孤铜（USB 灯 612 个三角形 → 9 个连通分量）→ 用并查集按共享顶点合并 |
| \`three-w\` | 了解3W & 20H规则 | 3W 是**中心距**不是边缘间距；只适用高速信号；差分对豁免；电源主干（BAT_P）不算差分 |
| \`stackup-quality\` | 六层板通用叠层参考 | 内层「走线+铺铜」是正常的带参考信号层；四层标准 S-G-P-S 底层参考电源平面不算问题 |

## 10. 剩余待办

1. **按电压分档的爬电距离**（wiki「电压安全间距」）：需要网络电压信息，当前网表里没有。
2. **电容谐振 / 滤波**（wiki「电容的谐振频率」）：需要器件模型，超出静态检查范围。
3. **走线不跨参考平面分割区**（叠层原则 4）：需要铺铜多边形与走线的空间交集计算。
4. **相邻层正交布线的量化判定**（wiki「PCB相邻层建议正交布线」）：当前只标注方向，未量化。
`
    writeFileSync(P, s, 'utf8')
    console.log('✔ docs/WIKI-INDEX.md')
  }
}

// ── docs/KNOWN-LIMITS.md ──
{
  const P = 'F:/lceda-forge/docs/KNOWN-LIMITS.md'
  let s = readFileSync(P, 'utf8')
  if (!s.includes('### silkscreen（丝印）')) {
    s += `
### silkscreen / island / three-w / stackup-quality（新增 4 项）

| 检查器 | 限制 | 说明 |
|---|---|---|
| \`silkscreen\` | 遮挡只给 info | 位号与相邻元件本体轮廓重叠是正常设计（丝印印在阻焊层、贴装前完成），官方 DRC 也不报 |
| \`silkscreen\` | 文字包围盒是估算 | 按 \`origin\` + \`fontSize\` + \`angle\` 保守估算，不含字形细节 |
| \`island\` | 不做完整连通性 | 用面积启发式 + 共享顶点连通分量，不判定「是否与网络相连」 |
| \`island\` | 极小残留不判 FAIL | 实测量产板有 0.079mm² 残留且 keepIsland=false，是嘉立创孤铜清除的残留 |
| \`three-w\` | 只判同层平行线对 | 斜线、不同层、投影不重叠、短平行段（<20mil）都跳过 |
| \`three-w\` | 高速网络靠命名识别 | 无网络电压/速率信息，按网络名正则判定，可能漏判自定义命名的高速信号 |
| \`three-w\` | 不阻断 | 3W 是设计建议（官方：普通信号 2W 即可） |
| \`stackup-quality\` | 层类型按内容推断 | 有走线=信号层、只有铺铜=平面；「走线+铺铜」归为带参考的信号层 |
| \`stackup-quality\` | 不阻断 | 叠层质量是设计建议 |
`
    writeFileSync(P, s, 'utf8')
    console.log('✔ docs/KNOWN-LIMITS.md')
  }
}

// ── skill/SKILL.md ──
{
  const P = 'F:/lceda-forge/skill/SKILL.md'
  let s = readFileSync(P, 'utf8')
  s = rep(s,
    '| **焊盘有没有真的连上铜？**（DRC 不查这个） | `check --only connectivity` |',
    '| **焊盘有没有真的连上铜？**（DRC 不查这个） | `check --only connectivity` |\n'
    + '| 位号丝印看得清吗？ | `check --only silkscreen` |\n'
    + '| 铺铜有没有留下孤铜？ | `check --only island` |\n'
    + '| 高速信号线距够不够（3W）？ | `check --only three-w` |\n'
    + '| 叠层有没有参考平面？ | `check --only stackup-quality` |',
    'SKILL 决策表')
  s = rep(s, '- **21 项校验**（其中 16 项纯文件、不需要连接 EDA）\n- **234 个测试断言 / 29 个测试案例**',
    '- **25 项校验**（其中 20 项纯文件、不需要连接 EDA）\n- **303 个测试断言 / 33 个测试案例**', 'SKILL 规模')
  writeFileSync(P, s, 'utf8')
  console.log('✔ skill/SKILL.md')
}

console.log('\n=== 验证 ===')
for (const f of ['README.md', 'skill/SKILL.md', 'docs/WIKI-INDEX.md', 'docs/KNOWN-LIMITS.md']) {
  const s = readFileSync('F:/lceda-forge/' + f, 'utf8')
  const has = ['silkscreen', 'island', 'three-w', 'stackup-quality'].filter((k) => s.includes(k))
  console.log('  ' + f.padEnd(24) + ' 新检查器: ' + (has.length === 4 ? '全部 ✔' : has.join(',') || '无'))
}
