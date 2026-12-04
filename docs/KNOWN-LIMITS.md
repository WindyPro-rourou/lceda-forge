# 已知限制与「不可能清单」

> 来源：`F:\GPT-goal` 真实项目 64 个会话（31.6 万事件）+ 三套交付包的复核。
> 目的：让使用者和 AI Agent **一开始就选对路径**，不要在不可能的事情上烧 token。

## 1. 官方 CLI / API 层面做不到的事

| 能力 | 状态 | 说明 |
|---|---|---|
| 经 API 重建铺铜 | **不可能** | 只能删掉重画，或回到编辑器手动重建 |
| 经 API 建**持久**的原理图导线 | **不可能** | `sch_PrimitiveWire.create` 返回成功但不落盘 |
| 经 API 给 PCB 焊盘赋网（持久） | **不可能** | `setState_Net` 返回 ok，实际不保存 |
| 自动布线在密集 4 层板出可用结果 | **不可靠** | 900s 硬上限；routability 可能为 0，超时不保留中间结果 |
| headless 模式在 JS 侧写文件 | **不可能** | 必须通过 stdout 回传 |
| 布局被 `importChanges` 毁掉后经 API 恢复 | **不可能** | 只能从磁盘备份回退 |

## 2. 「返回值骗人」清单（必须写后回读）

| 调用 | 返回值 | 实际行为 |
|---|---|---|
| `importChanges()` | `true` | **不导入任何元件**（实测 0 件） |
| `setState_Net()` | ok | 不落盘 |
| `sch_PrimitiveWire.create()` | 成功 | 不持久 |
| `pcb_PrimitiveComponent.create()` | 成功 | 坐标是元件原点，封装可能偏移 |

**规则**：所有写操作必须 `save()` → 重新打开/重读 → 校验实际值。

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

## 6. 环境建议

- 工程路径：**短的纯英文、无空格**（中文/空格会导致 CLI 参数与写盘异常）。
- 桌面客户端：**v4.1.70+**（CLI/MCP 内置）；网页版需装 Run API Gateway 并允许外部交互。
- 长任务：单次 `invoke` 放 20–25 个器件；超时后用 `session abort` 清理，否则后续调用会被阻塞。

## 7. 本工具明确不做的事

- 不做 SPICE 仿真（官方 CLI 没有该命令）
- 不做 3D 光追导出（需在客户端手动打开）
- 不做下单/支付（嘉立创没有开放下单 API）
