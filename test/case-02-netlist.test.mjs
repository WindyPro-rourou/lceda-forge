/**
 * 测试案例 02：原理图 ↔ PCB 网表一致性
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as netlist from '../src/checks/netlist.js'
import { makeMock } from '../test-fixtures/mock-connector.mjs'

const NETLIST = '(\nGND\nR1-1 C1-2\n)\n(\nVCC\nR1-2 U1-1\n)\n(\nSIG\nU1-2\n)\n'

test('case-02a: 解析 JLCEDA 网表 → 网络名集合', () => {
  assert.deepEqual(netlist.parseNetNames(NETLIST).sort(), ['GND', 'SIG', 'VCC'])
})

test('case-02b: 两边一致 → pass', async () => {
  const r = await netlist.run(makeMock({ netlistText: NETLIST, pcbNets: ['GND', 'VCC', 'SIG'] }))
  assert.equal(r.status, 'pass')
  assert.match(r.summary, /网表一致/)
})

test('case-02c: 原理图有、PCB 没有 → fail 并点名缺失网络', async () => {
  const r = await netlist.run(makeMock({ netlistText: NETLIST, pcbNets: ['GND', 'VCC'] }))
  assert.equal(r.status, 'fail')
  const hit = r.findings.find((f) => /原理图有、PCB 没有/.test(f.message))
  assert.ok(hit, '应报告缺失网络')
  assert.match(hit.message, /SIG/)
})

test('case-02d: PCB 多出网络 → fail（提示可能残留旧网络）', async () => {
  const r = await netlist.run(makeMock({ netlistText: NETLIST, pcbNets: ['GND', 'VCC', 'SIG', 'ORPHAN'] }))
  assert.equal(r.status, 'fail')
  assert.ok(r.findings.some((f) => /PCB 有、原理图没有/.test(f.message) && /ORPHAN/.test(f.message)))
})

test('case-02e: 没有 PCB → skip（而不是假失败）', async () => {
  const r = await netlist.run(makeMock({ netlistText: NETLIST, pcbNets: null }))
  assert.equal(r.status, 'skip')
})
