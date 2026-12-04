#!/usr/bin/env node
/**
 * lceda-forge 命令行入口。
 *
 * 退出码约定（CI 直接用）：
 *   0 = 全部通过
 *   1 = 有检查未通过
 *   2 = 环境/连接错误（根本没跑起来）
 */
import process from 'node:process'
import { readFile } from 'node:fs/promises'
import { existsSync, statSync } from 'node:fs'
import { join, resolve, basename } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createConnector } from './connector/index.js'
import { DemoConnector } from './demo.js'
import { runChecks, summarize, listChecks } from './checks/index.js'
import { exportPackage } from './export/index.js'
import { getOrderUrl, ORDER_KINDS } from './order.js'
import { cartFromBom } from './cart.js'
import { renderText, renderMarkdown, renderJUnit, renderJson } from './report/index.js'

const VERSION = '0.1.0'

const HELP = `lceda-forge v${VERSION} — 嘉立创 EDA 工程锻造厂

用法:
  lceda-forge <命令> [选项]

命令:
  doctor                检查 EDA 连接（三档自动：mcp → cli → bridge）
  check                 跑设计校验（DRC / 网表 / BOM / 叠层）
  export                导出制造交付包（Gerber / BOM / 坐标 / 板信息）
  verify                check + export 一步到位
  order                 生成下单链接（pcb/components/smt/layout/shell），只返回不打开
  cart                  BOM CSV → 立创购物车导入 CSV（两列：商品编号,购买数量）
  fix                   自动修复能确定修对的问题（重复钻孔 / 器件名 / 版本冲突）
  pipeline              一条龙：check → fix → 复检 → export → cart → order，给可提交性判定
  generate              电路描述 JSON → 布局 + 官方 API 代码（不接触 EDA）
  apply                 把 generate 的代码写入画板（需连接编辑器）
  diff                  对比两个交付包：文件/钻孔/板信息/网表/BOM + 风险评估
  cost                  成本估算：物料 + 板费 + 贴片费区间（按 MPN 细化）
  list                  列出所有检查项
  help                  显示本帮助

选项:
  --demo                用内置演示数据跑（不需要装 EDA，适合 CI 演示）
  --scenario pass|fail  演示场景（默认 pass）
  --only <a,b>          只跑指定检查（drc,netlist,bom,stackup）
  --offline             只跑纯文件校验（不连 EDA）
  --dry-run             fix 预演：只打印将要做的改动，不落盘
                        （fix 永不覆盖原文件：默认写到 <dir>/.lceda-forge-fixed/，
                          或用 --out 指定；原文件保持不动以便比对）
  --dir <path>          工程目录（默认当前目录）
  --config <path>       配置文件（默认 <dir>/lceda-forge.config.json）
  --json                输出 JSON
  --md <path>           写 Markdown 报告
  --junit <path>        写 JUnit XML 报告（GitHub Actions 可直读）
  --html <path>         写单文件 HTML 可视化报告（可直接打开/发送）
  --out <path>          导出目录（export/verify 用，默认 dist）
  --kind <k>            下单类型：pcb|components|smt|layout|shell（默认 pcb）
  --bom <path>          BOM CSV 路径（cart 用）
  --sets <n>            套数（cart 用，默认 1）
  --backend <tier>      auto | mcp | cli | bridge（默认 auto）
  --exe <path>          指定 lceda-pro / easyeda-pro 可执行文件
  --quiet               只输出结论行

示例:
  lceda-forge check --demo
  lceda-forge check --demo --scenario fail --junit report.xml
  lceda-forge check --dir ./board --only drc,netlist --md report.md
  lceda-forge export --out dist
`

/**
 * 每个命令允许的选项白名单。
 *
 * **为什么需要**：parseArgv 接受任意 `--xxx`，若不校验，用户打错
 * `--ofline`（少个 f）会静默当在线跑 —— CI 可能因此走错分支。
 * 未知选项 → 退出码 2。
 *
 * **维护**：`test/case-38-cli-flags.test.mjs` 静态扫描本文件，
 * 校验白名单与实际读取的 flag 一致（双向），漏项或多余项都会让 CI 红。
 */
