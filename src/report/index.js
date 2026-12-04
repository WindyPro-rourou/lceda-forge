/**
 * 报告渲染：终端 / Markdown / JSON / JUnit XML。
 *
 * 为什么要 JUnit：GitHub Actions / Jenkins / GitLab 都能直接消费 JUnit 报告，
 * 这样「哪条 DRC 违规」会像单元测试失败一样显示在 PR 里。
 */

const ICON = { pass: '✔', fail: '✘', skip: '–', error: '!' }

/** 终端文本。 */
export function renderText(results, summary) {
  const lines = []
  lines.push('')
  lines.push('  lceda-forge · PCB 工程校验')
  lines.push('  ' + '─'.repeat(56))
  for (const r of results) {
    const icon = ICON[r.status] ?? '?'
    lines.push(`  ${icon} ${r.title.padEnd(24, ' ')} ${r.summary}`)
    for (const f of r.findings ?? []) {
      lines.push(`      ${f.level === 'error' ? '×' : '·'} ${f.message}${f.detail ? '  [' + f.detail + ']' : ''}`)
    }
  }
  lines.push('  ' + '─'.repeat(56))
  lines.push(`  合计 ${summary.total} 项：通过 ${summary.pass} · 失败 ${summary.fail} · 跳过 ${summary.skip} · 错误 ${summary.error}`)
  lines.push(`  结论：${summary.ok ? '通过 ✔' : '不通过 ✘'}`)
  lines.push('')
  return lines.join('\n')
}

/** Markdown（适合贴 PR / issue）。 */
export function renderMarkdown(results, summary, meta = {}) {
  const lines = []
  lines.push('# PCB 工程校验报告')
  lines.push('')
  if (meta.project) lines.push(`- 工程：\`${meta.project}\``)
  if (meta.tier) lines.push(`- 接入档位：\`${meta.tier}\``)
  lines.push(`- 生成时间：${new Date().toISOString()}`)
  lines.push(`- 结论：**${summary.ok ? 'PASS' : 'FAIL'}**（通过 ${summary.pass} / 失败 ${summary.fail} / 跳过 ${summary.skip} / 错误 ${summary.error}）`)
  lines.push('')
  lines.push('| 状态 | 检查项 | 结论 |')
  lines.push('| --- | --- | --- |')
  for (const r of results) {
    lines.push(`| ${ICON[r.status] ?? '?'} | ${r.title} | ${escapePipes(r.summary)} |`)
  }
  const withFindings = results.filter((r) => (r.findings ?? []).length > 0)
  if (withFindings.length > 0) {
    lines.push('')
    lines.push('## 明细')
    for (const r of withFindings) {
      lines.push('')
      lines.push(`### ${ICON[r.status]} ${r.title}`)
      for (const f of r.findings) {
        lines.push(`- ${f.level === 'error' ? '**错误**' : '警告'}：${f.message}${f.detail ? `（\`${f.detail}\`）` : ''}`)
      }
    }
  }
  lines.push('')
  return lines.join('\n')
}

/** JUnit XML（CI 原生消费）。 */
export function renderJUnit(results, summary) {
  const esc = (s) => String(s ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  const cases = []
  for (const r of results) {
    const name = esc(r.id)
    const cls = esc('lceda-forge')
    if (r.status === 'fail' || r.status === 'error') {
      const msg = esc((r.findings ?? []).map((f) => f.message).join('; ') || r.summary)
      cases.push(`    <testcase classname="${cls}" name="${name}"><failure message="${msg}">${esc(r.summary)}</failure></testcase>`)
    } else if (r.status === 'skip') {
      cases.push(`    <testcase classname="${cls}" name="${name}"><skipped message="${esc(r.summary)}"/></testcase>`)
    } else {
      cases.push(`    <testcase classname="${cls}" name="${name}"/>`)
    }
  }
  return `<?xml version="1.0" encoding="UTF-8"?>
<testsuites name="lceda-forge" tests="${summary.total}" failures="${summary.fail + summary.error}" skipped="${summary.skip}">
  <testsuite name="pcb-checks" tests="${summary.total}" failures="${summary.fail + summary.error}" skipped="${summary.skip}">
${cases.join('\n')}
  </testsuite>
</testsuites>
`
}

export function renderJson(results, summary, meta = {}) {
  return JSON.stringify({ meta, summary, results }, null, 2) + '\n'
}

const escapePipes = (s) => String(s ?? '').replace(/\|/g, '\\|')
