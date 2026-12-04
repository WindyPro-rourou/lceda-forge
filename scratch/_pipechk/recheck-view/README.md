# WORDO_4L 星火计划最终版

> 本板是 **WORDO 通用多模式终端** 的最终硬件平台：工作 / 学习 / 桌搭 / 游戏四模式，单词机只是学习模式里的一个方向。软件方案见 `WORDO_系统架构与应用框架_v2.md`（v2.1 内容）与 `WORDO_模式与界面规格_v1.md`（v1.1 内容）。

日期：2026-11-22  
板子：WORDO_4L_LOWCOST_FINAL_20261122  
尺寸：100 × 100 mm，4 层，1.6 mm  
设计位号：102 个；实际贴装：101 件（R4 DNP）  
Top 15 / Bottom 86；72 个网络；111 个过孔；4 块铺铜

## 文件

- `WORDO_4L_LOWCOST_Gerber.zip`：Gerber + 钻孔文件
- `WORDO_4L_LOWCOST_BOM.xlsx`：最终 BOM，101 颗贴装
- `WORDO_4L_LOWCOST_PnP.xlsx`：贴片坐标，已排除 R4 DNP
- `WORDO_4L_LOWCOST_PCB_PDF.pdf`：PCB 预览 PDF
- `WORDO_4L_LOWCOST_PCB.png`：PCB 预览图
- `WORDO_4L_LOWCOST_PCBInfo.txt`：板参数
- `WORDO_4L_LOWCOST_Netlist.net`：Protel 网表
- `DRC_FINAL_20261122.json`：DRC 结果
- `source/`：EasyEDA Pro 工程源文件与 `.epcb2`

## 最终 DRC

- 连接错误：**0**
- 间距错误：**0**
- 网表错误：**0**
- EDA DRC 分组：**0**

## 6.5W 关键修复

- **U11 TPS2553DBVR（C55266）** 串联输入限流，Top 面
- **R27 = 62 kΩ（C17783）**
- **R25 = 28.7 kΩ（C17595）** + Q2 切到约 1.31 A 快充档
- **R51 = 100 kΩ（C149504）**
- **R2 = 330 Ω（C17630）**
- **R1 = 430 Ω（C42000）**
- **R50 = 100 kΩ（C149504）**
- U12 FSUSB42 默认 SEL=0 直通 ESP32 USB，空白机可直接枚举烧录
- BQ25606 的 D+/D− 两脚 NC，避免 DCP 自动 2.4 A
- **R3 = 10 kΩ（C17414）**，**R4 DNP**
- NPTH/孔到走线按 **0.20 mm** 验收

## 备注

- PDF 为当前 PCB 高分辨率预览版；该 EasyEDA 版本原生 PDF 导出对当前复杂板会卡死。
- 首板仍需实测：U11 限流点、CC/DCP 判档、空白 ESP32 USB 烧录、BQ/TPS 温升、NTC 与电芯温差。
