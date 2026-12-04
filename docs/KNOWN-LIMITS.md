# 已知限制与「不可能清单」

> 来源：`F:\GPT-goal` 真实项目 64 个会话（31.6 万事件）+ 三套交付包复核 + 官方文档 2026-12 版。
> 目的：让使用者和 AI Agent **一开始就选对路径**，不要在不可能的事情上烧 token。

## ⚠️ 0. 版本差异警告（2026-12 官方文档新增能力）

官方 `cli-for-ai.md` 已大幅更新。**下表「新能力」在旧客户端上不存在**，使用时先 `lceda-pro --help` 确认：

| 能力 | 状态 | 影响 |
|---|---|---|
| **Source API**（`sch_SourcePrimitiveComponent.add` / `sch_SourcePrimitiveWire.add` / `sch_SourcePin.getGeometry`） | ✅ **实测 4.1.97 已可用** | **修掉了第 2 节 P5「原理图导线不落盘」**：Source 写入是持久的，且不合并/不吸附端点 |
| `lceda-pro format validate --file` | ✅ 新版（4.1.115+） | 官方静态校验 `.eprj3`；本机 4.1.97 尚未提供，`format` 检查器自带等价实现 |
| **下单 URL API**（`getPcbOrderUrl` / `getComponentsOrderUrl` / `getSmtComponentsOrderUrl` / `getLayoutOrderUrl` / `get3DShellOrderUrl`） | ⚠️ **v4.1.115+ 才有**；实测 4.1.97 **缺失** | `order` 命令在旧客户端会明确报「当前板不满足下单条件」 |
| `pcb_SourcePrimitiveComponent`（PCB 侧 Source API） | ❌ 实测 4.1.97 **不存在** | PCB 仍只能走旧图元 API |
| `invoke --code-file <path>` | ✅ 新版 | 绕开 Windows ~32KB 命令行限制 |
| `invoke --timeout` 上限 | ✅ 86400000ms（24h） | 旧文档写 1800000 |
| 四种等待屏障 | ✅ 新版 | `waitForPersistReady`（磁盘）/ `waitForAllDocsConsistent`（画布）/ `waitForReady`（工程树）/ `waitForDocumentReady`（标签页） |
| `saveFileToFileSystem(uri, fileData, fileName?)` | ⚠️ **没有 force 参数** | 旧文档/旧代码里的第 4 参 `force` 不存在；重名文件会返回 false，需先 `deleteFileInFileSystem` |

### 0.1 本机实测的能力快照（4.1.97.04b092ac）

`preflight` 检查会实时探测并报告，下表是 2026-12-04 的实测结果：

| 命名空间 | 可用方法 |
|---|---|
| `sch_Drc` / `pcb_Drc` | `check` ✓ |
| `sch_ManufactureData` | `getNetlistFile` ✓ `getBomFile` ✓ |
| `pcb_ManufactureData` | `getGerberFile` ✓ `getPickAndPlaceFile` ✓ `getPcbInfoFile` ✓ `getPcbOrderUrl` ✗ |
| `pcb_Document` | `autoRouting` ✓ `startAutoRouting` ✓ `importChanges` ✓ |
| `pcb_PrimitivePour` | `create` ✓ `rebuild` ✗（硬缺陷） |
| `sch_SourcePrimitiveComponent` | `add` ✓ `update` ✓ `remove` ✓ `get` ✓ |
| `sch_SourcePrimitiveWire` | `add` ✓ `remove` ✓ |
| `sch_SourcePin` | `getGeometry` ✓ |
| `pcb_SourcePrimitiveComponent` | 整个命名空间不存在 |

> 本仓库的 `format` / `drill-dedup` / `drill-count` / `deliverable` / `gerber-geom` / `dfm` / `bom-pnp` / `erc`
> 都是**纯文件检查**，不依赖上述任何 API，因此在旧客户端上同样可用。

## 1. 官方 CLI / API 层面做不到的事（截至 4.1.97 实测）

