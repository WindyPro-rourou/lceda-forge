# 演示视频脚本（实际 69.7s）

> 目标：让评委在 4 分钟内看懂「这是什么 / 解决什么真问题 / 怎么用 / 怎么复现」。
>
> ## ✅ 视频已生成：[demo.mp4](demo.mp4)（1920×1080 / 30fps / 69.7s / 2.76MB）
>
> **无需 OBS 手工录制** —— 视频由脚本**离屏渲染**（不干扰桌面），
> 所有终端输出是 `scripts/gen-video-shots.mjs` **实跑命令**的真实结果。
>
> 重新生成：
> ```bash
> npm run video:shots     # 生成镜头配置（6 个镜头的命令 + 字幕）
> npm run video:render    # 渲染 MP4（Python + PyAV，无需 ffmpeg）
> ```
>
> 渲染脚本 `scripts/gen-demo-video.py`：
> - 用 PyAV 编码 H.264（环境无 ffmpeg）
> - 逐行显示真实输出（终端滚动效果）+ 底部字幕 + 进度条
> - 符号替换：msyh 字体缺 ✔✘ 字形 → 替换为 √ ×（避免显示方框）
>
> **视频简介必须包含（双标签）**：`#嘉立创EDA AI生态热身赛` + `#嘉立创EDA CLI API AI硬件开发工具生态热身赛`
> （视频结尾卡已含两个标签）
> 建议简介文案：`lceda-forge —— 嘉立创 EDA 工程锻造厂：检查→修复→生成→导出→成本→下单 一条龙。25 项校验 / 547 个断言 / 7 类真实缺陷命中。 #嘉立创EDA AI生态热身赛 #嘉立创EDA CLI API AI硬件开发工具生态热身赛`
>
> **配套素材**：
> - [VIDEO-COMMANDS.md](VIDEO-COMMANDS.md) —— 8 个镜头的**可复现命令 + 真实输出**（脚本实跑截取）
> - [VIDEO-SUBTITLES.srt](VIDEO-SUBTITLES.srt) —— SRT 字幕（可直接导入 OBS / 剪映）
> - [demo.mp4](demo.mp4) —— **已渲染的演示视频**

## 拍摄前准备（若要手工重录）

```bash
git clone https://github.com/WindyPro-rourou/lceda-forge.git
cd lceda-forge
node --test                                   # 确认 533 断言全绿
node src/cli.js check --demo                  # 预跑一遍
```

