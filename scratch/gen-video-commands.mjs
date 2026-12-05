// 生成演示视频的命令序列素材：实跑每条命令，把真实输出填进 docs/VIDEO-COMMANDS.md
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const ROOT = 'F:/lceda-forge'
const NODE = process.execPath

function run(args, cwd = ROOT) {
  try {
    return execFileSync(NODE, args, { cwd, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, timeout: 300000, stdio: ['ignore', 'pipe', 'pipe'] })
  } catch (e) {
    return (e.stdout ?? '') + (e.stderr ?? '')
  }
}

/** 截取输出的关键部分（去掉 ANSI、去掉空行、限长）。 */
function trim(out, maxLines = 22) {
  const lines = String(out)
    .replace(/\x1b\[[0-9;]*m/g, '')
    .split('\n')
    .map((l) => l.replace(/\s+$/, ''))
    .filter((l) => l.trim() !== '')
  if (lines.length <= maxLines) return lines.join('\n')
  // 保留开头 4 行 + 结尾 maxLines-4 行（结论在最后）
  return [...lines.slice(0, 4), '  …（中间省略）…', ...lines.slice(-(maxLines - 4))].join('\n')
}

const tmp = mkdtempSync(join(tmpdir(), 'lceda-video-'))

// 真实交付包（用真实包 A 的 drill-dedup / connectivity / courtyard）
const REAL = 'F:/GPT-goal/WORDO_4L_LOWCOST_FINAL_20261122'
const hasReal = existsSync(REAL)

const shots = [
  { id: 1, args: ['src/cli.js', 'check', '--demo', '--scenario', 'fail'], maxLines: 20 },
  { id: 2, args: ['src/cli.js', 'check', '--demo'], maxLines: 16 },
  { id: 3, args: hasReal
    ? ['src/cli.js', 'check', '--offline', '--only', 'connectivity,courtyard,drill-dedup', '--dir', REAL]
    : ['src/cli.js', 'check', '--offline', '--only', 'drill-dedup', '--dir', 'test-fixtures/drill-duplicate'],
    maxLines: 20 },
  { id: 4, args: hasReal
    ? ['src/cli.js', 'pipeline', '--offline', '--dir', REAL, '--out', join(tmp, 'pl'), '--sets', '5']
    : ['src/cli.js', 'pipeline', '--offline', '--dir', 'test-fixtures/drill-duplicate', '--out', join(tmp, 'pl'), '--sets', '5'],
    maxLines: 20 },
  { id: 5, args: hasReal
    ? ['src/cli.js', 'cost', '--dir', REAL, '--sets', '5']
    : ['src/cli.js', 'check', '--demo'],
    maxLines: 18 },
  { id: 6, args: ['src/cli.js', 'generate', '--spec', 'examples/led.json', '--out', join(tmp, 'gen')], maxLines: 18 },
  { id: 8, args: ['--test'], maxLines: 14 },
]

let md = readFileSync(`${ROOT}/docs/VIDEO-COMMANDS.md`, 'utf8')
let filled = 0
for (const s of shots) {
  const out = run(s.args)
  const block = trim(out, s.maxLines)
  const marker = `<<<SHOT:${s.id}>>>`
  if (md.includes(marker)) {
    md = md.replace(marker, block)
    filled += 1
    console.log(`  ✔ 镜头 ${s.id}: ${s.args.slice(1, 4).join(' ')} → ${block.split('\n').length} 行`)
  } else {
    console.log(`  — 镜头 ${s.id}: 无占位符`)
  }
}
writeFileSync(`${ROOT}/docs/VIDEO-COMMANDS.md`, md, 'utf8')
console.log(`\n✔ 填充 ${filled} 个镜头的真实输出`)
console.log(`  真实包: ${hasReal ? REAL : '（无，用 test-fixtures 替代）'}`)

rmSync(tmp, { recursive: true, force: true })
