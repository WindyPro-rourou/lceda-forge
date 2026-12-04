/**
 * 流水线编排：把「检查 → 修复 → 再检查 → 导出 → 购物车 → 下单链接」串成一条命令。
 *
 * 设计：
 *  - 每个阶段独立可跳（`--skip export,cart`）
 *  - 阶段失败不阻断后续（除 `--strict` 外），最终给出**可提交性判定**
 *  - 产物落在 `<out>/` 下，附带 `pipeline-report.json` 与 `pipeline-report.md`
 */
import { mkdirSync, writeFileSync, copyFileSync, existsSync } from 'node:fs'
import { renderPipelineHtml } from '../report/html.js'
import { join, basename, extname } from 'node:path'
import { runChecks, summarize } from '../checks/index.js'
import { renderMarkdown, renderJson } from '../report/index.js'
import { runFixes, OUT_DIR as FIX_DIR } from './index.js'
import { scanFiles } from '../checks/deliverable.js'

/** 流水线阶段定义（顺序即执行顺序）。 */
export const STAGES = [
  { id: 'check', title: '设计校验', skippable: false },
  { id: 'fix', title: '自动修复', skippable: true },
  { id: 'recheck', title: '修复后复检', skippable: true },
  { id: 'export', title: '导出制造交付包', skippable: true },
  { id: 'cart', title: '生成购物车 CSV', skippable: true },
  { id: 'order', title: '生成下单链接', skippable: true },
]

/**
 * 交付前必须清零的检查项（其余只作为警告）。
 *
 * **评审（第 8 轮）发现的严重问题**：`connectivity` 不在阻断集，导致
 * 样本 A 有**真实 GND 断网**（9 个焊盘不在任何实际铜皮内）时，
 * pipeline 仍判「可以提交制造 ✔」—— 这是安全性缺陷：
 * 断网 = 虚焊/开路，板子做出来就是坏的。
 *
 * 补进阻断集：`connectivity`（物理连通性）、`erc`（电气规则）、
 * `version`（交付版本唯一性 —— 两份内容不同的源工程是真实事故）。
 */
export const BLOCKING = new Set([
  'drc', 'netlist', 'net-pcb', 'drill-dedup', 'drill-count', 'deliverable', 'bom-pnp', 'format',
  'connectivity', // 物理连通性：断网 = 虚焊/开路，必须阻断
  'erc', // 电气规则：电源短路、LED 无限流
  'version', // 交付版本唯一性：两份内容不同的源工程
])

/**
 * 复检阶段实际会跑的阻断项（= BLOCKING 去掉离线跑不了的 api 类）。
 *
 * **评审（第 9 轮）**：`finish()` 需要知道哪些阻断项「复检没跑」，
 * 才能把初次检查的结果并进来 —— 否则在线模式下 drc/netlist/net-pcb 的失败
 * 会被静默丢弃（实测 DRC 42 违规 → VERDICT blocking 里无 drc）。
 */
export const RECHECK_RUNS = new Set([...BLOCKING].filter((id) => !['drc', 'netlist', 'net-pcb'].includes(id)))

/**
 * @param {object} opts
 * @param {string} opts.dir 工程/交付目录
 * @param {string} opts.out 输出目录
 * @param {object} [opts.connector] 连接器（api 类检查/导出需要）
 * @param {boolean} [opts.offline] 只跑纯文件阶段
 * @param {string[]} [opts.skip] 跳过的阶段 id
 * @param {boolean} [opts.strict] 任一阶段失败即中止
 * @param {number} [opts.sets] 套数（购物车用）
 * @param {string} [opts.kind] 下单种类
 * @param {function} [opts.onStage] 阶段回调 (stage, result) => void
 */
