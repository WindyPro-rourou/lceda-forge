# lceda-forge 流水线报告

- 工程目录：`F:\lceda-forge\test-fixtures\drill-duplicate`
- 输出目录：`F:\lceda-forge\scratch\_t5`
- 模式：离线（纯文件）

## 结论

✅ **可以提交制造**

## 阶段

| 阶段 | 结果 | 说明 |
|---|---|---|
| 设计校验 | ❌ | 通过 3 · 失败 2 · 跳过 20 · 错误 0 |
| 自动修复 | ✅ | 修复 1 项：重复钻孔合并去重 |
| 修复后复检 | ✅ | 复检 3 项：通过 2 · 失败 0 |
| 导出制造交付包 | ⏭ | 离线/无连接，跳过 |
| 生成购物车 CSV | ⏭ | 没有 BOM，跳过 |
| 生成下单链接 | ⏭ | 离线/无连接，跳过 |

## 校验明细

| 检查项 | 状态 | 说明 |
|---|---|---|
| preflight | ⏭ | 需要连接编辑器（离线模式跳过） |
| drc | ⏭ | 需要连接编辑器（离线模式跳过） |
| netlist | ⏭ | 需要连接编辑器（离线模式跳过） |
| net-pcb | ⏭ | 需要连接编辑器（离线模式跳过） |
| bom | ⏭ | 需要连接编辑器（离线模式跳过） |
| bom-file | ⏭ | 没有找到 BOM 文件（xlsx/csv） |
| stackup | ⏭ | 没有找到 .epcb2（可能在原理图阶段，或目录里没有源工程） |
| drill-dedup | ❌ | 1 处钻孔坐标重复 |
| drill-count | ⏭ | 没有 PCBInfo（无法对账孔数） |
| deliverable | ❌ | 缺少 4 类：gerber, bom, pnp, info |
| version | ✅ | 交付物版本一致 |
| gerber-geom | ⏭ | 没有找到 .GKO 板框文件（可能是源工程目录） |
| dfm | ✅ | 线宽 ≥—mm · 钻孔 ≥0.3mm |
| format | ⏭ | 没有 .epcb2 / .esch2 文件（不是文件夹工程） |
| bom-pnp | ⏭ | 需要 BOM 与 PnP 文件同时存在（xlsx/csv 均可） |
| erc | ⏭ | 没有 .net 网表文件 |
| design-rule | ⏭ | 没有 .net 网表文件 |
| via-dfm | ⏭ | 没有 .epcb2（无法离线量过孔） |
| courtyard | ⏭ | 没有 .epcb2（无法离线量元件本体） |
| connectivity | ⏭ | 没有 .epcb2（无法离线做连通性分析） |
| clearance | ✅ |  |
| silkscreen | ⏭ | 没有 .epcb2（无法离线检查丝印） |
| island | ⏭ | 没有 .epcb2（无法离线检测孤铜） |
| three-w | ⏭ | 没有 .epcb2（无法离线检查 3W） |
| stackup-quality | ⏭ | 没有 .epcb2（无法离线检查叠层质量） |

