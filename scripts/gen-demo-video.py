#!/usr/bin/env python3
"""生成演示视频（无 ffmpeg 环境，用 PyAV 编码 H.264 MP4）。

不干扰用户桌面：纯离屏渲染 —— 把真实命令输出画成终端帧，逐帧编码。
所有命令输出由 Node 侧实跑采集（见 scripts/gen-video-commands.mjs），本脚本只负责渲染。
"""
import json
import subprocess
import sys
from pathlib import Path

import av
import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = Path("F:/lceda-forge")
OUT = ROOT / "docs" / "demo.mp4"
W, H, FPS = 1920, 1080, 30
MAX_LINES = 20  # 终端可见行数（超出则滚动显示最后 N 行，保证结论可见）

# 配色（深色终端风格）
BG = (13, 17, 23)
FG = (201, 209, 217)
DIM = (110, 118, 129)
GREEN = (63, 185, 80)
RED = (248, 81, 73)
YELLOW = (210, 153, 34)
BLUE = (88, 166, 255)
CYAN = (57, 197, 207)
BANNER = (22, 27, 34)


def find_font(size, bold=False):
    """找可用的等宽字体（含中文 + 符号 ✔✘）。"""
    candidates = [
        "C:/Windows/Fonts/msyhbd.ttc" if bold else "C:/Windows/Fonts/msyh.ttc",
        "C:/Windows/Fonts/msyh.ttc",
        "C:/Windows/Fonts/simhei.ttf",
        "C:/Windows/Fonts/consola.ttf",
    ]
    for c in candidates:
        if Path(c).exists():
            try:
                return ImageFont.truetype(c, size)
            except Exception:
                continue
    return ImageFont.load_default()


# 符号替换表：msyh 不含 ✔✘– 的字形，用等价 ASCII 符号避免显示成方框
SYMBOL_MAP = str.maketrans({
    "✔": "√",   # ✔ → √（msyh 有）
    "✘": "×",   # ✘ → ×
    "–": "-",   # – → -
    "⚠": "!",   # ⚠ → !
    "·": "·",
})


def safe(text):
    """把字体缺字形的符号换成等价符号。"""
    return str(text).translate(SYMBOL_MAP)


FONT = find_font(26)
FONT_SM = find_font(20)
FONT_TITLE = find_font(44, bold=True)


def colorize(line):
    """按内容给终端行上色。"""
    s = line.strip()
    if s.startswith("✔") or "通过 ✔" in s or "方案就绪" in s:
        return GREEN
    if s.startswith("✘") or "不通过" in s or "暂不可提交" in s or "失败" in s:
        return RED
    if s.startswith("–") or s.startswith("⚠") or "跳过" in s:
        return YELLOW
    if s.startswith("×"):
        return RED
    if s.startswith("  结论") or s.startswith("  原因") or s.startswith("  合计"):
        return CYAN
    if s.startswith("───"):
        return DIM
    return FG


class Renderer:
    def __init__(self):
        self.stream = None
        self.container = None
        self.frame_count = 0

    def open(self, path):
        self.container = av.open(str(path), mode="w")
        self.stream = self.container.add_stream("libx264", rate=FPS)
        self.stream.width = W
        self.stream.height = H
        self.stream.pix_fmt = "yuv420p"
        self.stream.options = {"crf": "26", "preset": "slow"}

    def write(self, img):
        arr = np.asarray(img.convert("RGB"), dtype=np.uint8)
        frame = av.VideoFrame.from_ndarray(arr, format="rgb24")
        for packet in self.stream.encode(frame):
            self.container.mux(packet)
        self.frame_count += 1

    def close(self):
        for packet in self.stream.encode():
            self.container.mux(packet)
        self.container.close()


def blank_frame(title, subtitle):
    """标题卡。"""
    img = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(img)
    d.rectangle([0, 0, W, 120], fill=BANNER)
    d.text((60, 34), safe(title), font=FONT_TITLE, fill=FG)
    if subtitle:
        d.text((60, 150), safe(subtitle), font=FONT, fill=DIM)
    return img


