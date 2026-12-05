// 自动同步所有文档里的规模数字（避免手写漂移 —— 评审指出这是最普遍的问题）
import { readFileSync, writeFileSync, readdirSync, existsSync, statSync } from 'node:fs'
import { execFileSync } from 'node:child_process'

const ROOT = 'F:/lceda-forge'
const NODE = process.execPath

/** 跑 node --test 取真实数字。 */
function realTestNumbers() {
  let out = ''
  try {
    // **评审（第 12 轮）**：裸 `--test` 会抓 `scripts/test-quant.mjs`（零断言的实验脚本），
    // 让断言数虚高 1（517 vs 真值 516）→ 每次 sync 都把 517 写回文档，与 `npm test` 永久矛盾。
    // **CI 教训**：Node 20 不支持 glob → 统一走 scripts/run-tests.mjs。
    out = execFileSync(NODE, ['scripts/run-tests.mjs'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] })
  } catch (e) { out = (e.stdout ?? '') + (e.stderr ?? '') }
  const tests = Number(/tests (\d+)/.exec(out)?.[1] ?? 0)
  const pass = Number(/pass (\d+)/.exec(out)?.[1] ?? 0)
  const fail = Number(/fail (\d+)/.exec(out)?.[1] ?? 0)
  const skipped = Number(/skipped (\d+)/.exec(out)?.[1] ?? 0)
  return { tests, pass, fail, skipped }
}

/** 数检查器与命令。 */
function realCounts() {
  let listOut = ''
  let helpOut = ''
  try { listOut = execFileSync(NODE, ['src/cli.js', 'list'], { cwd: ROOT, encoding: 'utf8' }) } catch { /* ignore */ }
  try { helpOut = execFileSync(NODE, ['src/cli.js', 'help'], { cwd: ROOT, encoding: 'utf8' }) } catch { /* ignore */ }
  const checkers = listOut.split('\n').filter((l) => /^\S+\s+.+\[(file|api)\]$/.test(l.trim())).length
  const commands = helpOut.split('\n').filter((l) => /^  [a-z][\w-]*\s{2,}/.test(l)).length
  const files = readdirSync(`${ROOT}/test`).filter((f) => f.endsWith('.test.mjs')).length
  const docs = ['README.md', 'skill/SKILL.md', ...readdirSync(`${ROOT}/docs`).filter((f) => f.endsWith('.md')).map((f) => `docs/${f}`)]
  return { checkers, commands, testFiles: files, docs }
}

const t = realTestNumbers()
const c = realCounts()

console.log('=== 真实数字 ===')
console.log(`  测试: ${t.tests}（pass ${t.pass} / fail ${t.fail} / skipped ${t.skipped}）`)
console.log(`  测试文件: ${c.testFiles}`)
console.log(`  检查器: ${c.checkers}`)
console.log(`  命令: ${c.commands}`)
console.log(`  文档: ${c.docs.length} 份`)

if (t.fail > 0) {
  console.log('\n⚠ 有失败测试，先修测试再同步文档')
  process.exitCode = 1
}

/** 文档里需要替换的旧数字模式 → 新数字。 */
const CN = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十']
const cn = (n) => {
  if (n <= 10) return CN[n]
  if (n < 20) return '十' + CN[n - 10]
  if (n < 100) return CN[Math.floor(n / 10)] + '十' + (n % 10 === 0 ? '' : CN[n % 10])
  return String(n)
}

