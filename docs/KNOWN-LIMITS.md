# 已知限制与「不可能清单」

> `#嘉立创EDA AI生态热身赛（活动页正文） / #嘉立创EDA CLI API AI硬件开发工具生态热身赛（灵感库参赛速查）`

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

## 新增功能的限制（fix / pipeline / generate / diff / cost / clearance）

### fix（自动修复）

| 限制 | 说明 | 规避 |
|---|---|---|
| 只修 3 类 | 重复钻孔 / 器件名不一致 / 版本冲突 | 尺寸、电气、布局问题只给建议（见 `ADVISORY`） |
| 版本冲突需人工判断 | 工具无法判断哪个 `.epcb2` 是「对」的 | 归档到 `archive/`，人工确认保留哪份 |
| 修好的 PnP 是 CSV | 零依赖无法写回 xlsx | 贴片厂接受 CSV；需要 xlsx 时用编辑器重新导出 |
| 合并 DRL 丢失原注释 | `renderExcellon` 只保留坐标与刀具表 | 下单前人工核对刀具直径 |
| ZIP 内 DRL 的合并 | 会把其余 Gerber 解到 `gerber/` | 下单只传 `gerber/`，不要传原 ZIP |

### pipeline（流水线）

| 限制 | 说明 |
|---|---|
| 可提交性以**复检 + 初次并集**为准 | 复检跑 8 项可离线跑的阻断项（drill-dedup / drill-count / deliverable / bom-pnp / format / connectivity / erc / version）；api 类（drc / netlist / net-pcb）离线跑不了，由 `finish()` 从**初次检查**并入 verdict —— 取并集，避免在线模式下 DRC 失败被静默丢弃 |
| `version` 既是阻断项也需人工确认 | 两份内容不同的源工程是真实交付事故 → 阻断；同时工具无法决定保留哪份 → 提示人工确认（`manual` 列表） |
| 离线时跳过 export / order | 需要连接编辑器 |
| 复检视图是副本 | 产物在 `<out>/recheck-view/`，原目录不动 |

### generate（电路生成）

| 限制 | 说明 |
|---|---|
| 布局是栅格化，不是自动布线 | 保证不重叠、不越界，但不保证走线美观 |
| `apply` 需要连接编辑器 | `generate` 本身不接触 EDA |
| Source API 版本要求 | `sch_SourcePrimitiveWire` 实测 4.1.97 可用；更低版本未知 |
| 库搜索可能无结果 | `lib_Device.search` 返回空时会跳过该器件并记录原因 |
| 不做器件选型 | 只按 `lib` 字段搜索库，不校验电气参数 |

### diff（交付对比）

| 限制 | 说明 |
|---|---|
| BOM「换料」只认 MPN | 仅立创编号变算「换供应商」，单独统计为 `lcscOnly` |
| 无法对比 ZIP 内部 | `diffFiles` 不展开 ZIP，只比文件哈希 |
| 网表格式需可解析 | Protel2 或 JLCEDA JSON；其它格式降级为 `available:false` |

### cost（成本估算）

| 限制 | 说明 |
|---|---|
| **不是官方报价** | 区间估算，受 MOQ / 整盘包装 / 批量折扣影响 |
| 单价表是经验值 | 2026-12 采样；可用 `priceOverrides` 覆盖 |
| MPN 细化覆盖率有限 | 真实板 8/45 行命中细化，其余用类别粗估 |
| 板费不含特殊工艺 | 阻抗控制、厚铜、盲埋孔等未建模 |

### clearance（安全间距）

| 限制 | 说明 |
|---|---|
| 只覆盖 4 类间距 | 线宽 / 过孔 / 铺铜到板框 / 20H 内缩 |
| **未实现按电压分档的爬电距离** | 需要网络电压信息，网表里没有 |
| 线距用「最小线宽」近似 | 真实线距要算线段间距离，计算量大 |
| 铺铜到板框是设计区域边界 | 实际铜皮会按规则再内缩，所以只报「几乎贴边」 |

### silkscreen / island / three-w / stackup-quality（新增 4 项）

| 检查器 | 限制 | 说明 |
|---|---|---|
| `silkscreen` | 遮挡只给 info | 位号与相邻元件本体轮廓重叠是正常设计（丝印印在阻焊层、贴装前完成），官方 DRC 也不报 |
| `silkscreen` | 文字包围盒是估算 | 按 `origin` + `fontSize` + `angle` 保守估算，不含字形细节 |
| `island` | 不做完整连通性 | 用面积启发式 + 共享顶点连通分量，不判定「是否与网络相连」 |
| `island` | 极小残留不判 FAIL | 实测量产板有 0.079mm² 残留且 keepIsland=false，是嘉立创孤铜清除的残留 |
| `three-w` | 只判同层平行线对 | 斜线、不同层、投影不重叠、短平行段（<20mil）都跳过 |
| `three-w` | 高速网络靠命名识别 | 无网络电压/速率信息，按网络名正则判定，可能漏判自定义命名的高速信号 |
| `three-w` | 不阻断 | 3W 是设计建议（官方：普通信号 2W 即可） |
| `stackup-quality` | 层类型按内容推断 | 有走线=信号层、只有铺铜=平面；「走线+铺铜」归为带参考的信号层 |
| `stackup-quality` | 不阻断 | 叠层质量是设计建议 |
