/**
 * 测试案例 28：HTML 可视化报告
 *
 * 约束：单文件、无外链、无 JS、响应式、打印友好、XSS 安全。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderHtml, renderPipelineHtml } from '../src/report/html.js'
import { escapeHtml } from '../src/report/html-escape.js'

const results = [
  { id: 'drc', title: 'DRC', status: 'pass', summary: 'DRC 0 违规', findings: [] },
  { id: 'drill-dedup', title: '钻孔去重', status: 'fail', summary: '110 个重复坐标', findings: [
    { level: 'error', message: 'A.DRL 与 B.DRL 有 110 个相同坐标', detail: '0.045,0.025' },
    { level: 'warn', message: 'NPTH 12 ≠ 声明 5' },
  ] },
  { id: 'bom', title: 'BOM', status: 'skip', summary: '没有 BOM', findings: [] },
  { id: 'erc', title: 'ERC', status: 'error', summary: '调用失败', findings: [{ level: 'error', message: 'boom' }] },
]
const summary = { pass: 1, fail: 1, skip: 1, error: 1, ok: false }

test('case-28a: escapeHtml 转义五个危险字符', () => {
  assert.equal(escapeHtml('<script>'), '&lt;script&gt;')
  assert.equal(escapeHtml('a&b'), 'a&amp;b')
  assert.equal(escapeHtml('"x"'), '&quot;x&quot;')
  assert.equal(escapeHtml("it's"), 'it&#39;s')
  assert.equal(escapeHtml(null), '')
  assert.equal(escapeHtml(undefined), '')
})

test('case-28b: 报告是完整 HTML 文档', () => {
  const html = renderHtml(results, summary, { project: '/x/y' })
  assert.ok(html.startsWith('<!doctype html>'))
  assert.match(html, /<html lang="zh-CN">/)
  assert.match(html, /<\/html>\s*$/)
  assert.match(html, /<meta charset="utf-8">/)
  assert.match(html, /viewport/)
})

test('case-28c: 单文件 —— 无外链、无 script', () => {
  const html = renderHtml(results, summary, {})
  assert.doesNotMatch(html, /https?:\/\//, '不应有外链资源')
  assert.doesNotMatch(html, /<script/i, '不应有 JS')
  assert.match(html, /<style>/, 'CSS 必须内联')
  assert.match(html, /@media print/, '应打印友好')
})

test('case-28d: 统计卡与进度条数值正确', () => {
  const html = renderHtml(results, summary, {})
  assert.match(html, /<div class="n">1<\/div><div class="l">通过（25%）<\/div>/)
  assert.match(html, /<div class="n">1<\/div><div class="l">失败（25%）<\/div>/)
  assert.match(html, /<div class="n">4<\/div><div class="l">检查项总数<\/div>/)
  assert.match(html, /class="ok" style="width:25%"/)
})

test('case-28e: 结论在有失败时为红', () => {
  const bad = renderHtml(results, summary, {})
  assert.match(bad, /verdict bad/)
  assert.match(bad, /有 2 项未通过/)
  const good = renderHtml([{ id: 'x', status: 'pass', summary: 'ok', findings: [] }], { pass: 1, fail: 0, error: 0, skip: 0, ok: true }, {})
  assert.match(good, /verdict ok/)
  assert.match(good, /全部通过/)
})

test('case-28f: findings 渲染并按级别着色', () => {
  const html = renderHtml(results, summary, {})
  assert.match(html, /A\.DRL 与 B\.DRL 有 110 个相同坐标/)
  assert.match(html, /<li class="bad">/)
  assert.match(html, /<li class="warn">/)
  assert.match(html, /<span class="detail">0\.045,0\.025<\/span>/)
})

test('case-28g: XSS 防护 —— 恶意内容被转义', () => {
  const evil = [{ id: 'x', title: 'X', status: 'fail', summary: '<img src=x onerror=alert(1)>', findings: [
    { level: 'error', message: '<script>alert(2)</script>' },
  ] }]
  const html = renderHtml(evil, { pass: 0, fail: 1, error: 0, skip: 0, ok: false }, { project: '"><script>alert(3)</script>' })
  assert.doesNotMatch(html, /<script>alert/)
  assert.doesNotMatch(html, /<img src=x/)
  assert.match(html, /&lt;script&gt;/)
  assert.match(html, /&lt;img src=x/)
})

test('case-28h: findings 超过 12 条时截断并提示总数', () => {
  const many = [{ id: 'x', title: 'X', status: 'fail', summary: 's', findings: Array.from({ length: 20 }, (_, i) => ({ level: 'error', message: `问题 ${i}` })) }]
  const html = renderHtml(many, { pass: 0, fail: 1, error: 0, skip: 0, ok: false }, {})
  assert.match(html, /共 20 条/)
  assert.doesNotMatch(html, /问题 19/)
})

test('case-28i: 流水线报告含阶段与可提交性判定', () => {
  const report = {
    meta: { project: '/p', out: '/o', offline: true, sets: 5 },
    verdict: { ready: true, reason: '阻断项已清零', blocking: [], failedStages: [], manual: [] },
    stages: [
      { id: 'check', title: '设计校验', ok: false, summary: '失败 3 项', results },
      { id: 'fix', title: '自动修复', ok: true, summary: '修复 3 项' },
      { id: 'recheck', title: '修复后复检', ok: true, summary: '通过' },
      { id: 'export', title: '导出', ok: true, summary: '离线，跳过', skipped: true },
    ],
  }
  const html = renderPipelineHtml(report)
  assert.match(html, /流水线报告/)
  assert.match(html, /可以提交制造/)
  assert.match(html, /阻断项已清零/)
  assert.match(html, /修复 3 项/)
  assert.match(html, /跳过/)
  assert.match(html, /校验明细/)
})

test('case-28j: 流水线不可提交时为红并给出原因', () => {
  const report = {
    meta: { project: '/p', out: '/o', offline: false, sets: 1 },
    verdict: { ready: false, reason: '还有 2 个阻断项未清零：drc, bom-pnp', blocking: ['drc', 'bom-pnp'], failedStages: [] },
    stages: [{ id: 'check', title: '设计校验', ok: false, summary: '失败', results: [] }],
  }
  const html = renderPipelineHtml(report)
  assert.match(html, /verdict bad/)
  assert.match(html, /暂不可提交/)
  assert.match(html, /drc, bom-pnp/)
})
