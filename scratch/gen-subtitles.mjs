// 生成演示视频的 SRT 字幕文件（可直接导入 OBS / 剪映 / 其它录屏工具）
import { writeFileSync } from 'node:fs'

const ROOT = 'F:/lceda-forge'

/** 秒 → SRT 时间戳 */
function ts(sec) {
  const h = String(Math.floor(sec / 3600)).padStart(2, '0')
  const m = String(Math.floor((sec % 3600) / 60)).padStart(2, '0')
  const s = String(Math.floor(sec % 60)).padStart(2, '0')
  const ms = String(Math.round((sec % 1) * 1000)).padStart(3, '0')
  return `${h}:${m}:${s},${ms}`
}

const CUES = [
  { from: 0, to: 25, text: 'PCB 设计最怕的不是画不出来，而是画完了不知道能不能打样' },
  { from: 25, to: 55, text: 'lceda-forge：25 项自动校验 · 纯 Node.js · 零依赖 · 可进 CI' },
  { from: 55, to: 95, text: '官方 DRC 查不出来的三类：焊盘级物理连通性 / 元件本体重叠 / 重复钻孔' },
  { from: 95, to: 135, text: 'check → fix → recheck → export → cart → order，给出可提交性判定' },
  { from: 135, to: 170, text: '五层对比 · 风险分级 · 成本区间' },
  { from: 170, to: 200, text: '电路描述 → 自动布局 → 官方 API 代码（不让模型直接吐坐标）' },
  { from: 200, to: 230, text: '报告四种格式：JSON / Markdown / JUnit / 单文件 HTML' },
  { from: 230, to: 250, text: '全部开源 · MIT 许可 · 欢迎复现' },
  { from: 250, to: 254, text: '#嘉立创EDA CLI API AI硬件开发工具生态热身赛' },
]

const srt = CUES.map((c, i) => `${i + 1}\n${ts(c.from)} --> ${ts(c.to)}\n${c.text}\n`).join('\n')
writeFileSync(`${ROOT}/docs/VIDEO-SUBTITLES.srt`, srt, 'utf8')
console.log(`✔ 生成 ${CUES.length} 条字幕 → docs/VIDEO-SUBTITLES.srt`)
console.log(`  总时长: ${Math.max(...CUES.map((c) => c.to))} 秒`)
console.log('\n前 3 条预览:')
console.log(srt.split('\n').slice(0, 12).join('\n'))