export async function runPipeline(opts = {}) {
  const dir = opts.dir ?? process.cwd()
  const out = opts.out ?? join(dir, 'lceda-forge-out')
  const skip = new Set(Array.isArray(opts.skip) ? opts.skip : [])
  const strict = opts.strict === true
  const offline = opts.offline === true
  const stages = []
  const ctx = { dir, out, connector: opts.connector, offline, sets: opts.sets ?? 1, kind: opts.kind ?? 'pcb' }

  mkdirSync(out, { recursive: true })

  // ── 1) check ──
  if (!skip.has('check')) {
    const results = await runChecks({ connector: offline ? undefined : opts.connector, cwd: dir, config: opts.config ?? {} })
    const summary = summarize(results)
    const blocking = results.filter((r) => BLOCKING.has(r.id) && (r.status === 'fail' || r.status === 'error'))
    stages.push({
      id: 'check', title: '设计校验', ok: summary.fail === 0 && summary.error === 0,
      summary: `通过 ${summary.pass} · 失败 ${summary.fail} · 跳过 ${summary.skip} · 错误 ${summary.error}`,
      blocking: blocking.map((r) => r.id),
      detail: results.map((r) => ({ id: r.id, status: r.status, summary: r.summary })),
      results, checkSummary: summary,
    })
    if (strict && blocking.length > 0) return finish(stages, ctx, { aborted: 'check' })
  }

  // ── 2) fix ──
  let fixDir = dir
  let fixResults = []
  if (!skip.has('fix')) {
    fixResults = runFixes({ dir, outDir: join(out, FIX_DIR), dryRun: false })
    const applied = fixResults.filter((f) => f.applied)
    if (applied.length > 0) fixDir = join(out, FIX_DIR)
    stages.push({
      id: 'fix', title: '自动修复', ok: true,
      summary: applied.length === 0 ? '无需修复' : `修复 ${applied.length} 项：${applied.map((f) => f.title).join('、')}`,
      detail: fixResults.map((f) => ({ id: f.id, applied: f.applied, changes: f.changes, skipped: f.skipped, output: f.output })),
      fixDir: applied.length > 0 ? fixDir : null,
    })
  }

  // ── 3) recheck ──
  if (!skip.has('recheck') && fixDir !== dir) {
    // 「修复后」视图 = 原目录**减去**被修复产物取代的文件，**加上**修复产物
    const { supersededNames } = await import('./index.js')
    const { clearZipCache } = await import('../checks/deliverable.js')
    // 复检视图里没有原始 zip，但进程级缓存可能还留着旧展开目录
    clearZipCache()
    const superseded = supersededNames(fixResults)
    const merged = join(out, 'recheck-view')
    mkdirSync(merged, { recursive: true })
    const fixed = scanFiles(fixDir, 0, [], { expandZips: false })
    // 修复产物里已经带了完整 gerber/ 目录 → 原始 Gerber zip 要让位
    const fixedHasGerberDir = fixed.some((f) => /gerber/i.test(f.path) || /\.(gtl|gbl|gko|drl)$/i.test(f.name))
    for (const f of scanFiles(dir, 0, [], { expandZips: false })) {
      if (superseded.has(f.name.toLowerCase())) continue
      // 同主体但不同扩展名的旧 PnP/BOM 也要让位给修复产物
      const stem = basename(f.name, extname(f.name)).toLowerCase()
      if ([...fixed].some((x) => basename(x.name, extname(x.name)).toLowerCase().replace(/_(merged|fixed)$/i, '') === stem)) continue
      // 修复产物已含完整 Gerber → 跳过原 Gerber zip（它里面是旧的 DRL）
      if (fixedHasGerberDir && extname(f.name).toLowerCase() === '.zip' && /gerber|ger|cam/i.test(f.name)) continue
      const target = join(merged, basename(f.path))
      if (!existsSync(target)) { try { copyFileSync(f.path, target) } catch { /* ignore */ } }
    }
    for (const f of fixed) {
      const target = join(merged, basename(f.path))
      try { copyFileSync(f.path, target) } catch { /* ignore */ }
    }
    // **评审（第 8 轮）**：复检原先只跑 3 项（drill-dedup / bom-pnp / version），
    // 而 `connectivity` 压根不在其中 —— 初次检查发现的真实断网在复检里「消失」，
    // pipeline 判「可以提交制造」✔。这是安全性缺陷。
    // → 复检跑全部**能离线跑的阻断项**（RECHECK_RUNS）。
    // api 类（drc / netlist / net-pcb）离线跑不了，由 finish() 从初次检查并入。
    const results = await runChecks({ connector: undefined, cwd: merged, config: opts.config ?? {}, only: [...RECHECK_RUNS] })
    const summary = summarize(results)
    const blocking = results.filter((r) => BLOCKING.has(r.id) && (r.status === 'fail' || r.status === 'error'))
    // **评审 MEDIUM-4（代码 bug）**：旧实现只要 `summary.fail > 0` 就无条件把原因写成
    // 「version 需人工确认保留哪份」—— 与实际失败项无关。
    // 实测 connectivity 失败时也显示 version，文档照抄了这个 bug 所以连带失实。
    // → 改为列出**实际失败项**。
    const failed = results.filter((r) => r.status === 'fail' || r.status === 'error')
    const failNote = failed.length > 0
      ? `（${failed.map((r) => r.id).join(' / ')} 未清零）`
      : ''
    stages.push({
      id: 'recheck', title: '修复后复检', ok: summary.fail === 0,
      summary: `复检 ${results.length} 项：通过 ${summary.pass} · 失败 ${summary.fail}${failNote}`,
      detail: results.map((r) => ({ id: r.id, status: r.status, summary: r.summary, findings: r.findings })),
      results, checkSummary: summary, blocking: blocking.map((r) => r.id), view: merged,
    })
  }

  // ── 4) export ──
  if (!skip.has('export') && !offline && ctx.connector !== undefined) {
    try {
      const { exportPackage } = await import('../export/index.js')
      const r = await exportPackage({ connector: ctx.connector, outDir: join(out, 'delivery') })
      stages.push({
        id: 'export', title: '导出制造交付包', ok: r.ok === true,
        summary: r.ok === true ? `已导出 ${Object.keys(r.files ?? {}).length} 类产物` : `导出失败：${r.error ?? '未知'}`,
        detail: r.files ?? {}, error: r.error ?? '',
      })
    } catch (error) {
      stages.push({ id: 'export', title: '导出制造交付包', ok: false, summary: `导出异常：${error?.message ?? error}`, detail: {} })
    }
  } else if (!skip.has('export')) {
    stages.push({ id: 'export', title: '导出制造交付包', ok: true, summary: '离线/无连接，跳过', detail: {}, skipped: true })
  }

  // ── 5) cart ──
  if (!skip.has('cart')) {
    const bom = scanFiles(dir).find((f) => /bom/i.test(f.name) && ['.xlsx', '.csv', '.tsv'].includes(extname(f.name).toLowerCase()))
    if (bom === undefined) {
      stages.push({ id: 'cart', title: '生成购物车 CSV', ok: true, summary: '没有 BOM，跳过', detail: {}, skipped: true })
    } else {
      try {
        const { cartFromBom } = await import('../cart.js')
        const target = join(out, `cart-${ctx.sets}sets.csv`)
        const r = await cartFromBom({ bomPath: bom.path, outPath: target, sets: ctx.sets })
        stages.push({
          id: 'cart', title: '生成购物车 CSV', ok: true,
          summary: `${r.lines} 个料号 · 合计 ${r.totalQty} pcs${r.skipped.length > 0 ? ` · 跳过 ${r.skipped.length} 行` : ''}`,
          detail: { path: target, lines: r.lines, totalQty: r.totalQty, skipped: r.skipped.length },
        })
      } catch (error) {
        stages.push({ id: 'cart', title: '生成购物车 CSV', ok: false, summary: `失败：${error?.message ?? error}`, detail: {} })
      }
    }
  }

  // ── 6) order ──
  if (!skip.has('order') && !offline && ctx.connector !== undefined) {
    try {
      const { getOrderUrl, ORDER_KINDS } = await import('../order.js')
      if (!ORDER_KINDS.includes(ctx.kind)) {
        stages.push({ id: 'order', title: '生成下单链接', ok: false, summary: `未知下单种类 ${ctx.kind}`, detail: {} })
      } else {
        const r = await getOrderUrl({ connector: ctx.connector, kind: ctx.kind })
        stages.push({
          id: 'order', title: '生成下单链接', ok: r.ok === true,
          summary: r.ok === true ? `${ctx.kind}：${r.url}` : `无法生成（${r.error ?? '当前板不满足下单条件'}）`,
          detail: r,
        })
      }
    } catch (error) {
      stages.push({ id: 'order', title: '生成下单链接', ok: false, summary: `异常：${error?.message ?? error}`, detail: {} })
    }
  } else if (!skip.has('order')) {
    stages.push({ id: 'order', title: '生成下单链接', ok: true, summary: '离线/无连接，跳过', detail: {}, skipped: true })
  }

  return finish(stages, ctx, {})
}

