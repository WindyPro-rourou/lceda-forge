// 更新 VALIDATION.md（加入 clearance / connectivity 真实数据 + 修 `n 残留）
// 与 KNOWN-LIMITS.md（补充新功能的限制）
import { readFileSync, writeFileSync } from 'node:fs'

// ── VALIDATION.md ──
const VP = 'F:/lceda-forge/docs/VALIDATION.md'
let v = readFileSync(VP, 'utf8')

// 修 `n 残留（PowerShell 污染）
v = v.split('`n').join('\n')
// 修过期的检查项数量
v = v.replace(/(\d+) 项检查/g, '21 项检查')
v = v.replace(/19 项/g, '21 项').replace(/20 项/g, '21 项')
v = v.replace(/1\d\d 个断言/g, '234 个断言')

// 追加 clearance 章节（若不存在）
if (!v.includes('clearance')) {
  v += `
## 4. 安全间距（clearance）实测

阈值来自嘉立创官方 wiki「PCB设计中的安全间距」（2026-12 核对）。

| 样本 | 最小线宽 | 过孔孔径 | 铺铜到板框 | 电源层内缩 | 判定 |
|---|---|---|---|---|---|
| A（四层板） | 7.99mil | 12mil（222 个，标准钻头） | 12mil | 12mil | ✅ PASS |
| B（USB 灯） | 7.99mil | 12.01mil（4 个，标准钻头） | 15mil | — | ✅ PASS |
| D（五套采购版） | 7.99mil | — | — | — | ✅ PASS |

### 4.1 实测纠正的两处缺陷

1. **误报（已修）**：铺铜多边形是**设计区域**，实际铜皮会按安全间距规则再内缩。
   真实量产板（DRC 全绿）的 POUR 本身就画在 12mil 内缩处 —— 那是设计师按默认规则留的。
   初版把它判成 FAIL，属于误报。改为 **<3mil 才 FAIL，3~20mil 只给 info**。
2. **漏报（已修）**：\`via-dfm\` 原用 0.2mm（7.87mil）作孔径下限，比官方免费打样下限
   11.8mil 更宽松，会漏报「免费打样做不了」的过孔。收紧到 0.2997mm。
   真实板用 12/24mil 标准钻头，收紧后**零误报**。

### 4.2 与官方标准吻合

- 线宽 7.99mil ≥ 官方建议 6mil ✔
- 过孔 12mil 正是官方列出的标准钻头尺寸（8/10/12/11.8/13.8/23.6mil）✔
- 20H 内缩 12mil 不足 20mil，但官方明确「必须建立在内缩后 GND 平面仍完整的前提下」→ 给 info 不阻断 ✔
`
}

writeFileSync(VP, v, 'utf8')
console.log('✔ VALIDATION.md 已更新')
console.log('  clearance 章节:', v.includes('## 4. 安全间距'))
console.log('  `n 残留:', v.includes('`n') ? '仍有' : '已清除')
console.log('  21 项:', v.includes('21 项'))

// ── KNOWN-LIMITS.md ──
const KP = 'F:/lceda-forge/docs/KNOWN-LIMITS.md'
let k = readFileSync(KP, 'utf8')
k = k.split('`n').join('\n')

if (!k.includes('## 新增功能的限制')) {
  k += `
## 新增功能的限制（fix / pipeline / generate / diff / cost / clearance）

### fix（自动修复）

| 限制 | 说明 | 规避 |
|---|---|---|
| 只修 3 类 | 重复钻孔 / 器件名不一致 / 版本冲突 | 尺寸、电气、布局问题只给建议（见 \`ADVISORY\`） |
| 版本冲突需人工判断 | 工具无法判断哪个 \`.epcb2\` 是「对」的 | 归档到 \`archive/\`，人工确认保留哪份 |
| 修好的 PnP 是 CSV | 零依赖无法写回 xlsx | 贴片厂接受 CSV；需要 xlsx 时用编辑器重新导出 |
| 合并 DRL 丢失原注释 | \`renderExcellon\` 只保留坐标与刀具表 | 下单前人工核对刀具直径 |
| ZIP 内 DRL 的合并 | 会把其余 Gerber 解到 \`gerber/\` | 下单只传 \`gerber/\`，不要传原 ZIP |

### pipeline（流水线）

| 限制 | 说明 |
|---|---|
| 可提交性以**复检**为准 | 复检只跑 drill-dedup / bom-pnp / version 三项，不是全量 |
| \`version\` 不算阻断 | 需要人工判断，工具无法决定 |
| 离线时跳过 export / order | 需要连接编辑器 |
| 复检视图是副本 | 产物在 \`<out>/recheck-view/\`，原目录不动 |

### generate（电路生成）

| 限制 | 说明 |
|---|---|
| 布局是栅格化，不是自动布线 | 保证不重叠、不越界，但不保证走线美观 |
| \`apply\` 需要连接编辑器 | \`generate\` 本身不接触 EDA |
| Source API 版本要求 | \`sch_SourcePrimitiveWire\` 实测 4.1.97 可用；更低版本未知 |
| 库搜索可能无结果 | \`lib_Device.search\` 返回空时会跳过该器件并记录原因 |
| 不做器件选型 | 只按 \`lib\` 字段搜索库，不校验电气参数 |

### diff（交付对比）

| 限制 | 说明 |
|---|---|
| BOM「换料」只认 MPN | 仅立创编号变算「换供应商」，单独统计为 \`lcscOnly\` |
| 无法对比 ZIP 内部 | \`diffFiles\` 不展开 ZIP，只比文件哈希 |
| 网表格式需可解析 | Protel2 或 JLCEDA JSON；其它格式降级为 \`available:false\` |

### cost（成本估算）

| 限制 | 说明 |
|---|---|
| **不是官方报价** | 区间估算，受 MOQ / 整盘包装 / 批量折扣影响 |
| 单价表是经验值 | 2026-12 采样；可用 \`priceOverrides\` 覆盖 |
| MPN 细化覆盖率有限 | 真实板 8/45 行命中细化，其余用类别粗估 |
| 板费不含特殊工艺 | 阻抗控制、厚铜、盲埋孔等未建模 |

### clearance（安全间距）

| 限制 | 说明 |
|---|---|
| 只覆盖 4 类间距 | 线宽 / 过孔 / 铺铜到板框 / 20H 内缩 |
| **未实现按电压分档的爬电距离** | 需要网络电压信息，网表里没有 |
| 线距用「最小线宽」近似 | 真实线距要算线段间距离，计算量大 |
| 铺铜到板框是设计区域边界 | 实际铜皮会按规则再内缩，所以只报「几乎贴边」 |
`
}

writeFileSync(KP, k, 'utf8')
console.log('✔ KNOWN-LIMITS.md 已更新')
console.log('  新增功能限制:', k.includes('## 新增功能的限制'))
console.log('  clearance 段:', k.includes('### clearance（安全间距）'))
console.log('  `n 残留:', k.includes('`n') ? '仍有' : '已清除')