窗口布局建议：
- 左：终端（宽 62%）
- 右：浏览器打开 `report.html`（
node src/cli.js check --demo --html report.html` 生成）

---

## 分镜脚本

### 00:00–00:25 ｜ 痛点开场

**画面**：终端执行

```bash
node src/cli.js check --demo --scenario fail
```

**旁白**：
> 「PCB 设计最怕的不是画不出来，而是**画完了不知道能不能打样**。
> 这块板 DRC 报 2 条、网表缺 1 个网络、BOM 缺立创编号——任何一条，板厂都会退单。」

**字幕**：`DRC / 网表 / BOM / 尺寸 —— 四个口径，靠人眼核对`

---

### 00:25–00:55 ｜ 是什么 + 一条命令

**画面**：

```bash
node src/cli.js check --demo
```

**旁白**：
> 「lceda-forge 把这些口径做成 **25 项自动校验**，一条命令跑完。
> 不装 EDA 也能跑——纯文件解析，零运行时依赖，可以直接进 CI。」

**字幕**：`25 项校验 · 纯 Node.js · 零依赖 · 可进 CI`

---

### 00:55–01:35 ｜ 真实缺陷：DRC 查不出来的那一类

**画面**：

```bash
node src/cli.js check --offline --only connectivity --dir ./real-delivery
node src/cli.js check --offline --only courtyard --dir ./real-delivery
node src/cli.js check --offline --only drill-dedup --dir ./real-delivery
```

**旁白**：
> 「最重要的三项，是**官方 DRC 查不出来**的：
> 第一，**焊盘级物理连通性**——DRC 的 Connection 只比对网表，不查焊盘有没有真连上铜，
> 我们用并查集把焊盘、过孔、走线、铺铜统一建模。
> 第二，**元件本体重叠**——AI 画板最常见的投诉。
> 第三，**重复钻孔**——两个钻孔文件有 111 个相同坐标，板厂会钻两遍。」

**字幕**：`DRC 全零 ≠ 能打样`

---

### 01:35–02:15 ｜ 从「发现问题」到「解决问题」

**画面**：

```bash
node src/cli.js pipeline --offline --dir ./real-delivery --out ./out --sets 5
```

**旁白**：
> 「查出问题只是第一步。`pipeline` 一条命令做六件事：
> 检查 → 自动修复 → **修复后复检** → 导出 → 购物车 → 下单链接，
> 最后给出**能不能提交制造**的判定。
> 修复遵循三条铁律：永不原地破坏、先看后做、只修能确定修对的。」

**字幕**：`check → fix → recheck → export → cart → order`

---

### 02:15–02:50 ｜ 改板对比 + 成本

**画面**：

```bash
node src/cli.js diff --a ./delivery-1122 --b ./delivery-1204
node src/cli.js cost --dir ./delivery-1204 --sets 5
```

**旁白**：
> 「改板后不知道改了什么？`diff` 做五层对比并给风险分级。
> 关键区分：**「换料」只认 MPN 变了**——只换立创编号是换供应商，不是换料。
> 下单前想估个价？`cost` 按 MPN 细化给出物料、板费、贴片费区间。」

**字幕**：`五层对比 · 风险分级 · 成本区间`

---

### 02:50–03:20 ｜ 电路生成

**画面**：

```bash
node src/cli.js generate --spec examples/led.json --out ./generated
```

**旁白**：
> 「画板这一环我们也做了确定性管道：
> 电路描述 → 自动布局（带碰撞检测、器件多时自动缩放）→ 官方 API 代码。
> 不用模型直接吐坐标——那会导致元件重叠、导线不落盘。」

**字幕**：`IR → 布局 → 官方 API 代码`

---

### 03:20–03:50 ｜ 报告与复现

**画面**：浏览器打开 `report.html`

**旁白**：
> 「报告有四种格式：JSON、Markdown、JUnit、**单文件 HTML**。
> HTML 无外链、无 JS、可直接邮件发送或作为 CI 产物存档。」

**字幕**：`JSON / Markdown / JUnit / HTML`

---

### 03:50–04:10 ｜ 收尾

**画面**：

```bash
node --test
# 实际输出以录制时为准（数字会随开发变化）
# 录制前先跑一遍，把真实输出抄到这里，不要凭记忆写
```

> ⚠️ **录制提示**：这段终端输出必须**录制时真实运行**得到，不要提前写死。
> 提交前用 `npm run sync:docs` 同步文档数字，或直接念屏幕上的实际数字。

**旁白**：
> 「547 个断言、47 个测试案例、3 个真实交付包验证、7 类真实缺陷命中。
> 全部代码开源，MIT 许可，欢迎复现。」

**字幕**：`#嘉立创EDA AI生态热身赛（活动页正文） / #嘉立创EDA CLI API AI硬件开发工具生态热身赛（灵感库参赛速查）`

---

## 录制检查清单

- [ ] 终端字号 ≥18pt，1080p
- [ ] 每条命令执行前清屏（`clear` / `cls`）
- [ ] 真实交付包目录名脱敏（不要露出客户名）
- [ ] 视频简介含 `#嘉立创EDA AI生态热身赛（活动页正文） / #嘉立创EDA CLI API AI硬件开发工具生态热身赛（灵感库参赛速查）`
- [ ] 结尾定格 3 秒在仓库地址
- [ ] 旁白音量正常，字幕不遮挡命令输出

## 备用镜头（时间不够时删）

- 
node src/cli.js list` —— 展示 25 项检查清单
- 
node src/cli.js doctor` —— 展示三档自动连接
- 打开 `docs/VALIDATION.md` —— 7 类真实缺陷对照表
