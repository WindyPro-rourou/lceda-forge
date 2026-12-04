/**
 * 测试案例 38：CLI 选项白名单自校验
 *
 * ## 背景
 *
 * 评审（minimax-M4）指出「未知选项静默忽略」是 CI 隐患（`--ofline` 少个 f
 * 会静默当在线跑）。为此加了 `KNOWN_FLAGS` 白名单。
 *
 * 但白名单本身有**维护风险**：新增命令/选项时忘记同步 → 合法用法被误拦。
 * 本测试通过**静态扫描 cli.js 源码**，校验白名单覆盖了所有实际被读取的 flag。
 *
 * （本测试在开发中就抓到一个真实漏项：`doctor --demo` 未进白名单。）
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const CLI_PATH = fileURLToPath(new URL('../src/cli.js', import.meta.url))
const src = readFileSync(CLI_PATH, 'utf8')
const runCli = (args) => spawnSync(process.execPath, [CLI_PATH, ...args], { encoding: 'utf8', timeout: 60000 })

/** 提取 KNOWN_FLAGS 常量定义块。 */
function parseWhitelist() {
  const start = src.indexOf('const KNOWN_FLAGS = {')
  assert.ok(start > 0, '应能找到 KNOWN_FLAGS 定义')
  const end = src.indexOf('\n}', start)
  const block = src.slice(start, end)
  const out = {}
  for (const m of block.matchAll(/^\s*(\w+):\s*\[([^\]]*)\]/gm)) {
    const cmd = m[1]
    const items = m[2].split(',').map((s) => s.trim()).filter(Boolean)
    const flags = []
    for (const it of items) {
      // COMMON 是数组常量，展开它的实际内容
      if (it === '...COMMON') flags.push(...COMMON_FLAGS)
      else flags.push(it.replace(/^'|'$/g, ''))
    }
    out[cmd] = flags
  }
  return out
}

/** COMMON 常量的实际内容（与 cli.js 保持一致）。 */
const COMMON_FLAGS = ['json', 'backend', 'no-open', 'quiet', 'exe']

/**
 * 提取每个 cmdXxx 函数体里实际读取的 flags.xxx / flags['xxx']。
 *
 * **注意**：
 * 1. 有些 flag 在 `makeConnector(flags)` 内部读取（如 `scenario` / `exe`），
 *    不出现在 cmdXxx 函数体里 —— 由 COMMON + CONNECTOR_FLAGS 覆盖。
 * 2. **必须先剥离字符串字面量**，否则 `flags.js` 里的 `'flags.js'` 会被
 *    `flags\.(\w+)` 误匹配成 `flags.js`（评审指出的假阳性根因）。
 */