const COMMON = ['json', 'backend', 'no-open', 'quiet', 'exe']
const KNOWN_FLAGS = {
  // scenario 由 makeConnector(flags) 读取，不在 cmdCheck 里出现
  check: ['dir', 'demo', 'scenario', 'offline', 'only', 'config', 'md', 'junit', 'html', ...COMMON],
  doctor: ['demo', ...COMMON],
  export: ['out', 'demo', ...COMMON],
  // verify 的实现是 cmdCheck(flags) + cmdExport(flags)，继承两者**全部**选项
  verify: ['dir', 'out', 'demo', 'scenario', 'offline', 'only', 'config', 'md', 'junit', 'html', ...COMMON],
  order: ['kind', 'demo', ...COMMON],
  cart: ['bom', 'sets', 'out'],
  // dry 是 dry-run 的别名（cli.js:338）
  fix: ['dir', 'out', 'dry-run', 'dry', 'only', 'keep', 'authority'],
  pipeline: ['dir', 'out', 'sets', 'offline', 'demo', 'skip', 'strict', 'kind', ...COMMON],
  generate: ['spec', 'out', 'dry', 'dry-run'],
  apply: ['dir', 'only', 'timeout', ...COMMON],
  diff: ['a', 'b', 'json'],
  cost: ['dir', 'sets', 'finish', 'json'],
  list: [],
}
/** `--help` / `-h` 对所有命令都合法（打印全局帮助）。 */
for (const k of Object.keys(KNOWN_FLAGS)) KNOWN_FLAGS[k] = [...KNOWN_FLAGS[k], 'help']

/**
 * 校验选项是否在白名单里。
 * @returns {string|null} 未知选项名（无问题返回 null）
 */
function unknownFlag(cmd, flags) {
  const allowed = KNOWN_FLAGS[cmd]
  if (allowed === undefined) return null // 未知命令由上层处理
  for (const k of Object.keys(flags)) {
    if (!allowed.includes(k)) return k
  }
  return null
}

function parseArgv(argv) {
  const flags = {}
  const positional = []
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a.startsWith('--')) {
      const eq = a.indexOf('=')
      if (eq >= 0) {
        flags[a.slice(2, eq)] = a.slice(eq + 1)
      } else {
        const key = a.slice(2)
        const next = argv[i + 1]
        if (next !== undefined && !next.startsWith('--')) {
          flags[key] = next
          i++
        } else {
          flags[key] = true
        }
      }
    } else {
      positional.push(a)
    }
  }
  return { flags, positional }
}

async function loadConfig(explicitPath, dir) {
  const p = explicitPath !== undefined ? resolve(String(explicitPath)) : join(dir, 'lceda-forge.config.json')
  try {
    return JSON.parse(await readFile(p, 'utf8'))
  } catch {
    return {}
  }
}

function makeConnector(flags) {
  if (flags.demo === true) {
    return new DemoConnector({ scenario: flags.scenario === 'fail' ? 'fail' : 'pass' })
  }
  return createConnector({
    prefer: typeof flags.backend === 'string' ? flags.backend : 'auto',
    exe: typeof flags.exe === 'string' ? flags.exe : undefined,
  })
}

