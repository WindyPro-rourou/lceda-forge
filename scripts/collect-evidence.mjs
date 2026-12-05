// 采集赛事提交报告所需的全部真实证据（不虚构任何数字）
import { readFileSync, writeFileSync, existsSync, readdirSync, statSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'

const ROOT = 'F:/lceda-forge'
// **评审 LOW-5**：旧实现硬编码本机绝对路径（且该路径已不存在），他人无法复现证据采集。
// 用 process.execPath —— 谁跑就用谁的 node。
const NODE = process.execPath
const out = {}

function run(args, cwd = ROOT) {
  try { return execFileSync(NODE, args, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] }) } catch (e) { return (e.stdout ?? '') + (e.stderr ?? '') }
}

// 1) 测试
// **评审（第 12 轮）**：裸 `--test` 会自动发现 `scripts/quant-probe.mjs`（零断言的实验脚本），
// 让断言数虚高 → 文档每次自愈都写回错值，与 `npm test` 永久矛盾。
// **CI 教训（2026-12-05）**：`node --test test/*.test.mjs` 在 Node 20 **不支持 glob**
// （Node 21+ 才支持）→ CI 报 `Could not find '.../test/*.test.mjs'` → exit 1。
// → 统一走 scripts/run-tests.mjs（枚举文件后传显式列表，Node 18/20/22/24 都能跑）。
const testOut = run(['scripts/run-tests.mjs'])
out.tests = {
  total: Number(/tests (\d+)/.exec(testOut)?.[1] ?? 0),
  pass: Number(/pass (\d+)/.exec(testOut)?.[1] ?? 0),
  fail: Number(/fail (\d+)/.exec(testOut)?.[1] ?? 0),
  files: readdirSync(join(ROOT, 'test')).filter((f) => f.endsWith('.mjs')).length,
}

// 2) 检查项
const listOut = run(['src/cli.js', 'list'])
out.checks = listOut.split('\n').map((l) => l.trim()).filter((l) => /^\S+\s+.+\[(file|api)\]$/.test(l)).map((l) => {
  const m = /^(\S+)\s+(.+?)\s+\[(file|api)\]$/.exec(l)
  return { id: m[1], title: m[2], kind: m[3] }
})

// 3) 命令
const helpOut = run(['src/cli.js', 'help'])
out.commands = helpOut.split('\n').filter((l) => /^  [a-z]+\s{2,}/.test(l)).map((l) => l.trim().split(/\s{2,}/)[0])

// 4) 三套真实包端到端（离线）
const PKGS = [
  ['A', 'WORDO_4L_LOWCOST_FINAL_20261122'],
  ['B', 'USB_LIGHT_SENSOR_DELIVERY'],
  ['D', 'WORDO_最终交付_5套_20261204'],
]
out.packages = []
for (const [label, name] of PKGS) {
  const dir = `F:/GPT-goal/${name}`
  if (!existsSync(dir)) { out.packages.push({ label, name, missing: true }); continue }
  const txt = run(['src/cli.js', 'check', '--offline', '--dir', dir])
  const sum = /合计 (\d+) 项：通过 (\d+) · 失败 (\d+) · 跳过 (\d+) · 错误 (\d+)/.exec(txt)
  const rows = txt.split('\n').filter((l) => /^\s+[✔✘!–]\s/.test(l)).map((l) => {
    const m = /^\s+([✔✘!–])\s+(\S+(?:\s\S+)*?)\s{2,}(.*)$/.exec(l)
    return m ? { mark: m[1], title: m[2].trim(), summary: m[3].trim() } : null
  }).filter(Boolean)
  const fails = rows.filter((r) => r.mark === '✘')
  out.packages.push({
    label, name,
    total: Number(sum?.[1] ?? 0), pass: Number(sum?.[2] ?? 0), fail: Number(sum?.[3] ?? 0),
    skip: Number(sum?.[4] ?? 0), error: Number(sum?.[5] ?? 0),
    failures: fails.map((f) => ({ title: f.title, summary: f.summary })),
    passes: rows.filter((r) => r.mark === '✔').map((r) => ({ title: r.title, summary: r.summary })),
  })
}

// 5) pipeline 端到端（真实包 A）
{
  const dir = 'F:/GPT-goal/WORDO_4L_LOWCOST_FINAL_20261122'
  const txt = run(['src/cli.js', 'pipeline', '--offline', '--dir', dir, '--out', join(ROOT, 'research/submit-pipeline'), '--sets', '5'])
  const verdict = /结论：(可以提交制造|暂不可提交)/.exec(txt)?.[1] ?? '?'
  // **评审（第 11 轮）**：sync-doc-numbers 需要 blocking 来生成 §6 的「原因」行，
  // 而 evidence 原先只有 verdict + stages → 原因行永远生成不出来。
  const reason = /原因：(.+)/.exec(txt)?.[1]?.trim() ?? ''
  const blocking = /原因：还有 \d+ 个阻断项未清零：(.+)/.exec(txt)?.[1]?.split(/,\s*/).map((x) => x.trim()) ?? []
  const stages = txt.split('\n').filter((l) => /^\s+[✔✘–]\s/.test(l)).map((l) => {
    const m = /^\s+([✔✘–])\s+(.+?)\s{2,}(.*)$/.exec(l)
    return m ? { mark: m[1], stage: m[2].trim(), summary: m[3].trim() } : null
  }).filter(Boolean)
  out.pipeline = { verdict, stages, reason, blocking }
}

