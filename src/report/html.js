/**
 * HTML 可视化报告：把检查结果渲染成单文件 HTML（无外链、无 JS 依赖）。
 *
 * 用途：
 *  - 评审/交付时直接打开看，不用装 CLI
 *  - 可作为 CI artifact 存档
 *  - 单文件，可邮件/IM 发送
 *
 * 设计约束：内联 CSS、无外部资源、打印友好、响应式。
 */
import { escapeHtml } from './html-escape.js'

const STATUS = {
  pass: { mark: '✔', label: '通过', cls: 'ok' },
  fail: { mark: '✘', label: '失败', cls: 'bad' },
  error: { mark: '!', label: '错误', cls: 'bad' },
  skip: { mark: '–', label: '跳过', cls: 'skip' },
}

/**
 * 渲染检查报告 HTML。
 * @param {Array} results runChecks 的结果
 * @param {object} summary summarize 的结果
 * @param {object} meta { project, tier, generatedAt }
 */
export function renderHtml(results, summary, meta = {}) {
  const rows = results.map((r) => {
    const s = STATUS[r.status] ?? STATUS.skip
    const findings = (r.findings ?? []).slice(0, 12).map((f) => {
      const cls = f.level === 'error' ? 'bad' : f.level === 'warn' ? 'warn' : 'info'
      return `<li class="${cls}">${escapeHtml(f.message)}${f.detail ? `<span class="detail">${escapeHtml(String(f.detail))}</span>` : ''}</li>`
    }).join('')
    const more = (r.findings ?? []).length > 12 ? `<li class="more">… 共 ${r.findings.length} 条</li>` : ''
    return `<tr class="${s.cls}">
  <td class="id">${escapeHtml(r.id)}</td>
  <td class="st"><span class="badge ${s.cls}">${s.mark} ${s.label}</span></td>
  <td class="sum">${escapeHtml(r.summary ?? '')}${findings ? `<ul class="findings">${findings}${more}</ul>` : ''}</td>
</tr>`
  }).join('\n')

  const total = summary.pass + summary.fail + summary.error + summary.skip
  const pct = (n) => (total === 0 ? 0 : Math.round((n / total) * 100))
  const verdict = summary.fail === 0 && summary.error === 0
  const gen = meta.generatedAt ?? new Date().toISOString()

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>lceda-forge 校验报告</title>
<style>
:root { --ok:#16a34a; --bad:#dc2626; --warn:#d97706; --info:#2563eb; --skip:#94a3b8;
        --bg:#f8fafc; --fg:#0f172a; --card:#fff; --line:#e2e8f0; --accent:#0ea5e9; }
* { box-sizing: border-box; }
body { margin:0; padding:24px; background:var(--bg); color:var(--fg);
       font:14px/1.6 -apple-system,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif; }
.wrap { max-width:1180px; margin:0 auto; }
header { background:var(--card); border:1px solid var(--line); border-left:4px solid var(--accent);
         border-radius:10px; padding:20px 24px; margin-bottom:20px; }
h1 { margin:0 0 6px; font-size:20px; }
h2 { margin:24px 0 12px; font-size:16px; }
.meta { color:#64748b; font-size:13px; }
.meta code { background:#f1f5f9; padding:2px 6px; border-radius:4px; }
.verdict { margin-top:14px; padding:12px 16px; border-radius:8px; font-weight:600; }
.verdict.ok { background:#dcfce7; color:#14532d; border:1px solid #86efac; }
.verdict.bad { background:#fee2e2; color:#7f1d1d; border:1px solid #fca5a5; }
.cards { display:grid; grid-template-columns:repeat(auto-fit,minmax(150px,1fr)); gap:12px; margin-bottom:20px; }
.card { background:var(--card); border:1px solid var(--line); border-radius:10px; padding:14px 16px; }
.card .n { font-size:26px; font-weight:700; line-height:1.2; }
.card .l { color:#64748b; font-size:12px; }
.card.ok .n { color:var(--ok); } .card.bad .n { color:var(--bad); }
.card.warn .n { color:var(--warn); } .card.skip .n { color:var(--skip); }
.bar { height:8px; background:#e2e8f0; border-radius:4px; overflow:hidden; display:flex; margin-bottom:20px; }
.bar i { display:block; height:100%; }
.bar .ok { background:var(--ok); } .bar .bad { background:var(--bad); }
.bar .skip { background:var(--skip); }
table { width:100%; border-collapse:collapse; background:var(--card);
        border:1px solid var(--line); border-radius:10px; overflow:hidden; }
th, td { padding:10px 12px; text-align:left; border-bottom:1px solid var(--line); vertical-align:top; }
th { background:#f1f5f9; font-size:12px; text-transform:uppercase; color:#475569; letter-spacing:.04em; }
tr:last-child td { border-bottom:none; }
td.id { font-family:ui-monospace,Menlo,Consolas,monospace; font-size:12px; white-space:nowrap; color:#334155; }
td.st { width:92px; }
.badge { display:inline-block; padding:2px 8px; border-radius:999px; font-size:12px; font-weight:600; white-space:nowrap; }
.badge.ok { background:#dcfce7; color:#166534; }
.badge.bad { background:#fee2e2; color:#991b1b; }
.badge.skip { background:#f1f5f9; color:#64748b; }
ul.findings { margin:8px 0 0; padding-left:18px; font-size:13px; }
ul.findings li { margin:2px 0; }
ul.findings li.bad { color:#991b1b; }
ul.findings li.warn { color:#92400e; }
ul.findings li.info { color:#1e40af; }
ul.findings li.more { color:#94a3b8; list-style:none; margin-left:-18px; }
.detail { display:block; color:#94a3b8; font-size:12px; font-family:ui-monospace,Menlo,Consolas,monospace;
          word-break:break-all; }
footer { margin-top:24px; color:#94a3b8; font-size:12px; text-align:center; }
@media print { body { padding:0; background:#fff; } .card, table, header { break-inside:avoid; } }
</style>
</head>
<body>
<div class="wrap">
<header>
  <h1>lceda-forge · PCB 工程校验报告</h1>
  <div class="meta">
    工程：<code>${escapeHtml(String(meta.project ?? '—'))}</code>
    ${meta.tier ? ` · 接入档位：<code>${escapeHtml(String(meta.tier))}</code>` : ''}
    · 生成时间：<code>${escapeHtml(gen)}</code>
  </div>
  <div class="verdict ${verdict ? 'ok' : 'bad'}">
    ${verdict ? `✔ 全部通过（${summary.pass} 项）` : `✘ 有 ${summary.fail + summary.error} 项未通过`}
  </div>
</header>

<div class="cards">
  <div class="card ok"><div class="n">${summary.pass}</div><div class="l">通过（${pct(summary.pass)}%）</div></div>
  <div class="card bad"><div class="n">${summary.fail}</div><div class="l">失败（${pct(summary.fail)}%）</div></div>
  <div class="card warn"><div class="n">${summary.error}</div><div class="l">错误（${pct(summary.error)}%）</div></div>
  <div class="card skip"><div class="n">${summary.skip}</div><div class="l">跳过（${pct(summary.skip)}%）</div></div>
  <div class="card"><div class="n">${total}</div><div class="l">检查项总数</div></div>
</div>

<div class="bar">
  <i class="ok" style="width:${pct(summary.pass)}%"></i>
  <i class="bad" style="width:${pct(summary.fail + summary.error)}%"></i>
  <i class="skip" style="width:${pct(summary.skip)}%"></i>
</div>

<h2>明细</h2>
<table>
<thead><tr><th>检查项</th><th>状态</th><th>说明</th></tr></thead>
<tbody>
${rows}
</tbody>
</table>

<footer>由 lceda-forge 生成 · 纯文件检查不依赖 EDA 连接</footer>
</div>
</body>
</html>
`
}

/**
 * 渲染流水线报告 HTML。
 * @param {object} report runPipeline 的结果
 */
export function renderPipelineHtml(report) {
  const stageRows = report.stages.map((s) => {
    const mark = s.skipped === true ? 'skip' : (s.ok ? 'ok' : 'bad')
    const label = s.skipped === true ? '跳过' : (s.ok ? '成功' : '失败')
    return `<tr class="${mark}">
  <td class="id">${escapeHtml(s.id)}</td>
  <td class="st"><span class="badge ${mark}">${mark === 'ok' ? '✔' : mark === 'bad' ? '✘' : '–'} ${label}</span></td>
  <td class="sum">${escapeHtml(String(s.summary ?? ''))}</td>
</tr>`
  }).join('\n')

  const check = report.stages.find((s) => s.id === 'check')
  const checkRows = (check?.results ?? []).map((r) => {
    const s = STATUS[r.status] ?? STATUS.skip
    return `<tr class="${s.cls}">
  <td class="id">${escapeHtml(r.id)}</td>
  <td class="st"><span class="badge ${s.cls}">${s.mark} ${s.label}</span></td>
  <td class="sum">${escapeHtml(r.summary ?? '')}</td>
</tr>`
  }).join('\n')

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>lceda-forge 流水线报告</title>
<style>
:root { --ok:#16a34a; --bad:#dc2626; --warn:#d97706; --info:#2563eb; --skip:#94a3b8;
        --bg:#f8fafc; --fg:#0f172a; --card:#fff; --line:#e2e8f0; --accent:#0ea5e9; }
* { box-sizing: border-box; }
body { margin:0; padding:24px; background:var(--bg); color:var(--fg);
       font:14px/1.6 -apple-system,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif; }
.wrap { max-width:1180px; margin:0 auto; }
header { background:var(--card); border:1px solid var(--line); border-left:4px solid var(--accent);
         border-radius:10px; padding:20px 24px; margin-bottom:20px; }
h1 { margin:0 0 6px; font-size:20px; }
h2 { margin:24px 0 12px; font-size:16px; }
.meta { color:#64748b; font-size:13px; }
.meta code { background:#f1f5f9; padding:2px 6px; border-radius:4px; }
.verdict { margin-top:14px; padding:12px 16px; border-radius:8px; font-weight:600; }
.verdict.ok { background:#dcfce7; color:#14532d; border:1px solid #86efac; }
.verdict.bad { background:#fee2e2; color:#7f1d1d; border:1px solid #fca5a5; }
.verdict .why { display:block; font-weight:400; font-size:13px; margin-top:4px; opacity:.9; }
table { width:100%; border-collapse:collapse; background:var(--card);
        border:1px solid var(--line); border-radius:10px; overflow:hidden; }
th, td { padding:10px 12px; text-align:left; border-bottom:1px solid var(--line); vertical-align:top; }
th { background:#f1f5f9; font-size:12px; text-transform:uppercase; color:#475569; letter-spacing:.04em; }
tr:last-child td { border-bottom:none; }
td.id { font-family:ui-monospace,Menlo,Consolas,monospace; font-size:12px; white-space:nowrap; color:#334155; }
td.st { width:92px; }
.badge { display:inline-block; padding:2px 8px; border-radius:999px; font-size:12px; font-weight:600; white-space:nowrap; }
.badge.ok { background:#dcfce7; color:#166534; }
.badge.bad { background:#fee2e2; color:#991b1b; }
.badge.skip { background:#f1f5f9; color:#64748b; }
footer { margin-top:24px; color:#94a3b8; font-size:12px; text-align:center; }
@media print { body { padding:0; background:#fff; } table, header { break-inside:avoid; } }
</style>
</head>
<body>
<div class="wrap">
<header>
  <h1>lceda-forge · 流水线报告</h1>
  <div class="meta">
    工程：<code>${escapeHtml(String(report.meta.project ?? '—'))}</code>
    · 输出：<code>${escapeHtml(String(report.meta.out ?? '—'))}</code>
    · 模式：<code>${report.meta.offline ? '离线（纯文件）' : '连接编辑器'}</code>
    · 套数：<code>${escapeHtml(String(report.meta.sets ?? 1))}</code>
  </div>
  <div class="verdict ${report.verdict.ready ? 'ok' : 'bad'}">
    ${report.verdict.ready ? '✔ 可以提交制造' : '✘ 暂不可提交'}
    <span class="why">${escapeHtml(report.verdict.reason ?? '')}</span>
  </div>
</header>

<h2>阶段</h2>
<table>
<thead><tr><th>阶段</th><th>结果</th><th>说明</th></tr></thead>
<tbody>
${stageRows}
</tbody>
</table>

${checkRows ? `<h2>校验明细</h2>
<table>
<thead><tr><th>检查项</th><th>状态</th><th>说明</th></tr></thead>
<tbody>
${checkRows}
</tbody>
</table>` : ''}

<footer>由 lceda-forge 生成</footer>
</div>
</body>
</html>
`
}