const replacements = [
  // 断言/测试数
  [/\b\d{3} 个测试断言/g, `${t.tests} 个测试断言`],
  [/\b\d{3} 个断言/g, `${t.tests} 个断言`],
  [/tests-\d{3}%20assertions/g, `tests-${t.tests}%20assertions`],
  [/# \d{3} 个断言/g, `# ${t.tests} 个断言`],
  [/ℹ tests \d{3}\s+ℹ pass \d{3}\s+ℹ fail \d+/g, `ℹ tests ${t.tests}  ℹ pass ${t.pass}  ℹ fail ${t.fail}`],
  [/\b\d{2} 个测试案例/g, `${c.testFiles} 个测试案例`],
  [/\b\d{2} 个案例/g, `${c.testFiles} 个案例`],
  // 检查器数
  [/[一二三四五六七八九十]+项设计校验/g, `${cn(c.checkers)}项设计校验`],
  [/[一二三四五六七八九十]+项校验/g, `${cn(c.checkers)}项校验`],
  [/\b\d{2} 项校验/g, `${c.checkers} 项校验`],
  [/\b\d{2} 项检查/g, `${c.checkers} 项检查`],
  [/\b\d{2} 项自动校验/g, `${c.checkers} 项自动校验`],
  [/`checks\/`\s*\d+ 个检查器/g, `\`checks/\` ${c.checkers} 个检查器`],
  [/\b\d{2} 个检查器/g, `${c.checkers} 个检查器`],
  // 命令数
  [/\b\d{2} 个命令/g, `${c.commands} 个命令`],
  [/CLI（\d+ 个命令）/g, `CLI（${c.commands} 个命令）`],
]

let changed = 0
for (const f of c.docs) {
  const p = `${ROOT}/${f}`
  if (!existsSync(p)) continue
  const before = readFileSync(p, 'utf8')
  let s = before
  for (const [re, rep] of replacements) s = s.replace(re, rep)
  if (s !== before) {
    writeFileSync(p, s, 'utf8')
    changed += 1
    console.log(`  ✔ ${f}`)
  }
}
console.log(`\n更新了 ${changed} 份文档`)

// ── SUBMISSION.md §5.2 的真实包数字（从证据文件同步，避免 gen-submission 重跑后丢失）──
//
// **评审（第 8/9 轮）**：`gen-submission.mjs` 只生成部分章节，§5.2 与「N 断言全绿」
// 这两段是手工写入的 —— 重跑生成器会把它们覆盖回旧值（204/7692/222/303）。
// 这里每次 sync 都从 `docs/evidence/submit-evidence.json` 重新同步。
{
  const evPath = `${ROOT}/docs/evidence/submit-evidence.json`
  const subPath = `${ROOT}/docs/SUBMISSION.md`
  if (existsSync(evPath) && existsSync(subPath)) {
    const e = JSON.parse(readFileSync(evPath, 'utf8'))
    const find = (label, kw) => {
      const p = e.packages?.find((x) => x.label === label)
      if (p === undefined) return '—'
      return [...(p.passes ?? []), ...(p.failures ?? [])].find((x) => x.title.includes(kw))?.summary ?? '—'
    }
    let s = readFileSync(subPath, 'utf8')
    const before = s
    s = s.replace(/- \*\*courtyard（样本 A）\*\*：.*/, `- **courtyard（样本 A）**：${find('A', '元件本体重叠')}`)
    s = s.replace(/- \*\*connectivity（样本 A）\*\*：.*/, `- **connectivity（样本 A）**：${find('A', '物理连通性')}`)
    s = s.replace(/- \*\*clearance（样本 A）\*\*：.*/, `- **clearance（样本 A）**：${find('A', '安全间距')}`)
    s = s.replace(/# \d+ 断言全绿/, `# ${e.tests.total} 断言全绿`)
    if (s !== before) {
      writeFileSync(subPath, s, 'utf8')
      console.log('  ✔ docs/SUBMISSION.md（§5.2 真实包数字 + 断言数）')
    }
  }
}

// ── SUBMISSION.md §6 流水线终端输出的自愈 ──
//
// **评审（第 10 轮 HIGH-2）**：`gen-submission.mjs` 每次重跑都会重新生成 §6 代码块，
// 而它曾硬编码 `✔`、读过期证据 → 任何一次重新生成都会**再次伪造** §6
// （显示「可以提交制造 ✔」而实测是「暂不可提交 ✘」）。
// 这里每次 sync 都从证据文件重写 §6 的整个代码块。
{
  const evPath = `${ROOT}/docs/evidence/submit-evidence.json`
  const subPath = `${ROOT}/docs/SUBMISSION.md`
  if (existsSync(evPath) && existsSync(subPath)) {
    const e = JSON.parse(readFileSync(evPath, 'utf8'))
    const pl = e.pipeline
    if (pl !== undefined && Array.isArray(pl.stages)) {
      const ok = (m) => (m === '✔' ? '✔' : m === '✘' ? '✘' : '–')
      const block = [
        '  lceda-forge · 流水线',
        '  ────────────────────────────────────────────────────────',
        ...pl.stages.map((s) => `  ${ok(s.mark)} ${String(s.stage).padEnd(14)} ${s.summary}`),
        '  ────────────────────────────────────────────────────────',
        `  结论：${pl.verdict} ${String(pl.verdict).includes('暂不可提交') ? '✘' : '✔'}`,
        // **评审（第 11 轮）**：真实 CLI 输出有「原因」行（阻断项未清零时），
        // 而 evidence 的 pipeline 缺 reason 字段 → 这里从 blocking 列表重建。
        ...(Array.isArray(pl.blocking) && pl.blocking.length > 0
          ? [`  原因：还有 ${pl.blocking.length} 个阻断项未清零：${pl.blocking.join(', ')}`]
          : []),
      ].join('\n')
      let s = readFileSync(subPath, 'utf8')
      const before = s
      // §6 的代码块：替换 ``` 包裹的流水线输出
      s = s.replace(/(对样本 A 执行[^\n]*\n\n)```\n[\s\S]*?\n```/, `$1\`\`\`\n${block}\n\`\`\``)
      if (s !== before) {
        writeFileSync(subPath, s, 'utf8')
        console.log('  ✔ docs/SUBMISSION.md（§6 流水线终端输出）')
      }
    }
  }
}

// ── SUBMISSION.md §11 文档清单大小的自愈 ──
//
// **评审（第 11 轮）**：`gen-submission.mjs` 从 evidence 读文档大小写进 §11，
// 但 evidence 的采集时机与文件实际大小不同步（写文档 → 采集 → 又写文档），
// 会写出比实际偏大的值（实测 README 32.9KB vs gen 写 34.4KB）。
// → 这里每次 sync 都用**当前磁盘上的真实大小**覆盖。
{
  const subPath = `${ROOT}/docs/SUBMISSION.md`
  if (existsSync(subPath)) {
    const docs = ['README.md', 'skill/SKILL.md', 'docs/VALIDATION.md', 'docs/KNOWN-LIMITS.md', 'docs/WIKI-INDEX.md', 'docs/VIDEO-SCRIPT.md', 'docs/COMPATIBILITY.md']
    let s = readFileSync(subPath, 'utf8')
    const before = s
    for (const d of docs) {
      const fp = `${ROOT}/${d}`
      if (!existsSync(fp)) continue
      const kb = (statSync(fp).size / 1024).toFixed(1)
      // 匹配 `| \`docs/X.md\` | N.NKB |`
      const re = new RegExp(`(\\|\\s*\`${d.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\`\\s*\\|\\s*)[\\d.]+KB(\\s*\\|)`)
      s = s.replace(re, `$1${kb}KB$2`)
    }
    if (s !== before) {
      writeFileSync(subPath, s, 'utf8')
      console.log('  ✔ docs/SUBMISSION.md（§11 文档清单大小）')
    }
  }
}

// 最终扫描：还有没有旧的规模数字
// **评审指出**：旧正则要求「个」字，扫不到 `# 303 断言全绿` / `# 确认 234 断言全绿`
// 这种写法（SUBMISSION.md:231 与 VIDEO-SCRIPT.md:13 因此漏检）。
console.log('\n=== 残留旧数字扫描 ===')
// **评审指出**：旧正则要求「个」字，扫不到 `# 303 断言全绿` / `# 确认 234 断言全绿`
// 这种写法（SUBMISSION.md:231 与 VIDEO-SCRIPT.md:13 因此漏检）。
//
// 历史值列表随开发推进更新；**当前值（t.tests）必须排除**，否则会把自己当残留。
const OLD = '219|234|249|267|286|303|327|375|404|411|431|433|447|459|478|490|495'
const stale = [
  new RegExp(`\\b(${OLD}) 个(测试)?断言`),
  // 放宽：不要求「个」字，覆盖「N 断言」「N 断言全绿」「确认 N 断言」
  new RegExp(`(?<![\\d.])(?:${OLD}) 断言`),
  // **评审（第 8 轮）发现的盲区 (a)**：表格裸数字无单位词扫不到 ——
  // VALIDATION.md:174 的「| 测试断言 | 234 |」（234 就在 OLD 名单里却没被扫出，
  // 因为旧正则要求「空格+中文量词」）。这里只查 OLD 名单里的历史断言数，
  // 避免误报 README 的 Case 编号表格（`| 20 |` / `| 28 |`）。
  new RegExp(`\\|\\s*(?:${OLD})\\s*\\|`),
  /\b(28|29|33|34) 个测试案例/,
  /\b(20|21|22|23|24) 项校验/,
  // **盲区 (b)**：「数字+竖线」写法 —— VALIDATION.md:72-73、:82 的
  // courtyard 204/204/7692、connectivity 144/718/2386/222（2 块板叠加的残留）
  // 注意：只查「2 块板叠加」的特征值（204/7692/144/718/2386），
  // 不能查 20/28/33 这类小数字 —— README 的 Case 编号表格会被误报。
  /\|\s*(144|718|2386|7692)\s*\|/,
  /\|\s*204\s*\|/,
  // 2 块板叠加的旧数字（带量词形态）
  /\b(144|718|2386|222|204|7692) (个|焊盘|线段|过孔|元件)/,
]
let found = 0
for (const f of c.docs) {
  const s = readFileSync(`${ROOT}/${f}`, 'utf8')
  for (const re of stale) {
    const m = s.match(re)
    if (m) { console.log(`  ✘ ${f}: ${m[0]}`); found += 1 }
  }
}
if (found === 0) console.log('  ✔ 无残留')