// 6) fix 闭环
{
  const dir = 'F:/GPT-goal/WORDO_4L_LOWCOST_FINAL_20261122'
  const txt = run(['src/cli.js', 'fix', '--dir', dir, '--out', join(ROOT, 'research/submit-fix')])
  const fixes = txt.split('\n').filter((l) => /^\s+✔\s/.test(l)).map((l) => l.trim())
  out.fix = { applied: fixes.length, lines: fixes }
}

// 7) diff（真实两包）
{
  const txt = run(['src/cli.js', 'diff', '--a', 'F:/GPT-goal/WORDO_4L_LOWCOST_FINAL_20261122', '--b', 'F:/GPT-goal/WORDO_最终交付_5套_20261204'])
  out.diff = {
    files: /文件：相同 (\d+) · 变化 (\d+) · 仅 \S+ (\d+) · 仅 \S+ (\d+)/.exec(txt)?.slice(1).map(Number) ?? [],
    drill: /钻孔：(\d+) → (\d+)/.exec(txt)?.slice(1).map(Number) ?? [],
    netlist: /网表：(\d+) → (\d+) 网络（\+(\d+) \/ -(\d+) \/ 改线 (\d+)）/.exec(txt)?.slice(1).map(Number) ?? [],
    bom: /BOM：(\d+) → (\d+) 位号（\+(\d+) \/ -(\d+) \/ 换料 (\d+) \/ 仅换立创编号 (\d+)）/.exec(txt)?.slice(1).map(Number) ?? [],
    risks: txt.split('\n').filter((l) => /\[(high|medium|low)\]/.test(l)).map((l) => l.trim()),
  }
}

// 8) cost
{
  const txt = run(['src/cli.js', 'cost', '--dir', 'F:/GPT-goal/WORDO_4L_LOWCOST_FINAL_20261122', '--sets', '5'])
  out.cost = {
    bom: /物料：¥([\d.]+) ~ ¥([\d.]+)/.exec(txt)?.slice(1).map(Number) ?? [],
    board: /板费：¥([\d.]+) ~ ¥([\d.]+)/.exec(txt)?.slice(1).map(Number) ?? [],
    smt: /贴片：¥([\d.]+) ~ ¥([\d.]+)/.exec(txt)?.slice(1).map(Number) ?? [],
    total: /合计：¥([\d.]+) ~ ¥([\d.]+)/.exec(txt)?.slice(1).map(Number) ?? [],
  }
}

// 9) demo
{
  const pass = run(['src/cli.js', 'check', '--demo'])
  const fail = run(['src/cli.js', 'check', '--demo', '--scenario', 'fail'])
  out.demo = {
    pass: /合计 (\d+) 项：通过 (\d+) · 失败 (\d+) · 跳过 (\d+)/.exec(pass)?.slice(1).map(Number) ?? [],
    passVerdict: /结论：(\S+)/.exec(pass)?.[1] ?? '?',
    failVerdict: /结论：(\S+)/.exec(fail)?.[1] ?? '?',
    failDetails: fail.split('\n').filter((l) => /^\s+×\s/.test(l)).map((l) => l.trim()),
  }
}

// 10) 代码规模
function walk(dir) {
  let files = 0
  let bytes = 0
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name)
    if (e.isDirectory()) { const r = walk(p); files += r.files; bytes += r.bytes } else if (/\.(js|mjs)$/.test(e.name)) { files += 1; bytes += statSync(p).size }
  }
  return { files, bytes }
}
out.size = { src: walk(join(ROOT, 'src')), test: walk(join(ROOT, 'test')) }

// 11) 文档
out.docs = ['README.md', 'skill/SKILL.md', 'docs/VALIDATION.md', 'docs/KNOWN-LIMITS.md', 'docs/WIKI-INDEX.md', 'docs/VIDEO-SCRIPT.md', 'docs/COMPATIBILITY.md']
  .map((f) => ({ file: f, exists: existsSync(join(ROOT, f)), kb: existsSync(join(ROOT, f)) ? Math.round(statSync(join(ROOT, f)).size / 1024 * 10) / 10 : 0 }))

writeFileSync(join(ROOT, 'docs/evidence/submit-evidence.json'), JSON.stringify(out, null, 2), 'utf8')
console.log('✔ 证据已采集 → docs/evidence/submit-evidence.json')
console.log('  测试:', out.tests.total, '断言 /', out.tests.files, '文件 / fail', out.tests.fail)
console.log('  检查项:', out.checks.length, '| 命令:', out.commands.length)
console.log('  真实包:', out.packages.map((p) => `${p.label}:${p.pass}/${p.total}`).join(' '))
console.log('  pipeline:', out.pipeline.verdict)
console.log('  fix 生效:', out.fix.applied)
console.log('  src', out.size.src.files, '文件', Math.round(out.size.src.bytes / 1024), 'KB')
