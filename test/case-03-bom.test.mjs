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

test('case-03e: DNP 行（数量 0 / 空）→ 跳过不报错（评审 C6：与 bom-file 对齐）', async () => {
  const dnp = HEADER + '\n1\t0\t100nF\tC7\tC0603\t100nF\tX\tY\tC14663\tLCSC\n'
  const r = await bom.run(makeMock({ bomText: dnp }))
  // 旧实现把 DNP 判 error → fail；bom-file.js 却跳过 → 同一份 BOM 结论相反。
  // 统一为「DNP 不报错」（设计意图就是不贴）。
  assert.equal(r.status, 'pass', `DNP 行不应报错：${JSON.stringify(r.findings)}`)
  assert.ok(!r.findings.some((f) => /数量无效/.test(f.message)))
})

test('case-03e2: 数量为负数 → fail', async () => {
  const neg = HEADER + '\n1\t-5\t100nF\tC7\tC0603\t100nF\tX\tY\tC14663\tLCSC\n'
  const r = await bom.run(makeMock({ bomText: neg }))
  assert.equal(r.status, 'fail', '负数数量应报错')
  assert.ok(r.findings.some((f) => /数量无效/.test(f.message)))
})

test('case-03e3: 组合 C 号 C17414(100)+C2907219(5) → pass（评审 C6）', async () => {
  const combo = HEADER + '\n1\t105\t100nF\tC7\tC0603\t100nF\tX\tY\tC17414(100)+C2907219(5)\tLCSC\n'
  const r = await bom.run(makeMock({ bomText: combo }))
  // 旧实现用 LCSC_RE（^C\d{3,}$）→ 组合编号被判「格式不对」→ fail
  assert.equal(r.status, 'pass', `组合编号应合法：${JSON.stringify(r.findings)}`)
})

test('case-03e4: 合计行（位号与编号都空）→ 跳过（评审 C6）', async () => {
  // 合计行：数量有值但位号与编号都空（parseBom 会过滤纯空行，所以数量列要有内容）
  const total = HEADER + '\n1\t2\t1kΩ\tR1\tR0603\t1kΩ\tX\tY\tC21190\tLCSC\n2\t105\t\t\t\t\t\t\t\t\t\n'
  const r = await bom.run(makeMock({ bomText: total }))
  assert.equal(r.status, 'pass', `合计行不应报错：${JSON.stringify(r.findings)}`)
  assert.equal(r.evidence.skipped, 1, `应记录跳过 1 行，实际 ${r.evidence.skipped}`)
})

test('case-03f: 逗号分隔也能解析（兼容不同导出）', () => {
  const csv = 'Designator,Quantity,Supplier Part\nR1,2,C21190\n'
  const { headers, rows } = bom.parseBom(csv)
  assert.deepEqual(headers, ['Designator', 'Quantity', 'Supplier Part'])
  assert.equal(rows[0]['Supplier Part'], 'C21190')
})