async function cmdCheck(flags) {
  const DEMO_DIR = fileURLToPath(new URL('../test-fixtures/e2e-project', import.meta.url))
  const dir = typeof flags.dir === 'string'
    ? resolve(flags.dir)
    : (flags.demo === true ? DEMO_DIR : process.cwd())

  // 用法错误 → 退出码 2（不能把「目录不存在」当「全部通过」放行 CI）
  if (flags.demo !== true && !existsSync(dir)) {
    console.error(`✘ 目录不存在：${dir}`)
    return 2
  }
  if (flags.demo !== true && !statSync(dir).isDirectory()) {
    console.error(`✘ 不是目录：${dir}`)
    return 2
  }

  // --only 里的未知检查器 → 退出码 2（避免「静默跳过」导致漏检）
  const allIds = listChecks().map((c) => c.id)
  if (typeof flags.only === 'string') {
    const requestedIds = flags.only.split(',').map((s) => s.trim()).filter(Boolean)
    const unknown = requestedIds.filter((id) => !allIds.includes(id))
    if (unknown.length > 0) {
      console.error(`✘ 未知检查器：${unknown.join(', ')}`)
      console.error(`可用：${allIds.join(', ')}`)
      return 2
    }
    if (requestedIds.length === 0) {
      console.error('✘ --only 不能为空')
      return 2
    }
  }
  // 离线模式下 requested 全是 api 类 → 无法执行，退出 2（否则 only=[] 会退化成「跑全部」，
  // 让 api 类真去连 EDA，--offline 语义失效并死等连接器超时）
  if (flags.offline === true && typeof flags.only === 'string') {
    const requestedIds = flags.only.split(',').map((s) => s.trim()).filter(Boolean)
    const all = listChecks()
    const apiOnly = requestedIds.filter((id) => {
      const c = all.find((x) => x.id === id)
      return c !== undefined && c.kind !== 'file'
    })
    if (requestedIds.length > 0 && apiOnly.length === requestedIds.length) {
      console.error(`✘ --offline 下这些检查器需要连接编辑器，无法执行：${requestedIds.join(', ')}`)
      console.error(`可离线运行的检查器：${all.filter((c) => c.kind === 'file').map((c) => c.id).join(', ')}`)
      return 2
    }
  }

  const config = await loadConfig(flags.config, dir)
  const offline = flags.offline === true
  const fileChecks = listChecks().filter((c) => c.kind === 'file').map((c) => c.id)
  const requested = typeof flags.only === 'string'
    ? flags.only.split(',').map((s) => s.trim()).filter(Boolean)
    : undefined
  const only = offline
    ? (requested === undefined ? fileChecks : fileChecks.filter((id) => requested.includes(id)))
    : requested
  const connector = makeConnector(flags)
  try {
    if (flags.demo !== true && offline !== true) {
      let d = await connector.doctor()
      // 客户端在跑但没有编辑器窗口 → 自动开一个（除非 --no-open）
      if (!d.ok && d.recoverable === true && flags['no-open'] !== true && typeof connector.openSession === 'function') {
        if (flags.quiet !== true) console.error('· 没有打开的编辑器窗口，正在自动打开一个…')
        const opened = await connector.openSession()
        if (opened.ok === true) d = await connector.doctor()
      }
      if (!d.ok) {
        console.error(`✘ EDA 未连接：${d.error ?? '未知错误'}`)
        const reports = (d.reports ?? []).map((r) => `  · ${r.tier}: ${r.error || 'ok'}`).join('\n')
        if (reports !== '') console.error(reports)
        console.error('提示：确认桌面客户端已打开工程窗口；网页版需装 Run API Gateway 并允许外部交互。')
        return 2
      }
      if (flags.quiet !== true) console.error(`· 接入档位：${d.tier}${d.port ? ' (:' + d.port + ')' : ''}`)
    }
    const results = await runChecks({ connector, cwd: dir, config, only })
    const summary = summarize(results)
    const meta = { project: dir, tier: connector.tier ?? (flags.demo === true ? 'demo' : '') }

    if (flags.json === true) {
      process.stdout.write(renderJson(results, summary, meta))
    } else if (flags.quiet !== true) {
      process.stdout.write(renderText(results, summary))
    } else {
      process.stdout.write(summary.ok ? 'PASS\n' : `FAIL (${summary.fail + summary.error})\n`)
    }
    if (typeof flags.md === 'string') {
      const { writeFile } = await import('node:fs/promises')
      await writeFile(resolve(flags.md), renderMarkdown(results, summary, meta), 'utf8')
    }
    if (typeof flags.html === 'string') {
      const { renderHtml } = await import('./report/html.js')
      const { writeFile } = await import('node:fs/promises')
      await writeFile(resolve(flags.html), renderHtml(results, summary, { ...meta, generatedAt: new Date().toISOString() }), 'utf8')
    }
    if (typeof flags.junit === 'string') {
      const { writeFile } = await import('node:fs/promises')
      await writeFile(resolve(flags.junit), renderJUnit(results, summary), 'utf8')
    }
    return summary.ok ? 0 : 1
  } finally {
    connector.close?.()
  }
}

async function cmdExport(flags) {
  const connector = makeConnector(flags)
  try {
    if (flags.demo === true) {
      console.error('✘ 演示模式不支持 export（需要真实工程）')
      return 2
    }
    const d = await connector.doctor()
    if (!d.ok) {
      console.error(`✘ EDA 未连接：${d.error ?? '未知错误'}`)
      return 2
    }
    const out = await exportPackage({ connector, outDir: typeof flags.out === 'string' ? flags.out : 'dist' })
    if (out.files.length === 0) {
      console.error(`✘ 导出失败：${out.errors.join('; ') || '没有产物'}`)
      return 1
    }
    console.log(`✔ 交付包 → ${out.dir}`)
    for (const f of out.files) console.log(`  · ${f.kind.padEnd(7)} ${f.name} (${f.size} bytes)`)
    if (out.errors.length > 0) {
      console.log(`  ⚠ ${out.errors.length} 项降级：${out.errors.join('; ')}`)
    }
    return 0
  } finally {
    connector.close?.()
  }
}

