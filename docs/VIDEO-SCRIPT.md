# 演示视频脚本（约 3 分钟）

> 目标：让评委在 3 分钟内看懂「这是什么 / 解决什么真问题 / 怎么用 / 怎么复现」。
> 录制方式：OBS / Windows 录屏，1080p，命令窗口字号 ≥18pt。
> 视频简介必须包含：`#嘉立创EDA AI生态热身赛`

## 拍摄前准备（5 分钟）

```bash
git clone https://github.com/WindyPro-rourou/lceda-forge.git
cd lceda-forge
node src/cli.js check --demo                 # 预跑一遍，确保全绿
```

窗口布局建议：
- 左：终端（宽 60%）
- 右：`README.md` 的「目标验收表」截图（可选）

---

## 分镜脚本

### 00:00–00:20 ｜ 痛点开场（无旁白字幕即可）

**画面**：终端依次执行：

```bash
node src/cli.js check --demo --scenario fail
```

**旁白**：
> 「PCB 设计最怕的不是画不出来，而是**画完了不知道能不能打样**。
> 这块板 DRC 报 2 条、网表缺 1 个网络、BOM 里 C1 没有立创编号——任何一条，板厂都会退单。」

**字幕**：`DRC / 网表 / BOM / 尺寸 —— 四个口径，靠人眼核对`

---

### 00:20–00:50 ｜ 是什么 + 一条命令

**画面**：

```bash
node src/cli.js check --demo
```

输出 8 项检查全绿。

**旁白**：
> 「lceda-forge 把「AI 画板」升级成「可验收的工程」。
> 一条命令跑 8 项检查：DRC 是否归零、原理图和 PCB 网表是否一致、BOM 每颗料有没有立创编号、叠层和板框尺寸、钻孔文件会不会重复钻孔、交付包缺不缺件、Gerber 板框和 PCBInfo 对不对得上、最小线宽和钻孔是否低于嘉立创工艺能力。」

**字幕**：`8 项检查 · 零依赖 · 离线可跑`

---

### 00:50–01:30 ｜ 真实事故：重复钻孔（最有说服力）

**画面**：打开 `test-fixtures/drill-duplicate/`（两个 .DRL 文件），执行：

```bash
node src/cli.js check --offline --only drill-dedup --dir test-fixtures/drill-duplicate
```

输出：
```
✘ 钻孔文件去重（防重复钻孔）  1 对钻孔文件存在坐标重叠
    × Drill_PTH_Through.DRL 与 Drill_PTH_Through_Via.DRL 有 2 个相同坐标（会重复钻孔）
```

**旁白**：
> 「这是我们做真实项目时踩到的坑：Gerber 里同时有『PTH 全孔』和『Via 单独文件』，
> 但 PTH 文件里**已经包含过孔**，Via 文件又列了一遍。板厂按两个文件都钻，同一位置钻两次。
> 我们三个交付包全部中招——最严重的一块重复了 279 个孔。
> 现在这条检查会在 CI 里直接拦住它。」

**字幕**：`真实事故：3 个交付包全部重复钻孔`

---

### 01:30–02:10 ｜ 真实事故：尺寸三套口径

**画面**：

```bash
node src/cli.js check --offline --only gerber-geom --dir test-fixtures/gerber-mismatch
```

输出：
```
✘ Gerber 板框尺寸 vs PCBInfo   1 项尺寸/层数问题
    × 板框 59.995×40.005mm 与 PCBInfo 声明 57.44×39.75mm 不一致（差 2.55/0.26mm）
```

**旁白**：
> 「GKO 板框层量出来 59.995×40.005，PCBInfo 写 57.44×39.75，README 又写 60×40。
> 三套口径，差 2.55 毫米——外壳装不进去。
> 这条检查以 GKO 为唯一真值，和 PCBInfo 自动比对，超 0.1mm 直接失败。」

**字幕**：`以 GKO 为唯一真值`

---

### 02:10–02:40 ｜ 接真实工程 + CI

**画面**（需已装嘉立创 EDA 客户端 v4.1.70+）：

```bash
node src/cli.js doctor
# ✔ 已连接：mcp · 4.1.97 · :49630

node src/cli.js check --dir "C:/Users/me/Documents/LCEDA-Pro/projects/MyBoard" --md report.md --junit report.xml
node src/cli.js export --out dist
```

**旁白**：
> 「接真实工程只要一条 `doctor` 确认连接——桌面客户端走内置 MCP 常驻服务，单次 60 毫秒；
> 没装客户端会自动回退到网页版官方桥。
> 检查结果可以直接输出 Markdown 和 JUnit，接进 GitHub Actions：**
> 改坏一个焊盘，PR 就变红；修好，变绿。**

**字幕**：`MCP 65ms · CLI 3s · 网页桥 300ms 自动择优`

---

### 02:40–03:00 ｜ 结尾 + 复现

**画面**：README 的「目标验收表」+ 仓库地址。

**旁白**：
> 「全部代码开源、零运行时依赖、44 个测试断言。
> 仓库里 5 个可运行案例，`git clone` 后 30 秒就能复现。
> lceda-forge —— 让 PCB 也能像软件一样做 CI。」

**字幕**：`github.com/WindyPro-rourou/lceda-forge`
`#嘉立创EDA AI生态热身赛`

---

## 旁白全文（可直接配音）

> PCB 设计最怕的不是画不出来，而是画完了不知道能不能打样。这块板 DRC 报 2 条、网表缺 1 个网络、BOM 里 C1 没有立创编号——任何一条，板厂都会退单。
>
> lceda-forge 把「AI 画板」升级成「可验收的工程」。一条命令跑 8 项检查：DRC 是否归零、原理图和 PCB 网表是否一致、BOM 每颗料有没有立创编号、叠层和板框尺寸、钻孔文件会不会重复钻孔、交付包缺不缺件、Gerber 板框和 PCBInfo 对不对得上、最小线宽和钻孔是否低于工艺能力。
>
> 这是我们做真实项目时踩到的坑：Gerber 里同时有 PTH 全孔和 Via 单独文件，但 PTH 文件里已经包含过孔，Via 文件又列了一遍。板厂按两个文件都钻，同一位置钻两次。我们三个交付包全部中招，最严重的一块重复了 279 个孔。现在这条检查会在 CI 里直接拦住它。
>
> 还有尺寸：GKO 板框层量出来 59.995×40.005，PCBInfo 写 57.44×39.75，README 又写 60×40。三套口径，差 2.55 毫米，外壳装不进去。这条检查以 GKO 为唯一真值，和 PCBInfo 自动比对。
>
> 接真实工程只要一条 doctor 确认连接——桌面客户端走内置 MCP 常驻服务，单次 60 毫秒；没装客户端自动回退网页版官方桥。检查结果可以输出 Markdown 和 JUnit，接进 GitHub Actions：改坏一个焊盘 PR 就变红，修好就变绿。
>
> 全部代码开源、零运行时依赖、44 个测试断言，clone 后 30 秒复现。lceda-forge，让 PCB 也能像软件一样做 CI。

## 录制检查清单

- [ ] 终端字号 ≥18pt，深色主题
- [ ] `check --demo` 与 `--scenario fail` 两次输出都完整可见
- [ ] drill-duplicate / gerber-mismatch 两段真实数据出现
- [ ] 视频简介含 `#嘉立创EDA AI生态热身赛`
- [ ] 上传后确认「评审期间可正常查看」（不要设私密）
