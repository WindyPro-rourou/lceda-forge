/**
 * 测试案例 05：CLI 端到端（真实子进程，验证退出码 / 报告产物）
 * 这是「可运行测试案例」里最关键的一环 —— 评委可以照着命令直接复现。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, existsSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { listChecks } from '../src/checks/index.js'

const CLI = fileURLToPath(new URL('../src/cli.js', import.meta.url))

function runCli(args) {
  const r = spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', timeout: 60000 })
  return {
    code: r.status,
    stdout: r.stdout ?? '',
    stderr: r.stderr ?? '',
    all: `${r.stdout ?? ''}${r.stderr ?? ''}`,
  }
}

test('case-05a: check --demo → 退出码 0，输出全绿', () => {
  const r = runCli(['check', '--demo'])
  assert.equal(r.code, 0, r.all)
  assert.match(r.all, /通过/)
  assert.match(r.all, /DRC 0 违规/)
  assert.match(r.all, /BOM/)
})

test('case-05b: check --demo --scenario fail → 退出码 1（CI 能据此拦截）', () => {
  const r = runCli(['check', '--demo', '--scenario', 'fail'])
  assert.equal(r.code, 1, r.all)
  assert.match(r.all, /不通过/)
  assert.match(r.all, /Clearance/)
})

test('case-05c: --junit 与 --md 会真实落盘且内容可解析', () => {
  const dir = mkdtempSync(join(tmpdir(), 'lceda-forge-case05-'))
  try {
    const junit = join(dir, 'report.xml')
    const md = join(dir, 'report.md')
    const r = runCli(['check', '--demo', '--junit', junit, '--md', md])
    assert.equal(r.code, 0, r.all)
    assert.ok(existsSync(junit), '应生成 JUnit 报告')
    assert.ok(existsSync(md), '应生成 Markdown 报告')
    const xml = readFileSync(junit, 'utf8')
    assert.match(xml, /<testsuites[\s\S]*tests="\d+"/)
    assert.match(xml, /<testsuite name="pcb-checks"/)
    const text = readFileSync(md, 'utf8')
    assert.match(text, /# PCB 工程校验报告/)
    assert.match(text, /\*\*PASS\*\*/)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-05d: --json 输出可被机器解析', () => {
  const r = runCli(['check', '--demo', '--json'])
  assert.equal(r.code, 0, r.all)
  const data = JSON.parse(r.stdout)
  assert.equal(typeof data.summary.total, 'number')
  assert.ok(Array.isArray(data.results))
  assert.ok(data.results.some((x) => x.id === 'drc'))
})

test('case-05e: doctor --demo → 0；list → 列出**全部**检查项', () => {
  const d = runCli(['doctor', '--demo'])
  assert.equal(d.code, 0, d.all)
  assert.match(d.all, /demo 档位可用/)
  const l = runCli(['list'])
  assert.equal(l.code, 0, l.all)

  // 断言注册表里**每一个**检查器都出现在 list 输出里。
  // （评审指出：原断言只查 4 个 id，若注册表漏掉其余 21 个中任意一个，测试仍会通过。）
  const all = listChecks()
  assert.ok(all.length >= 25, `应至少 25 个检查器，实际 ${all.length}`)
  for (const c of all) {
    assert.match(l.all, new RegExp(`\\b${c.id}\\b`), `list 输出缺少检查器 ${c.id}`)
  }
})

test('case-05f: 未知命令 → 退出码 2（环境/用法错误）', () => {
  const r = runCli(['nope'])
  assert.equal(r.code, 2, r.all)
  assert.match(r.all, /未知命令/)
})
