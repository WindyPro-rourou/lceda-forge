## lceda-forge v1.0.0

嘉立创 EDA 工程交付包校验 CLI —— **纯 Node.js、零运行时依赖**，25 项检查器 / 14 个命令 / 516 个断言。

### 它解决什么问题

打样前把交付包查一遍：DRC 全绿的板子，仍可能有**钻孔文件互相重复**（板厂重复钻孔损伤孔壁）、
**BOM 与 PnP 器件名不一致**（SMT 拒收）、**GND 铺铜断网**（虚焊/开路）、**两份内容不同的源工程**（不知道哪份是最终版）。

真实交付包上命中 **7 类真实缺陷**，全部经独立审计确认。

### 核心能力

| 类别 | 检查器 |
|---|---|
| **物理连通性** | `connectivity`（焊盘级并查集 + 实际铜皮，补 DRC 盲区） |
| **几何** | `courtyard`（元件本体重叠）、`island`（孤铜连通分量）、`three-w`（高速串扰）、`clearance`（安全间距）、`silkscreen` |
| **制造** | `drill-dedup`（跨文件 + 文件内）、`drill-count`、`gerber-geom`、`dfm`、`via-dfm`、`stackup-quality` |
| **数据一致性** | `bom-pnp`（BOM ↔ PnP 器件名）、`bom-file`、`netlist`、`net-pcb`、`erc`、`version` |
| **交付包** | `deliverable`、`format`、`design-rule`、`stackup` |

### 实测证据（3 套真实交付包）

| 样本 | 规格 | 通过 | 失败 | 跳过 |
|---|---|---|---|---|
| A | 四层主控板 100×100mm，102 位号 / 72 网络 / 359 焊盘 / 111 过孔 | 17 | 3 | 0 |
| B | 两层 USB 小夜灯 60×40mm，20 元件 / 10 网络 / 4 过孔 | 17 | 3 | 0 |
| D | 五套采购版交付包 | 9 | 1 | 10 |

样本 A 的 `connectivity` 报 **1 个网络物理未连通**（GND 97 焊盘分 2 组，悬空 9 个）——
这是修掉「结构性漏报」后才暴露的真实断网：9 个 GND 焊盘不在任何**实际铜皮**（`POURED.pourFill`）内，
旧实现用 `POUR` 设计区域判定 → 永远判「连通」→ 假 PASS。

**pipeline 会因此阻断下单**（`BLOCKING` 含 `connectivity` / `erc` / `version`），
verdict 取初次检查与复检的**并集** —— api 类阻断项（drc / netlist / net-pcb）复检跑不了，由初次检查并入，
避免在线模式下 DRC 失败被静默丢弃。

### 快速开始

```bash
npm test                                          # 516 断言
node src/cli.js check --offline --dir ./delivery  # 离线检查
node src/cli.js pipeline --dir ./delivery --out ./out --sets 5   # 检查 → 修复 → 复检 → 购物车
```

### 质量保证

经过 **14 轮交叉评审**（DeepSeek + minimax-M4 + deepseek-v4.1-flash 三方模型），
累计修复 **40+ 个真实缺陷**：

- **7 个 CRITICAL** —— Excellon 1000× 缩放、VIA 不按层、island 不支持 ARC、xlsx 自闭合吞格、
  bom 规则分歧、JSON 网表假 PASS、connectivity 结构性漏报
- **4 个 P0** —— net-pcb 漏 null、`--offline --only` 挂死、网格 CELL 写死、T 型连接漏判
- **5 个 P1** —— verify 白名单、退出码语义、BLOCKING 漏 connectivity、locatePcb 选错文件、fixVersion KB 分桶
- **12 个 HIGH** —— 正则 `\b` 漏判、NaN 污染、大数组 RangeError、CRLF 死代码、O(n²) 性能等

评审过程中发现并修复了**我自己的修复引入的回归**（网格索引漏大焊盘 / 漏 T 型连接 / 漏长斜线压焊盘），
说明单模型自审不够 —— 交叉评审是必要的。

### 已知限制

见 [docs/KNOWN-LIMITS.md](https://github.com/WindyPro-rourou/lceda-forge/blob/main/docs/KNOWN-LIMITS.md)。

### 文档

- [README](https://github.com/WindyPro-rourou/lceda-forge/blob/main/README.md) — 功能全景 / 45 个测试案例表
- [SUBMISSION](https://github.com/WindyPro-rourou/lceda-forge/blob/main/docs/SUBMISSION.md) — 赛事提交报告
- [VALIDATION](https://github.com/WindyPro-rourou/lceda-forge/blob/main/docs/VALIDATION.md) — 真实项目验证
- [REVIEW-LOG](https://github.com/WindyPro-rourou/lceda-forge/blob/main/docs/REVIEW-LOG.md) — 14 轮评审全记录

---

#嘉立创EDA AI生态热身赛
