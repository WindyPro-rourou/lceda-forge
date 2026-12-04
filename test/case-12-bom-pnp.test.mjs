/**
 * 测试案例 12：BOM ↔ PnP 器件名对账
 *
 * 真实事故：L1/R1/R3 的 PnP Device 与 BOM MPN 不一致（SMT 厂按 Device 核对会拒收）。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import * as bomPnp from '../src/checks/bom-pnp.js'

const fx = (p) => fileURLToPath(new URL(`../test-fixtures/${p}`, import.meta.url))

test('case-12a: 一致 → pass', async () => {
  const r = await bomPnp.run({ cwd: fx('bom-pnp-ok') })
  assert.equal(r.status, 'pass', JSON.stringify(r.findings))
  assert.match(r.summary, /比对 3 个位号/)
})

test('case-12b: 器件名不一致 → fail 并点名位号', async () => {
  const r = await bomPnp.run({ cwd: fx('bom-pnp-bad') })
  assert.equal(r.status, 'fail')
  assert.ok(r.findings.some((f) => /R1/.test(f.message) && /0805W8F4300T5E/.test(f.message)))
})

test('case-12c: _C12345 后缀归一化（不算差异）', () => {
  assert.equal(bomPnp.normalizePart('CC0603KRX7R9BB104_C14663'), 'CC0603KRX7R9BB104')
  assert.equal(bomPnp.normalizePart('  ABC  '), 'ABC')
})

test('case-12d: 解析 PnP CSV 表头', () => {
  const { headers, cols, rows } = bomPnp.parsePnpCsv('Designator,Device,Footprint\nR1,ABC,R0603\n')
  assert.deepEqual(headers, ['Designator', 'Device', 'Footprint'])
  assert.equal(cols.designator, 'Designator')
  assert.equal(cols.device, 'Device')
  assert.equal(rows[0].Device, 'ABC')
})

test('case-12e: 缺 PnP → skip（不误报）', async () => {
  const r = await bomPnp.run({ cwd: fx('delivery-complete') })
  assert.equal(r.status, 'skip')
})
