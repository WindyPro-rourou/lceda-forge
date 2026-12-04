/**
 * 测试案例 03：BOM 可采购性（立创编号）
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as bom from '../src/checks/bom.js'
import { makeMock } from '../test-fixtures/mock-connector.mjs'

const HEADER = 'No.\tQuantity\tComment\tDesignator\tFootprint\tValue\tManufacturer Part\tManufacturer\tSupplier Part\tSupplier'
const GOOD = `${HEADER}\n1\t2\t1kΩ\tR1,R2\tR0603\t1kΩ\t0603WAF1001T5E\tUNI-ROYAL\tC21190\tLCSC\n2\t1\t100nF\tC1\tC0603\t100nF\tCC0603KRX7R9BB104\tYAGEO\tC14663\tLCSC\n`

test('case-03a: 全部有立创编号 → pass', async () => {
  const r = await bom.run(makeMock({ bomText: GOOD }))
  assert.equal(r.status, 'pass')
  assert.match(r.summary, /2 行全部有立创编号/)
})

test('case-03b: 某行缺立创编号 → fail 并点名位号', async () => {
  const bad = HEADER + '\n1\t1\t100nF\tC7\tC0603\t100nF\tCC0603KRX7R9BB104\tYAGEO\t\tLCSC\n'
  const r = await bom.run(makeMock({ bomText: bad }))
  assert.equal(r.status, 'fail')
  assert.ok(r.findings.some((f) => /C7/.test(f.message) && /缺立创编号/.test(f.message)))
})

test('case-03c: 立创编号格式不对 → fail', async () => {
  const bad = HEADER + '\n1\t1\t100nF\tC7\tC0603\t100nF\tX\tY\tNOT-A-PART\tLCSC\n'
  const r = await bom.run(makeMock({ bomText: bad }))
  assert.equal(r.status, 'fail')
  assert.ok(r.findings.some((f) => /格式不对/.test(f.message)))
})

test('case-03d: 缺「立创编号」列 → fail 且提示表头', async () => {
  const noCol = 'No.\tQuantity\tComment\tDesignator\tFootprint\tValue\n1\t1\t100nF\tC7\tC0603\t100nF\n'
  const r = await bom.run(makeMock({ bomText: noCol }))
  assert.equal(r.status, 'fail')
  assert.match(r.summary, /缺少「立创编号/)
})

test('case-03e: 数量为 0 / 空 → fail', async () => {
  const bad = HEADER + '\n1\t0\t100nF\tC7\tC0603\t100nF\tX\tY\tC14663\tLCSC\n'
  const r = await bom.run(makeMock({ bomText: bad }))
  assert.equal(r.status, 'fail')
  assert.ok(r.findings.some((f) => /数量无效/.test(f.message)))
})

test('case-03f: 逗号分隔也能解析（兼容不同导出）', () => {
  const csv = 'Designator,Quantity,Supplier Part\nR1,2,C21190\n'
  const { headers, rows } = bom.parseBom(csv)
  assert.deepEqual(headers, ['Designator', 'Quantity', 'Supplier Part'])
  assert.equal(rows[0]['Supplier Part'], 'C21190')
})