async function cmdOrder(flags) {
  // 用法错误 → 退出码 2（未知 kind 是参数错误，不是业务失败）
  const kind = typeof flags.kind === 'string' ? flags.kind : 'pcb'
  if (!Object.prototype.hasOwnProperty.call(ORDER_KINDS, kind)) {
    console.error(`✘ 未知下单类型：${kind}（可用：${Object.keys(ORDER_KINDS).join(', ')}）`)
    return 2
  }
  if (flags.demo === true) {
    console.log(`✔ [demo] ${ORDER_KINDS[kind]?.title ?? kind} 链接：https://example.invalid/order/demo`)
    return 0
  }
  const connector = makeConnector(flags)
  try {
    const d = await connector.doctor()
    if (!d.ok) {
      console.error(`✘ EDA 未连接：${d.error ?? '未知错误'}`)
      return 2
    }
    const r = await getOrderUrl({ connector, kind: typeof flags.kind === 'string' ? flags.kind : 'pcb' })
    if (!r.ok) {
      console.error(`✘ ${r.title || r.kind}：${r.error}`)
      if (r.note) console.error(`  ${r.note}`)
      return 1
    }
    console.log(`✔ ${r.title}：${r.url}`)
    console.log(`  ${r.note}`)
    return 0
  } finally {
    connector.close?.()
  }
}
async function cmdCart(flags) {
  const bom = typeof flags.bom === 'string' ? resolve(flags.bom) : null
  if (bom === null) {
    console.error('✘ 缺少 --bom <BOM.csv>')
    return 2
  }
  // 文件不存在是用法错误 → 退出 2（ENOENT 归为环境错误而非业务失败）
  if (!existsSync(bom)) {
    console.error(`✘ BOM 文件不存在：${bom}`)
    return 2
  }
  const cartSets = Number(flags.sets ?? 1)
  if (!Number.isFinite(cartSets) || !Number.isInteger(cartSets) || cartSets < 1) {
    console.error(`✘ --sets 必须是不小于 1 的整数（收到：${flags.sets}）`)
    return 2
  }
  const out = typeof flags.out === 'string' ? resolve(flags.out) : resolve('cart-import.csv')
  try {
    const r = await cartFromBom({ bomPath: bom, outPath: out, sets: flags.sets ?? 1 })
    console.log(`✔ 购物车 CSV → ${r.outPath}`)
    console.log(`  ${r.lines} 个料号 · 合计 ${r.totalQty} pcs` + ((r.skipped ?? []).length > 0 ? ` · 跳过 ${r.skipped.length} 行` : ''))
    for (const s of (r.skipped ?? []).slice(0, 5)) console.log(`  ⚠ 跳过：${s.reason}`)
    return 0
  } catch (error) {
    console.error(`✘ ${error?.message ?? error}`)
    return 1
  }
}
async function cmdFix(flags) {
  const dir = typeof flags.dir === 'string' ? resolve(flags.dir) : process.cwd()
  // 用法错误 → 退出码 2（目录不存在不能当「没有可修复的问题」exit 0）
  if (!existsSync(dir) || !statSync(dir).isDirectory()) {
    console.error(`✘ 目录不存在或不是目录：${dir}`)
    return 2
  }
  const dryRun = flags['dry-run'] === true || flags.dry === true
  const only = typeof flags.only === 'string' ? flags.only.split(',').map((s) => s.trim()).filter(Boolean) : undefined
  // --only 里的未知 fixer → 退出 2（否则跑 0 个 fixer 报「没有问题」误导用户）
  if (only !== undefined && only.length > 0) {
    const { ADVISORY } = await import('./fix/index.js')
    const known = ['drill-dedup', 'bom-pnp', 'version', ...[...ADVISORY].map((a) => a.id ?? a)]
    const unknown = only.filter((id) => !known.includes(id))
    if (unknown.length > 0) {
      console.error(`✘ 未知 fixer：${unknown.join(', ')}`)
      console.error(`可用：${known.join(', ')}`)
      return 2
    }
  }
  if (typeof flags.keep === 'string' && !['newest', 'oldest'].includes(flags.keep)) {
    console.error(`✘ --keep 只能是 newest 或 oldest（收到：${flags.keep}）`)
    return 2
  }
  if (typeof flags.authority === 'string' && !['bom', 'pnp'].includes(flags.authority)) {
    console.error(`✘ --authority 只能是 bom 或 pnp（收到：${flags.authority}）`)
    return 2
  }
  const outDir = typeof flags.out === 'string' ? resolve(flags.out) : join(dir, '.lceda-forge-fixed')
  try {
    const { runFixes, ADVISORY } = await import('./fix/index.js')
    const results = runFixes({
      dir, outDir, dryRun, only,
      authority: typeof flags.authority === 'string' ? flags.authority : 'bom',
      keep: typeof flags.keep === 'string' ? flags.keep : 'newest',
    })
    console.log('')
    console.log(`  lceda-forge · 自动修复${dryRun ? '（预演，未落盘）' : ''}`)
    console.log('  ────────────────────────────────────────────────────────')
    let applied = 0
    for (const r of results) {
      const mark = r.applied ? (dryRun ? '○' : '✔') : '–'
      console.log(`  ${mark} ${r.title}${r.applied ? '' : '：' + (r.skipped[0] ?? '无需修复')}`)
      for (const c of r.changes) console.log(`      · ${c}`)
      for (const s of r.skipped) console.log(`      ⚠ ${s}`)
      for (const o of r.output) console.log(`      → ${o}`)
      if (r.applied) applied += 1
    }
    console.log('  ────────────────────────────────────────────────────────')
    console.log(`  修复 ${results.length} 项 · 生效 ${applied} 项${dryRun ? '' : ` · 产物在 ${outDir}`}`)
    if (applied === 0) {
      console.log('  没有可自动修复的问题；需要人工判断的项见下方建议：')
      for (const [id, tip] of Object.entries(ADVISORY)) console.log(`    · ${id}：${tip}`)
    }
    return 0
  } catch (error) {
    console.error(`✘ ${error?.message ?? error}`)
    return 1
  }
}
async function cmdPipeline(flags) {
  const dir = typeof flags.dir === 'string' ? resolve(flags.dir) : process.cwd()
  // 用法错误 → 退出码 2（目录不存在不能 mkdir 创建后当成功）
  if (flags.demo !== true && (!existsSync(dir) || !statSync(dir).isDirectory())) {
    console.error(`✘ 目录不存在或不是目录：${dir}`)
    return 2
  }
  if (typeof flags.kind === 'string' && !Object.prototype.hasOwnProperty.call(ORDER_KINDS, flags.kind)) {
    console.error(`✘ 未知下单类型：${flags.kind}（可用：${Object.keys(ORDER_KINDS).join(', ')}）`)
    return 2
  }
  const sets = Number(flags.sets ?? 1)
  if (!Number.isFinite(sets) || !Number.isInteger(sets) || sets < 1) {
    console.error(`✘ --sets 必须是不小于 1 的整数（收到：${flags.sets}）`)
    return 2
  }
  const skip = typeof flags.skip === 'string' ? flags.skip.split(',').map((s) => s.trim()).filter(Boolean) : []
  if (skip.length > 0) {
    const STAGES = ['check', 'fix', 'export', 'order', 'cart', 'report']
    const unknown = skip.filter((s) => !STAGES.includes(s))
    if (unknown.length > 0) {
      console.error(`✘ 未知阶段：${unknown.join(', ')}（可用：${STAGES.join(', ')}）`)
      return 2
    }
  }
  const out = typeof flags.out === 'string' ? resolve(flags.out) : join(dir, 'lceda-forge-out')
  const offline = flags.offline === true || flags.demo === true
  let connector = null
  try {
    if (!offline) {
      const { createConnector } = await import('./connector/index.js')
      connector = createConnector({
        prefer: typeof flags.backend === 'string' ? flags.backend : 'auto',
        exe: typeof flags.exe === 'string' ? flags.exe : undefined,
      })
      const d = await connector.doctor()
      if (!d.ok && d.recoverable === true && flags['no-open'] !== true) {
        await connector.openSession()
      }
      if (!d.ok && flags['allow-offline'] !== true) {
        console.error(`✘ EDA 未连接：${d.error ?? ''}（加 --offline 只跑纯文件阶段，或 --allow-offline 自动降级）`)
        return 2
      }
      if (!d.ok) connector = null
    }
    const { runPipeline, renderPipelineText } = await import('./fix/pipeline.js')
    const report = await runPipeline({
      dir, out, connector, offline: connector === null,
      skip, strict: flags.strict === true,
      sets: Number(flags.sets ?? 1) || 1,
      kind: typeof flags.kind === 'string' ? flags.kind : 'pcb',
    })
    process.stdout.write(renderPipelineText(report))
    return report.verdict.ready ? 0 : 1
  } catch (error) {
    console.error(`✘ ${error?.message ?? error}`)
    return 1
  } finally {
    connector?.close?.()
  }
}
async function cmdGenerate(flags) {
  const spec = typeof flags.spec === 'string' ? resolve(flags.spec) : null
  if (spec === null) {
    console.error('✘ 缺少 --spec <circuit.json>（电路描述文件）')
    return 2
  }
  // 文件不存在是用法错误 → 退出 2
  if (!existsSync(spec)) {
    console.error(`✘ 电路描述文件不存在：${spec}`)
    return 2
  }
  try {
    const { readFileSync, writeFileSync, mkdirSync } = await import('node:fs')
    const { dirname } = await import('node:path')
    const raw = JSON.parse(readFileSync(spec, 'utf8'))
    const { planSchematic } = await import('./generate/index.js')
    const plan = planSchematic(raw)

    console.log('')
    console.log(`  lceda-forge · 电路生成：${plan.circuit.name}`)
    console.log('  ────────────────────────────────────────────────────────')
    console.log(`  器件 ${plan.circuit.parts.length} 个 · 网络 ${Object.keys(plan.circuit.nets).length} 个`)
    for (const w of plan.validation.warnings) console.log(`  ⚠ ${w}`)
    for (const e of plan.validation.errors) console.log(`  ✘ ${e}`)
    for (const e of plan.placement.errors) console.log(`  ✘ ${e}`)
    if (!plan.ready) {
      console.log('  ────────────────────────────────────────────────────────')
      console.log('  结论：前置校验未通过，未生成代码 ✘')
      return 1
    }
    console.log('  ────────────────────────────────────────────────────────')
    const outDir = typeof flags.out === 'string' ? resolve(flags.out) : join(dirname(spec), 'generated')
    if (flags.dry !== true && flags['dry-run'] !== true) mkdirSync(outDir, { recursive: true })
    const files = { 'place.js': plan.code.place, 'wire.js': plan.code.wire, 'flags.js': plan.code.flags }
    if (flags.dry !== true && flags['dry-run'] !== true) {
      for (const [name, code] of Object.entries(files)) writeFileSync(join(outDir, name), code, 'utf8')
      writeFileSync(join(outDir, 'plan.json'), JSON.stringify({ circuit: plan.circuit, placed: plan.placed }, null, 2), 'utf8')
    }
    console.log(`  布局（${plan.placed.length} 个器件）：`)
    for (const p of plan.placed.slice(0, 12)) console.log(`    ${p.ref.padEnd(8)} (${p.x}, ${p.y})`)
    if (plan.placed.length > 12) console.log(`    … 共 ${plan.placed.length} 个`)
    console.log(`  生成代码：${Object.keys(files).join(' / ')}${flags.dry === true ? '（预演）' : ` → ${outDir}`}`)
    console.log('  ────────────────────────────────────────────────────────')
    console.log('  结论：方案就绪 ✔（用 `lceda-forge apply --dir <generated>` 写入画板）')
    return 0
  } catch (error) {
    console.error(`✘ ${error?.message ?? error}`)
    return 1
  }
}

