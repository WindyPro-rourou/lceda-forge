/**
 * 测试案例 16：自动开会话 + 预检降级 + 能力探测形状
 *
 * 覆盖三个真实踩坑：
 *  - 客户端在跑但没窗口 → recoverable，可以自动 open
 *  - 空编辑器上 getCurrentProjectInfo 会挂 → 逐项超时降级，不能整条 FAIL
 *  - 能力探测形状是 eda.<ns>.<method>（不是 eda.<ns>.<cls>.<method>）
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ForgeConnector, isConnectivityError } from '../src/connector/index.js'
import * as preflight from '../src/checks/preflight.js'

/** 假档位：可配置 doctor / invoke 行为。 */
function fakeTier({ doctor, invoke, ensureSession } = {}) {
  return {
    tier: 'fake',
    available() { return true },
    async doctor() {
      if (typeof doctor === 'function') return doctor()
      return doctor ?? { ok: false, tier: 'fake', error: 'nope' }
    },
    async invoke(code, ms) { return invoke ? invoke(code, ms) : { ok: false, error: 'nope' } },
    async ensureSession(opts) { return ensureSession ? ensureSession(opts) : { ok: false } },
    close() {},
  }
}

test('case-16a: 客户端在跑但没窗口 → doctor 标 recoverable', async () => {
  const c = new ForgeConnector({ prefer: 'mcp' })
  c.mcp = fakeTier({ doctor: { ok: false, tier: 'fake', serverUp: true, error: 'MCP 服务已启动，但没有打开的编辑器窗口' } })
  c.cli = fakeTier()
  c.bridge = fakeTier()
  const d = await c.doctor()
  assert.equal(d.ok, false)
  assert.equal(d.recoverable, true)
})

test('case-16b: 客户端根本没运行 → recoverable=false', async () => {
  const c = new ForgeConnector({ prefer: 'mcp' })
  c.mcp = fakeTier({ doctor: { ok: false, tier: 'fake', serverUp: false, error: 'MCP 服务启动失败' } })
  c.cli = fakeTier()
  c.bridge = fakeTier()
  const d = await c.doctor()
  assert.equal(d.recoverable, false)
})

test('case-16c: openSession 成功后 doctor 变 ok', async () => {
  let opened = false
  const c = new ForgeConnector({ prefer: 'mcp' })
  c.mcp = fakeTier({
    doctor: () => (opened
      ? { ok: true, tier: 'fake', port: 49630 }
      : { ok: false, tier: 'fake', serverUp: true, error: '没有窗口' }),
    ensureSession: async () => { opened = true; return { ok: true, sessionId: 's1', opened: true } },
  })
  c.cli = fakeTier()
  c.bridge = fakeTier()
  const before = await c.doctor()
  assert.equal(before.ok, false)
  const o = await c.openSession()
  assert.equal(o.ok, true)
  const after = await c.doctor()
  assert.equal(after.ok, true)
})

test('case-16d: 预检子查询超时 → 降级为 warn 而不是 FAIL', async () => {
  const data = {
    doc: null,
    project: null,
    caps: {},
    degraded: ['doc: timeout', 'project: timeout'],
  }
  const r = await preflight.run({ tier: 't', invoke: async () => ({ ok: true, result: JSON.stringify(data) }) })
  assert.equal(r.status, 'pass', JSON.stringify(r.findings))
  assert.ok(r.findings.some((f) => f.level === 'warn' && /读取当前文档超时/.test(f.message)))
  assert.match(r.summary, /项降级/)
})

test('case-16e: 预检探测形状 —— 生成的代码必须用 eda.<ns>.<method>', () => {
  assert.match(preflight.CODE, /probe\('sch_Drc', \['check'\]\)/)
  assert.doesNotMatch(preflight.CODE, /probe\('sch_Drc', 'check',/)
})

test('case-16f: 预检包含 Source API 探测', () => {
  for (const ns of ['sch_SourcePrimitiveComponent', 'sch_SourcePrimitiveWire', 'sch_SourcePin']) {
    assert.ok(preflight.CODE.includes(ns), `应探测 ${ns}`)
  }
})

test('case-16g: 预检代码里每个子查询都有超时保护', () => {
  assert.match(preflight.CODE, /withCap\(/)
  assert.match(preflight.CODE, /new Promise\(\(_, rej\) => setTimeout/)
})

test('case-16h: isConnectivityError 覆盖「没有窗口」类错误', () => {
  assert.equal(isConnectivityError('MCP 服务已启动，但没有打开的编辑器窗口'), true)
  assert.equal(isConnectivityError('没有可用的编辑器会话'), true)
  assert.equal(isConnectivityError('Identifier x has already been declared'), false)
})