| 能力 | 状态 | 说明 |
|---|---|---|
| 经 API 重建铺铜 | **不可能** | `pcb_PrimitivePour` 没有 `rebuild`（实测 4.1.97）；只能删掉重画，或回编辑器手动重建 |
| 经旧「图元 API」建**持久**原理图导线 | **不可能**（旧 API） | `sch_PrimitiveWire.create` 返回成功但不落盘；**改用 Source API（实测 4.1.97 可用）** |
| 经旧 API 给 PCB 焊盘赋网（持久） | **不可能**（旧 API） | `setState_Net` 返回 ok，实际不保存；PCB 侧 Source API 尚未提供 |
| 自动布线在密集 4 层板出可用结果 | **不可靠** | 900s 硬上限；routability 可能为 0；超时不保留中间结果 |
| headless 模式在 JS 侧写文件 | **不可能** | `saveFileToFileSystem` 抛 FileReader 错误；必须经 stdout 回传 |
| 布局被 `importChanges` 毁掉后经 API 恢复 | **不可能** | 只能从磁盘备份回退 |

## 2. 「返回值骗人」清单（必须写后回读）

| 调用 | 返回值 | 实际行为 |
|---|---|---|
| `importChanges()` | `true` | **不导入任何元件**（不传 force 时被确认框阻断） |
| `importChanges(undefined, true)` | `true` | 会导入，但**摧毁布局**（元件归位默认网格 + 层翻转） |
| `setState_Net()` | ok | 不落盘 |
| `sch_PrimitiveWire.create()` | 成功 | 不持久（旧 API） |
| `pcb_PrimitiveComponent.create()` | 成功 | 坐标是元件原点，封装可能偏移 |

**规则**：所有写操作必须 `save()` → 重新打开/重读 → 校验实际值；优先用 **Source API**。

## 3. 必须先做的前置检查

1. **文档类型闸**：任何操作前读 `getCurrentDocumentInfo().documentType`（1=原理图，3=PCB）。
   - 在 PCB 上调 `sch_PrimitiveComponent.getAll()` → 「获取所有器件失败」
   - 在 PCB 上跑 `sch_Drc` → `doctype(3) not support`
   - `eda_export` 在非 PCB 上 → 没有可导出文档
   → 仅这一条就能消掉约 1/4 的失败。
2. **导出前切文档**：`getBomFile` / `getNetlistFile` 需要对应的原理图文档处于激活状态；`getGerberFile` 需要 PCB。
3. **破坏性操作前快照**：`importChanges` / `delete` / `createPcb` 之前，复制 `.epcb2` / `.esch2` 到带时间戳目录。
4. **长操作必带超时**：`getNetlistFile()` **无参调用会挂起**（实测 >60s）；必须传参 `getNetlistFile('NET','Protel2')` 并加 `Promise.race` 超时。

## 4. DRC 的两个盲区

1. **Connection Error 不查孤立铜** —— DRC 通过 ≠ 没有悬空铜。
2. **网表比对不校验物理连通** —— 网表一致 ≠ 真的连上了。

→ 所以本工具除 DRC 外，还提供 `netlist`（逻辑一致）与后续的连通性审计（物理连通）。

## 5. 板厂/制造侧的现实约束（真实事故）

| 事故 | 后果 | 本工具的防线 |
|---|---|---|
| Gerber 同时含 PTH 全孔与 Via 文件，坐标重叠 | **重复钻孔**（WORDO 4L 重复 111 孔） | `drill-dedup` |
| GKO 实际 59.995×40.005mm，PCBInfo 写 57.44×39.75mm | 外壳装不进 | `gerber-geom` |
| BOM 缺立创编号 / 编号停产 | SMT 下不了单 | `bom` |
| 原理图与 PCB 网表漂移 | 打样回来错板 | `netlist` |
| 交付目录缺 PnP / 板信息 | 下单前反复核对 | `deliverable` |
| 线宽 0.08mm / 钻孔 0.15mm 低于工艺 | 加工不出来 | `dfm` |
| 脚本手改坏 `.epcb2`（BOM/缺竖线） | 编辑器打不开 / 丢图元 | `format` |

## 6. 环境建议

- 工程路径：**短的纯英文、无空格**（中文/空格会导致 CLI 参数与写盘异常）。
- 桌面客户端：**v4.1.70+**（CLI/MCP 内置）；网页版需装 Run API Gateway 并允许外部交互。
- 长任务：单次 `invoke` 放 20–25 个器件；超时后用 `session abort` 清理，否则后续调用会被阻塞。

## 7. 本工具明确不做的事

- 不做 SPICE 仿真（官方 CLI 没有该命令）
- 不做 3D 光追导出（需在客户端手动打开）
- **不自动下单/付款**：`order` 只返回下单 URL，打开与付款由人确认