function parseUsedFlags(fnName) {
  const start = src.indexOf(`async function ${fnName}(`)
  if (start < 0) return null
  const rest = src.slice(start + 1)
  const nextFn = rest.search(/\n(?:async )?function \w+\(/)
  let body = nextFn > 0 ? rest.slice(0, nextFn) : rest.slice(0, 8000)
  // 剥离单/双引号字符串字面量与模板字面量，避免 `flags.js` / `flags.test` 假阳性
  body = body
    .replace(/'(?:[^'\\\n]|\\.)*'/g, "''")
    .replace(/"(?:[^"\\\n]|\\.)*"/g, '""')
    .replace(/`(?:[^`\\]|\\.)*`/g, '``')
  const used = new Set()
  for (const m of body.matchAll(/flags\.(\w+)/g)) used.add(m[1])
  for (const m of body.matchAll(/flags\['([\w-]+)'\]/g)) used.add(m[1])
  for (const m of body.matchAll(/flags\["([\w-]+)"\]/g)) used.add(m[1])
  // 别名：`flags['dry-run']` 与 `flags.dry` 是同一个语义，扫描时把方括号形式也算进 used
  for (const m of body.matchAll(/flags\[['"]([\w-]+)['"]\]/g)) used.add(m[1])
  return [...used]
}

/** makeConnector 内部读取的 flag（不在 cmdXxx 里出现）。 */
const CONNECTOR_FLAGS = ['scenario', 'exe', 'backend', 'no-open']

const WHITELIST = parseWhitelist()

/** 命令名 → 处理函数名。`verify` / `list` 没有独立 cmd 函数（走 switch 分支）。 */
const CMD_FN = {
  check: 'cmdCheck',
  doctor: 'cmdDoctor',
  export: 'cmdExport',
  order: 'cmdOrder',
  cart: 'cmdCart',
  fix: 'cmdFix',
  pipeline: 'cmdPipeline',
  generate: 'cmdGenerate',
  apply: 'cmdApply',
  diff: 'cmdDiff',
  cost: 'cmdCost',
}

/**
 * `verify` 的实现是 `cmdCheck(flags)` + `cmdExport(flags)` —— 它继承两者**全部**选项。
 * 所以它的白名单 = check ∪ export。
 */
function expectedFlagsOf(cmd) {
  if (cmd === 'verify') return [...new Set([...(WHITELIST.check ?? []), ...(WHITELIST.export ?? [])])]
  if (cmd === 'list') return WHITELIST.list ?? []
  return WHITELIST[cmd] ?? []
}

test('case-38a: 白名单覆盖所有命令', () => {
  for (const cmd of ['check', 'doctor', 'export', 'verify', 'order', 'cart', 'fix', 'pipeline', 'generate', 'apply', 'diff', 'cost', 'list']) {
    assert.ok(WHITELIST[cmd] !== undefined, `KNOWN_FLAGS 缺少命令 ${cmd}`)
  }
})

test('case-38a2: verify 白名单 = check ∪ export（它继承两者实现）', () => {
  const v = new Set(WHITELIST.verify ?? [])
  for (const f of WHITELIST.check ?? []) {
    assert.ok(v.has(f), `verify 应继承 check 的 --${f}`)
  }
  for (const f of WHITELIST.export ?? []) {
    assert.ok(v.has(f), `verify 应继承 export 的 --${f}`)
  }
})

test('case-38b: 白名单包含所有实际读取的 flag（防误拦）', () => {
  const missing = []
  for (const [cmd, fn] of Object.entries(CMD_FN)) {
    const used = parseUsedFlags(fn)
    if (used === null) continue
    const allowed = expectedFlagsOf(cmd)
    for (const f of used) {
      if (!allowed.includes(f)) missing.push(`${cmd}.${f}`)
    }
  }
  assert.deepEqual(missing, [], `白名单漏了这些实际被读取的 flag：\n  ${missing.join('\n  ')}`)
})

test('case-38c: 白名单不含未使用的 flag（防拼写错误）', () => {
  const unknown = []
  for (const [cmd, fn] of Object.entries(CMD_FN)) {
    const used = parseUsedFlags(fn)
    if (used === null) continue
    const allowed = WHITELIST[cmd] ?? []
    for (const f of allowed) {
      // COMMON / connector 内部 flag / help / `--dry-run`（`flags['dry-run']` 与
      // `flags.dry` 是别名，扫描器对连字符形式不可靠）不在 cmdXxx 里出现，跳过
      if (COMMON_FLAGS.includes(f) || CONNECTOR_FLAGS.includes(f) || f === 'help' || f === 'dry-run') continue
      if (!used.includes(f)) unknown.push(`${cmd}.${f}`)
    }
  }
  assert.deepEqual(unknown, [], `白名单里有未被读取的 flag（可能拼错或已废弃）：\n  ${unknown.join('\n  ')}`)
})

test('case-38c2: 允许的 flag 都在白名单里（帮助文本一致性）', () => {
  // help 文本里列出的选项必须在白名单里，否则用户照帮助打会被拦
  const helpStart = src.indexOf('const HELP =')
  if (helpStart < 0) return // 没有 HELP 常量就跳过
  const helpEnd = src.indexOf('`\n', helpStart + 200)
  const help = src.slice(helpStart, helpEnd > 0 ? helpEnd : helpStart + 4000)
  // 找 "--xxx" 形式的选项
  const mentioned = new Set()
  for (const m of help.matchAll(/--([\w-]+)/g)) mentioned.add(m[1])
  const allAllowed = new Set()
  for (const list of Object.values(WHITELIST)) for (const f of list) allAllowed.add(f)
  const notWhitelisted = [...mentioned].filter((f) => !allAllowed.has(f))
  assert.deepEqual(notWhitelisted, [],
    `帮助文本提到但白名单没有的选项（用户照帮助打会被拦）：\n  ${notWhitelisted.join('\n  ')}`)
})