/** 收尾：写报告、给判定。 */
function finish(stages, ctx, extra) {
  const check = stages.find((s) => s.id === 'check')
  const recheck = stages.find((s) => s.id === 'recheck')
  // 阻断项判定：
  //
  // **评审（第 9 轮）发现的安全性缺陷**：旧实现 `const source = recheck ?? check`
  // 只认复检结果，而复检**剔除了 drc / netlist / net-pcb**（api 类，离线跑不了）。
  // 于是只要有任何 fixer 生效（触发复检），在线模式下的 DRC 失败就**永远不进 verdict**。
  // 实测（mock connector 返回 DRC 42 条违规）：
  //   CHECK blocking: drc,drill-dedup,bom-pnp,connectivity
  //   RECHECK ids: ...（无 drc）
  //   VERDICT blocking: connectivity  ← drc 被吞掉
  // 样本 A 之所以还判 ✘ 纯粹因为 connectivity 恰好也失败；
  // 一旦 connectivity 修好，pipeline 就会对「DRC 42 违规」的板子判「可以提交制造 ✔」。
  //
  // 修法：取 check 与 recheck 阻断项的**并集** —— 复检能覆盖的以复检为准（修复后状态），
  // 复检覆盖不到的（api 类）沿用初次检查结果。
  const recheckBlocking = new Set(recheck?.blocking ?? [])
  const checkBlocking = check?.blocking ?? []
  const blocking = [
    ...recheckBlocking,
    // 初次检查里阻断、但复检没跑的项（api 类：drc / netlist / net-pcb）
    ...checkBlocking.filter((id) => !recheckBlocking.has(id) && !RECHECK_RUNS.has(id)),
  ]
  const failedStages = stages.filter((s) => !s.ok && s.id !== 'check' && s.id !== 'recheck')
  // manual：需人工确认的项（与 blocking 可以有交集 —— 阻断的同时也提示人工确认）
  const srcResults = [...(check?.results ?? []), ...(recheck?.results ?? [])]
  const seenManual = new Set()
  const manual = srcResults.filter((r) => {
    if (!MANUAL_REVIEW.has(r.id) || r.status !== 'fail') return false
    if (seenManual.has(r.id)) return false
    seenManual.add(r.id)
    return true
  })
  const ready = blocking.length === 0 && failedStages.length === 0
  const verdict = {
    ready,
    blocking,
    failedStages: failedStages.map((s) => s.id),
    manual: manual.map((r) => r.id),
    reason: ready
      ? (manual.length > 0 ? `阻断项已清零；${manual.length} 项需人工确认（${manual.map((r) => r.id).join(', ')}）` : '阻断项已清零，关键阶段全部成功 —— 可以提交制造')
      : blocking.length > 0
        ? `还有 ${blocking.length} 个阻断项未清零：${blocking.join(', ')}`
        : `${failedStages.length} 个阶段失败：${failedStages.map((s) => s.id).join(', ')}`,
  }

  const meta = { project: ctx.dir, out: ctx.out, offline: ctx.offline, sets: ctx.sets, kind: ctx.kind }
  const report = { meta, verdict, stages }
  try {
    writeFileSync(join(ctx.out, 'pipeline-report.json'), JSON.stringify(report, null, 2), 'utf8')
    writeFileSync(join(ctx.out, 'pipeline-report.md'), renderPipelineMarkdown(report), 'utf8')
    // HTML 可视化报告（README 承诺过；评审指出此前未实现）
    writeFileSync(join(ctx.out, 'pipeline-report.html'), renderPipelineHtml(report), 'utf8')
  } catch { /* 报告写不出来不影响判定 */ }

  return { ...report, aborted: extra.aborted ?? null }
}