def terminal_frame(lines, cmd, subtitle="", progress=None):
    """终端帧：顶部命令行 + 输出行 + 底部字幕。"""
    img = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(img)

    # 顶部标题栏
    d.rectangle([0, 0, W, 64], fill=BANNER)
    for i, c in enumerate([(255, 95, 86), (255, 189, 46), (39, 201, 63)]):
        d.ellipse([28 + i * 30, 22, 48 + i * 30, 42], fill=c)
    d.text((130, 18), "lceda-forge — 演示", font=FONT_SM, fill=DIM)

    # 命令行
    y = 96
    d.text((60, y), "$ ", font=FONT, fill=GREEN)
    d.text((60 + d.textlength("$ ", font=FONT), y), safe(cmd), font=FONT, fill=BLUE)
    y += 56

    # 输出行：只显示最后 N 行（终端滚动效果），保证关键结论可见
    visible = lines[-MAX_LINES:] if len(lines) > MAX_LINES else lines
    for line in visible:
        d.text((60, y), safe(line), font=FONT, fill=colorize(line))
        y += 38
        if y > H - 190:
            break

    # 底部字幕条
    if subtitle:
        d.rectangle([0, H - 130, W, H], fill=BANNER)
        d.text((60, H - 96), safe(subtitle), font=FONT, fill=FG)

    # 进度条
    if progress is not None:
        d.rectangle([0, H - 6, int(W * progress), H], fill=CYAN)

    return img


def run_cmd(args):
    """实跑命令，返回输出行。"""
    node = "F:/dsh-admited/data/dsh-home/dsh-runtimes/dsh-primary-runtime/dependencies/node/bin/node.exe"
    try:
        out = subprocess.run(
            [node] + args, cwd=str(ROOT), capture_output=True, text=True,
            timeout=300, encoding="utf-8", errors="replace",
        )
        text = (out.stdout or "") + (out.stderr or "")
    except Exception as e:
        text = f"命令失败: {e}"
    lines = [l.rstrip() for l in text.split("\n") if l.strip()]
    return lines


def main():
    shots_file = ROOT / "scratch" / "video-shots.json"
    if not shots_file.exists():
        print("✘ 缺 scratch/video-shots.json（由 scripts/gen-video-commands.mjs 生成）")
        sys.exit(1)
    shots = json.loads(shots_file.read_text(encoding="utf-8"))

    r = Renderer()
    r.open(OUT)
    print(f"编码 {W}x{H}@{FPS} → {OUT}")

    total = len(shots)
    for idx, shot in enumerate(shots, 1):
        title = shot["title"]
        cmd = shot["cmd"]
        subtitle = shot.get("subtitle", "")
        duration = shot.get("duration", 8)

        # 1) 标题卡（1.5s）
        for _ in range(int(1.5 * FPS)):
            r.write(blank_frame(title, shot.get("desc", "")))

        # 2) 实跑命令拿真实输出
        lines = shot.get("lines")
        if lines is None:
            lines = run_cmd(shot["args"])
        # tail：只保留末尾 N 行（如 node --test 的 555 行只需汇总）
        tail = shot.get("tail")
        if tail:
            lines = lines[-tail:]
        print(f"  镜头 {idx}/{total}: {cmd} → {len(lines)} 行")

        # 3) 逐行显示（终端滚动效果：超出 MAX_LINES 时窗口上滚）
        n = len(lines)
        per_line = max(1, int((duration - 1.5) * FPS / max(n, 1)))
        for i in range(1, n + 1):
            shown = lines[:i]
            for _ in range(per_line):
                r.write(terminal_frame(shown, cmd, subtitle, progress=(idx - 1 + i / max(n, 1)) / total))

        # 4) 定格（1s）
        for _ in range(FPS):
            r.write(terminal_frame(lines, cmd, subtitle, progress=idx / total))

    # 结尾卡（3s）
    for _ in range(3 * FPS):
        img = blank_frame(
            "lceda-forge",
            "github.com/WindyPro-rourou/lceda-forge  ·  #嘉立创EDA AI生态热身赛",
        )
        r.write(img)

    r.close()
    size_mb = OUT.stat().st_size / 1024 / 1024
    print(f"✔ 已生成 {OUT}（{r.frame_count} 帧 / {r.frame_count / FPS:.1f}s / {size_mb:.2f}MB）")


if __name__ == "__main__":
    main()