async function cmdApply(flags) {
  const dir = typeof flags.dir === 'string' ? resolve(flags.dir) : process.cwd()
  // 前置校验：目录与产物必须存在（否则会白等连接器超时 26s）
  if (!existsSync(dir) || !statSync(dir).isDirectory()) {
    console.error(`✘ 目录不存在或不是目录：${dir}`)
    return 2
  }
  const generated = ['place.js', 'wire.js', 'flags.js'].filter((f) => existsSync(join(dir, f)))
  if (generated.length === 0) {
    console.error(`✘ ${dir} 里没有 generate 的产物（place.js / wire.js / flags.js）`)
    console.error('提示：先运行 lceda-forge generate --spec <circuit.json> --out <dir>')
    return 2
  }
  try {
    const { readFileSync } = await import('node:fs')
    const { createConnector } = await import('./connector/index.js')
    const connector = createConnector({
      prefer: typeof flags.backend === 'string' ? flags.backend : 'auto',
      exe: typeof flags.exe === 'string' ? flags.exe : undefined,
    })
    try {
      let d = await connector.doctor()
      if (!d.ok && d.recoverable === true && flags['no-open'] !== true) await connector.openSession()
      d = await connector.doctor()
      if (!d.ok) {
        console.error(`✘ EDA 未连接：${d.error ?? ''}`)
        return 2
      }
      const steps = ['place', 'wire', 'flags'].filter((s) => flags.only === undefined || String(flags.only).split(',').includes(s))
      const results = []
      for (const step of steps) {
        const file = join(dir, `${step}.js`)
        if (!existsSync(file)) { results.push({ step, ok: false, reason: `缺少 ${file}` }); continue }
        const code = readFileSync(file, 'utf8')
        const r = await connector.invoke(code, Number(flags.timeout ?? 180000))
        results.push({ step, ok: r.ok === true, result: r.result ?? '', error: r.error ?? '' })
      }
      console.log('')
      console.log('  lceda-forge · 写入画板')
      console.log('  ────────────────────────────────────────────────────────')
      for (const r of results) {
        console.log(`  ${r.ok ? '✔' : '✘'} ${r.step.padEnd(6)} ${r.ok ? (String(r.result).slice(0, 100)) : (r.error ?? r.reason ?? '')}`)
      }
      const failed = results.filter((r) => !r.ok)
      console.log('  ────────────────────────────────────────────────────────')
      console.log(failed.length === 0 ? '  结论：已写入画板 ✔（请在编辑器里核对并保存）' : `  结论：${failed.length} 步失败 ✘`)
      return failed.length === 0 ? 0 : 1
    } finally {
      connector.close?.()
    }
  } catch (error) {
    console.error(`✘ ${error?.message ?? error}`)
    return 1
  }
}