/** 需人工判断、不算阻断的检查项。 */
export const MANUAL_REVIEW = new Set(['version', 'erc', 'courtyard', 'dfm', 'design-rule', 'via-dfm'])

/** 流水线 Markdown 报告。 */
export function renderPipelineMarkdown(report) {
  const lines = []
  lines.push('# lceda-forge 流水线报告')
  lines.push('')
  lines.push(`- 工程目录：\`${report.meta.project}\``)
  lines.push(`- 输出目录：\`${report.meta.out}\``)
  lines.push(`- 模式：${report.meta.offline ? '离线（纯文件）' : '连接编辑器'}`)
  lines.push('')
  lines.push('## 结论')
  lines.push('')
  lines.push(report.verdict.ready ? '✅ **可以提交制造**' : `❌ **暂不可提交**：${report.verdict.reason}`)
  lines.push('')
  lines.push('## 阶段')
  lines.push('')
  lines.push('| 阶段 | 结果 | 说明 |')
  lines.push('|---|---|---|')
  for (const s of report.stages) {
    const mark = s.skipped === true ? '⏭' : (s.ok ? '✅' : '❌')
    lines.push(`| ${s.title} | ${mark} | ${String(s.summary ?? '').replace(/\|/g, '\\|')} |`)
  }
  lines.push('')
  const check = report.stages.find((s) => s.id === 'check')
  if (check !== undefined && Array.isArray(check.results)) {
    lines.push('## 校验明细')
    lines.push('')
    lines.push('| 检查项 | 状态 | 说明 |')
    lines.push('|---|---|---|')
    for (const r of check.results) {
      const mark = r.status === 'pass' ? '✅' : r.status === 'fail' ? '❌' : r.status === 'error' ? '⚠' : '⏭'
      lines.push(`| ${r.id} | ${mark} | ${String(r.summary ?? '').replace(/\|/g, '\\|')} |`)
    }
    lines.push('')
  }
  return lines.join('\n') + '\n'
}

/** 文本渲染（CLI 用）。 */
export function renderPipelineText(report) {
  const lines = []
  lines.push('')
  lines.push('  lceda-forge · 流水线')
  lines.push('  ────────────────────────────────────────────────────────')
  for (const s of report.stages) {
    const mark = s.skipped === true ? '–' : (s.ok ? '✔' : '✘')
    lines.push(`  ${mark} ${s.title.padEnd(14)} ${s.summary ?? ''}`)
    if (!s.ok && Array.isArray(s.detail)) {
      for (const d of s.detail.slice(0, 3)) if (d?.message) lines.push(`      × ${d.message}`)
    }
  }
  lines.push('  ────────────────────────────────────────────────────────')
  lines.push(report.verdict.ready ? '  结论：可以提交制造 ✔' : `  结论：暂不可提交 ✘`)
  if (!report.verdict.ready) lines.push(`  原因：${report.verdict.reason}`)
  lines.push(`  产物：${report.meta.out}`)
  return lines.join('\n') + '\n'
}