test('case-38d: 未知选项 → 退出码 2（端到端）', () => {
    const r = spawnSync(process.execPath, [CLI_PATH, 'check', '--nosuchflag'], { encoding: 'utf8', timeout: 60000 })
  assert.equal(r.status, 2, `未知选项应退出 2，实际 ${r.status}\n${r.stderr}`)
  assert.match(r.stderr, /不认识选项 --nosuchflag/)
})

test('case-38e: 未知命令 → 退出码 2（端到端）', () => {
    const r = spawnSync(process.execPath, [CLI_PATH, 'nosuchcmd'], { encoding: 'utf8', timeout: 60000 })
  assert.equal(r.status, 2)
  assert.match(r.stderr, /未知命令/)
})

test('case-38f: 位置参数被拒绝（避免 `check 某目录` 静默忽略）', () => {
    const r = spawnSync(process.execPath, [CLI_PATH, 'check', 'someDir'], { encoding: 'utf8', timeout: 60000 })
  assert.equal(r.status, 2, `位置参数应退出 2，实际 ${r.status}\n${r.stderr}`)
  assert.match(r.stderr, /不接受位置参数/)
})

test('case-38g: --only 未知检查器 → 退出码 2', () => {
    const r = spawnSync(process.execPath, [CLI_PATH, 'check', '--offline', '--only', 'nosuchcheck', '--dir', '.'], { encoding: 'utf8', timeout: 60000 })
  assert.equal(r.status, 2, `实际 ${r.status}\n${r.stderr}`)
  assert.match(r.stderr, /未知检查器/)
})

test('case-38h: 目录不存在 → 退出码 2（不能当「全部通过」）', () => {
    const r = spawnSync(process.execPath, [CLI_PATH, 'check', '--offline', '--dir', 'F:/definitely-not-exist-xyz'], { encoding: 'utf8', timeout: 60000 })
  assert.equal(r.status, 2, `目录不存在必须退出 2（否则 CI 会误放行），实际 ${r.status}`)
  assert.match(r.stderr, /目录不存在/)
})

test('case-38i: order --kind 非法值 → 退出码 2', () => {
    const r = spawnSync(process.execPath, [CLI_PATH, 'order', '--kind', 'nosuchkind'], { encoding: 'utf8', timeout: 60000 })
  assert.equal(r.status, 2)
  assert.match(r.stderr, /未知下单类型/)
})

test('case-38j: cost --sets 非法值 → 退出码 2', () => {
    for (const bad of ['0', '-1', 'abc', '1.5']) {
    const r = spawnSync(process.execPath, [CLI_PATH, 'cost', '--dir', '.', '--sets', bad], { encoding: 'utf8', timeout: 60000 })
    assert.equal(r.status, 2, `--sets ${bad} 应退出 2，实际 ${r.status}\n${r.stderr}`)
  }
})

test('case-38k: cost --finish 非法值 → 退出码 2', () => {
    const r = spawnSync(process.execPath, [CLI_PATH, 'cost', '--dir', '.', '--finish', 'gold'], { encoding: 'utf8', timeout: 60000 })
  assert.equal(r.status, 2)
  assert.match(r.stderr, /--finish/)
})

test('case-38l: 合法选项不被误拦', () => {
    // doctor --demo 是合法用法（曾因白名单漏项被误拦）
  const r = spawnSync(process.execPath, [CLI_PATH, 'doctor', '--demo'], { encoding: 'utf8', timeout: 60000 })
  assert.equal(r.status, 0, `doctor --demo 应成功，实际 ${r.status}\n${r.stderr}`)
  // list --json 应被拦（list 直接打印表格，不支持 --json）—— 拦掉比静默忽略好
  const l = spawnSync(process.execPath, [CLI_PATH, 'list', '--json'], { encoding: 'utf8', timeout: 60000 })
  assert.equal(l.status, 2, `list --json 应被拦，实际 ${l.status}`)
  assert.match(l.stderr, /不认识选项 --json/)
  // check --offline 是合法用法
  const c = spawnSync(process.execPath, [CLI_PATH, 'check', '--offline', '--dir', 'test-fixtures/e2e-project'], { encoding: 'utf8', timeout: 60000 })
  assert.ok([0, 1].includes(c.status), `check --offline 应正常执行，实际 ${c.status}\n${c.stderr}`)
})