async function cmdDiff(flags) {
  const a = typeof flags.a === 'string' ? resolve(flags.a) : null
  const b = typeof flags.b === 'string' ? resolve(flags.b) : null
  if (a === null || b === null) {
    console.error('✘ 需要 --a <旧版目录> 与 --b <新版目录>')
    return 2
  }
  // 路径不存在 → 退出 2（否则两个都不存在的目录会被判「同一版，无风险」exit 0，CI 误放行）
  for (const [label, p] of [['--a', a], ['--b', b]]) {
    if (!existsSync(p) || !statSync(p).isDirectory()) {
      console.error(`✘ ${label} 目录不存在或不是目录：${p}`)
      return 2
    }
  }
  try {
    const { diffPackages, renderDiffText } = await import('./diff/index.js')
    const d = diffPackages(a, b)
    if (flags.json === true) {
      process.stdout.write(JSON.stringify(d, null, 2) + '\n')
    } else {
      process.stdout.write(renderDiffText(d, basename(a), basename(b)))
    }
    const high = d.risks.filter((r) => r.level === 'high').length
    return high > 0 ? 1 : 0
  } catch (error) {
    console.error(`✘ ${error?.message ?? error}`)
    return 1
  }
}

async function cmdCost(flags) {
  const dir = typeof flags.dir === 'string' ? resolve(flags.dir) : process.cwd()
  // 用法错误 → 退出码 2（目录不存在不是「估算失败」）
  if (!existsSync(dir) || !statSync(dir).isDirectory()) {
    console.error(`✘ 目录不存在或不是目录：${dir}`)
    return 2
  }
  const sets = Number(flags.sets ?? 1)
  if (!Number.isFinite(sets) || sets < 1 || !Number.isInteger(sets)) {
    console.error(`✘ --sets 必须是不小于 1 的整数（收到：${flags.sets}）`)
    return 2
  }
  if (typeof flags.finish === 'string' && !['hasl', 'enig'].includes(flags.finish)) {
    console.error(`✘ --finish 只能是 hasl 或 enig（收到：${flags.finish}）`)
    return 2
  }
  try {
    const { estimateCost, renderCostText } = await import('./cost/index.js')
    const r = estimateCost(dir, { sets, finish: typeof flags.finish === 'string' ? flags.finish : 'hasl' })
    if (flags.json === true) process.stdout.write(JSON.stringify(r, null, 2) + '\n')
    else process.stdout.write(renderCostText(r))
    return r.available ? 0 : 1
  } catch (error) {
    console.error(`✘ ${error?.message ?? error}`)
    return 1
  }
}

