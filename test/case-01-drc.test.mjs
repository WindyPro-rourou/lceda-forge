/**
 * 测试案例 01：DRC 0 门禁
 *   通过：0 违规 → status=pass
 *   失败：有违规 → status=fail，且逐条列出规则/图元
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as drc from '../src/checks/drc.js'
import { makeMock } from '../test-fixtures/mock-connector.mjs'

test('case-01a: DRC 0 违规 → pass', async () => {
  const r = await drc.run(makeMock({ drc: [] }))
  assert.equal(r.id, 'drc')
  assert.equal(r.status, 'pass')
  assert.match(r.summary, /DRC 0 违规/)
  assert.equal(r.findings.length, 0)
})

test('case-01b: DRC 有违规 → fail 并给出明细', async () => {
  const r = await drc.run(makeMock({
    drc: [
      { rule: 'Clearance', type: 'spacing', message: '铜皮间距 3.2mil < 6mil', primitives: ['L10', 'L11'] },
      { rule: 'BoardOutline', type: 'outline', message: '板框未闭合', primitives: ['POLY1'] },
    ],
  }))
  assert.equal(r.status, 'fail')
  assert.equal(r.findings.length, 2)
  assert.match(r.summary, /2 条违规/)
  assert.match(r.findings[0].message, /Clearance/)
  assert.equal(r.findings[0].detail, 'L10, L11')
})

test('case-01c: DRC 调用失败 → error（不是静默通过）', async () => {
  const broken = { invoke: async () => ({ ok: false, error: '官方桥未连接' }) }
  const r = await drc.run(broken)
  assert.equal(r.status, 'error')
  assert.match(r.summary, /DRC 调用失败/)
})
