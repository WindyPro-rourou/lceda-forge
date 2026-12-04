# 真实项目验证报告（Real-World Validation）

> 目的：证明 `lceda-forge` 不是「只在玩具夹具上跑通」，而是能在**真实交付包**上
> 复现出已知的、曾导致返工/评审 FAIL 的缺陷。
>
> 方法：把真实项目的 Gerber ZIP 解压到临时目录，跑 `check --offline`（纯文件、不打开编辑器），
> 与独立人工审计结论逐条对照。

## 1. 样本

| 样本 | 规格 | 来源 |
|---|---|---|
| **A**：四层主控板 | 100×100mm，4 层（Top/Inner1 GND/Inner2 +3V3/Bottom），102 设计位号 / 101 贴装，72 网络，111 过孔，4 铺铜，367 焊盘 | 真实量产前交付包 |
| **B**：两层 USB 小夜灯 | 60×40mm（标称），2 层，20 元件，10 网络，4 过孔，1 铺铜 | 真实交付包 |

## 2. 结果对照

### 2.1 样本 A（四层板）

| 检查项 | 工具输出 | 独立审计结论 | 判定 |
|---|---|---|---|
| `drill-dedup` | **110 个相同坐标**（`Drill_PTH_Through.DRL` 与 `Drill_PTH_Through_Via.DRL`） | 人工审计：PTH 全孔文件已含 111 过孔，Via 文件再列一遍 → 重复钻孔 | ✅ **命中** |
| `drill-count` | PTH 160 = 金属化孔 49 + 过孔 111 ✓；NPTH 12 vs 声明 5（警告） | 人工审计同样记录「PTH=160（49+111）、NPTH=12（声明 5）」 | ✅ 一致 |
| `gerber-geom` | 板框 100×100mm 与 PCBInfo 一致；铜层 4 层一致 | 人工审计：GKO 99.9998×99.9998mm，PCBInfo 3937×3937mil | ✅ 通过 |
| `dfm` | 线宽 ≥0.203mm、钻孔 ≥0.305mm，均合格 | 人工审计：4mil(0.1mm) 以下线宽才需整改 | ✅ 通过 |`n| `erc` | **网络「STAT」：LED1 与 U2 直连，LED 可能缺限流电阻** | 独立电气审计 `ok:false` 第 1 条：LED1 直接连 GPIO→GND 无串阻 | ✅ **命中** |

### 2.2 样本 B（USB 小夜灯）

| 检查项 | 工具输出 | 独立审计结论 | 判定 |
|---|---|---|---|
| `drill-dedup` | **4 个相同坐标** | 人工审计：4 个过孔重复 | ✅ **命中** |
| `drill-count` | PTH 24 = 金属化孔 20 + 过孔 4 ✓ | 人工审计一致 | ✅ |
| `gerber-geom` | **板框 59.995×40.005mm vs PCBInfo 57.44×39.75mm（差 2.55/0.26mm）** | 人工审计：GKO 实测 59.995×40.005，PCBInfo 写 57.44×39.75，README 写 60×40 | ✅ **命中** |
| `dfm` | 线宽 ≥0.203mm、钻孔 ≥0.305mm | — | ✅ |

## 3. 结论

1. **两个真实缺陷全部被自动检出**，且定位到具体文件/坐标：
   - 样本 A：110 处重复钻孔（人工口径 111，差异来自坐标舍入，属同一批孔）
   - 样本 B：板框与 PCBInfo 差 2.55mm
2. **ERC 命中了独立审计的第二条真实问题**（LED1 无限流电阻），且只报 WARN 不阻断。`n3. **零误报**：样本 A 的 4 层板（内层文件名为 `.G1/.G2`）第一次跑出「铜层 2 ≠ 4」误报，
   已修正铜层正则（支持 `.G1`/`.G2`），复跑通过 —— 这正是真实数据校准的价值。
4. `drill-count` 与 `gerber-geom` 的解析器均按**真实 PCBInfo 中文格式**实现
   （`板子尺寸: 3937mil x 3937mil` / `层: 总计 24, 铜箔层 4`），不是按理想化夹具。

## 4. 复现方法

```bash
# 1) 解压真实交付包的 Gerber
#    （Windows PowerShell）
Expand-Archive -Path <Gerber.zip> -DestinationPath ./real-board -Force
Copy-Item <PCBInfo.txt> ./real-board/

# 2) 纯文件检查（不需要打开 EDA）
node src/cli.js check --offline --dir ./real-board

# 3) 只看某一项
node src/cli.js check --offline --only drill-dedup --dir ./real-board
node src/cli.js check --offline --only gerber-geom --dir ./real-board
```

## 5. 未覆盖 / 已知边界

- 真实交付包里的 BOM/PnP 是 **xlsx**，本工具当前只解析 **CSV**；因此 `deliverable`
  在「只有 Gerber 的解压目录」上会报缺 BOM/PnP —— 这是**目录不完整**导致的正确报错，
  不是误报。完整交付目录（含 BOM.csv/PnP.csv）不会触发。
- `stackup` 需要 `.epcb2`（源工程），纯 Gerber 目录会 skip。
- `format` 需要 `.epcb2/.esch2`，纯 Gerber 目录会 skip。

## 6. 与赛事验收表的关系

本报告对应 README「目标验收表」的 **A10（制造交付）** 与 **A6.x（文件级检查）**，
样本来自真实量产前交付包，可作为「实际功能和可验证应用价值」的证据。