async function cmdDoctor(flags) {
  if (flags.demo === true) {
    console.log('✔ demo 档位可用（内置演示数据）')
    return 0
  }
  const connector = createConnector({
    prefer: typeof flags.backend === 'string' ? flags.backend : 'auto',
    exe: typeof flags.exe === 'string' ? flags.exe : undefined,
  })
  try {
    const d = await connector.doctor()
    if (d.ok) {
      console.log(`✔ 已连接：${d.tier}${d.version ? ' · ' + d.version : ''}${d.port ? ' · :' + d.port : ''}`)
      if (Array.isArray(d.reports) && d.reports.length > 1) {
        for (const r of d.reports) console.log(`  · ${r.tier}: ${r.ok ? 'OK' : (r.error || '不可用')}`)
      }
      return 0
    }
    console.error(`✘ 未连接：${d.error ?? ''}`)
    for (const r of d.reports ?? []) console.error(`  · ${r.tier}: ${r.error || 'ok'}`)
    console.error('提示：桌面客户端请先打开工程窗口（lceda-pro open）；网页版请装 Run API Gateway 并勾选允许外部交互。')
    return 2
  } finally {
    connector.close?.()
  }
}

async function main() {
  const argv = process.argv.slice(2)
  const { flags, positional } = parseArgv(argv)
  const cmd = positional[0] ?? (flags.help === true ? 'help' : flags.version === true ? 'version' : 'help')

  // 子命令的 --help / -h → 打印全局帮助 + 该命令的可用选项，退出 0
  if (flags.help === true || flags.h === true || positional.includes('-h')) {
    console.log(HELP)
    const allowed = KNOWN_FLAGS[cmd]
    if (allowed !== undefined && cmd !== 'help') {
      console.log(`\n${cmd} 可用选项：`)
      console.log(`  ${allowed.map((f) => '--' + f).join(' ')}`)
    }
    return 0
  }

  // 未知选项 → 退出码 2（避免打错选项静默走错分支）
  const bad = unknownFlag(cmd, flags)
  if (bad !== null) {
    const allowed = KNOWN_FLAGS[cmd] ?? []
    console.error(`✘ ${cmd} 不认识选项 --${bad}`)
    if (allowed.length > 0) console.error(`可用：${allowed.map((f) => '--' + f).join(' ')}`)
    console.error(`提示：${cmd} --help 查看该命令的选项`)
    return 2
  }
  // 多余的位置参数也提示（避免 `check 某目录` 被静默忽略）
  if (positional.length > 1 && KNOWN_FLAGS[cmd] !== undefined) {
    console.error(`✘ ${cmd} 不接受位置参数：${positional.slice(1).join(' ')}（请用 --dir 等选项）`)
    return 2
  }

  switch (cmd) {
    case 'check': return cmdCheck(flags)
    case 'export': return cmdExport(flags)
    case 'doctor': return cmdDoctor(flags)
    case 'order': return cmdOrder(flags)
    case 'cart': return cmdCart(flags)
    case 'fix': return cmdFix(flags)
    case 'pipeline': return cmdPipeline(flags)
    case 'generate': return cmdGenerate(flags)
    case 'apply': return cmdApply(flags)
    case 'diff': return cmdDiff(flags)
    case 'cost': return cmdCost(flags)
    case 'verify': {
      const c = await cmdCheck(flags)
      if (c !== 0) return c
      return cmdExport(flags)
    }
    case 'list': {
      for (const c of listChecks()) console.log(`${c.id.padEnd(10)} ${c.title}  [${c.kind}]`)
      return 0
    }
    case 'version': console.log(VERSION); return 0
    case 'help':
    default:
      if (cmd !== 'help') console.error(`未知命令：${cmd}\n`)
      console.log(HELP)
      return cmd === 'help' ? 0 : 2
  }
}

main()
  .then((code) => { process.exitCode = code })
  .catch((error) => {
    console.error(`✘ 未捕获错误：${error?.stack ?? error}`)
    process.exitCode = 2
  })
