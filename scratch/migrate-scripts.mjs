// 活脚本从 scratch/ 迁到 scripts/（成为正式工具），并更新所有引用
import { readFileSync, writeFileSync, existsSync, renameSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = 'F:/lceda-forge'
const log = []
let missed = 0

// 1) 移动 4 个活文件
const MOVES = [
  ['scratch/collect-evidence.mjs', 'scripts/collect-evidence.mjs'],
  ['scratch/gen-subtitles.mjs', 'scripts/gen-subtitles.mjs'],
  ['scratch/gen-video-commands.mjs', 'scripts/gen-video-commands.mjs'],
  ['scratch/quant-probe.mjs', 'scripts/quant-probe.mjs'],
]
for (const [from, to] of MOVES) {
  const fp = join(ROOT, from)
  const tp = join(ROOT, to)
  if (!existsSync(fp)) { log.push(`✘ 缺 ${from}`); missed += 1; continue }
  if (existsSync(tp)) { log.push(`— ${to} 已存在`); continue }
  renameSync(fp, tp)
  log.push(`✔ ${from} → ${to}`)
}

// 2) 更新引用（scratch/xxx.mjs → scripts/xxx.mjs）
const REFS = [
  'package.json',
  'README.md',
  'skill/SKILL.md',
  ...readdirSync(join(ROOT, 'docs')).filter((f) => f.endsWith('.md')).map((f) => `docs/${f}`),
  ...readdirSync(join(ROOT, 'scripts')).filter((f) => f.endsWith('.mjs')).map((f) => `scripts/${f}`),
]
const NAMES = ['collect-evidence', 'gen-subtitles', 'gen-video-commands', 'quant-probe', 'test-quant']
for (const f of REFS) {
  const p = join(ROOT, f)
  if (!existsSync(p)) continue
  let s = readFileSync(p, 'utf8')
  const before = s
  for (const n of NAMES) s = s.split(`scratch/${n}.mjs`).join(`scripts/${n}.mjs`)
  if (s !== before) { writeFileSync(p, s, 'utf8'); log.push(`✔ 引用更新: ${f}`) }
}

// 3) .gitignore 加 scratch/
{
  const p = join(ROOT, '.gitignore')
  let s = readFileSync(p, 'utf8')
  if (!s.includes('scratch/')) {
    s += '\n  # 一次性脚本与历史草稿（评审指出：含本机路径与旧标签，不应公开）\nscratch/\n'
    writeFileSync(p, s, 'utf8')
    log.push('✔ .gitignore 加 scratch/')
  } else {
    log.push('— .gitignore 已有 scratch/')
  }
}

console.log(log.join('\n'))
console.log(`\n未命中: ${missed} 处`)
if (missed > 0) process.exitCode = 1
