/**
 * 测试案例 19：采购版 BOM 的列名兼容 + 组合立创编号 + 合计行
 *
 * 真实发现：
 *  - 采购版 BOM 用「实际采购C编号」「每板数量」「BOM指定厂商料号」等列名
 *  - 组合采购编号 `C17414(100)+C2907219(5)` 是合法写法（100 个 A + 5 个 B）
 *  - 末尾有合计行（只有数量，没有位号/编号/名称）
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pickColumns, isValidLcsc, parseLcscCombo } from '../src/checks/bom.js'
import * as bomFile from '../src/checks/bom-file.js'

const OFFICIAL = ['No.', 'Quantity', 'Comment', 'Designator', 'Footprint', 'Value', 'Manufacturer Part', 'Manufacturer', 'Supplier Part', 'Supplier']
const PROCUREMENT = ['No.', '每板数量', '5套数量', 'Comment', 'Designator', 'Footprint', 'BOM指定厂商料号', 'BOM指定厂商', '实际采购C编号', '实际采购厂商料号', '实际厂商', '替代说明', '备注']
const MINIMAL = ['商品编号', '购买数量']

test('case-19a: 官方导出的 10 列表头', () => {
  const c = pickColumns(OFFICIAL)
  assert.equal(c.designator, 'Designator')
  assert.equal(c.quantity, 'Quantity')
  assert.equal(c.supplierPart, 'Supplier Part')
  assert.equal(c.manufacturerPart, 'Manufacturer Part')
})

test('case-19b: 采购版表头（实际采购C编号 / 每板数量）', () => {
  const c = pickColumns(PROCUREMENT)
  assert.equal(c.designator, 'Designator')
  assert.equal(c.quantity, '每板数量')
  assert.equal(c.supplierPart, '实际采购C编号')
  assert.equal(c.manufacturerPart, 'BOM指定厂商料号')
})

test('case-19c: 极简两列表头（立创购物车）', () => {
  const c = pickColumns(MINIMAL)
  assert.equal(c.supplierPart, '商品编号')
  assert.equal(c.quantity, '购买数量')
})

test('case-19d: 厂商料号不会被误认成立创编号', () => {
  const c = pickColumns(['Designator', 'Manufacturer Part', 'Supplier Part'])
  assert.equal(c.supplierPart, 'Supplier Part')
  assert.equal(c.manufacturerPart, 'Manufacturer Part')
})

test('case-19e: 组合立创编号解析', () => {
  assert.deepEqual(parseLcscCombo('C17414(100)+C2907219(5)'), [
    { lcsc: 'C17414', qty: 100 },
    { lcsc: 'C2907219', qty: 5 },
  ])
  assert.deepEqual(parseLcscCombo('C21190'), [{ lcsc: 'C21190', qty: null }])
  assert.deepEqual(parseLcscCombo('C21190（50）'), [{ lcsc: 'C21190', qty: 50 }])
  assert.equal(parseLcscCombo('NOT-A-PART'), null)
})

test('case-19f: isValidLcsc 接受单个与组合', () => {
  assert.equal(isValidLcsc('C21190'), true)
  assert.equal(isValidLcsc('C17414(100)+C2907219(5)'), true)
  assert.equal(isValidLcsc(''), false)
  assert.equal(isValidLcsc('ABC123'), false)
  assert.equal(isValidLcsc('C12'), false) // 至少 3 位数字
})

test('case-19g: 合计行被跳过（只有数量，无位号/编号/名称）', async () => {
  const rows = [
    { Designator: 'R1', Quantity: '1', 'Supplier Part': 'C21190', Comment: '1k' },
    { Designator: '', Quantity: '101', 'Supplier Part': '', Comment: '' },
  ]
  const dir = await import('node:fs').then(async (fs) => {
    const { mkdtempSync, writeFileSync } = fs
    const { join } = await import('node:path')
    const { tmpdir } = await import('node:os')
    const d = mkdtempSync(join(tmpdir(), 'lceda-forge-case19-'))
    writeFileSync(join(d, 'BOM.csv'), [OFFICIAL.join(','), ...rows.map((r) => OFFICIAL.map((h) => r[h] ?? '').join(','))].join('\n'), 'utf8')
    return d
  })
  try {
    const r = await bomFile.run({ cwd: dir })
    assert.equal(r.status, 'pass', JSON.stringify(r.findings))
    assert.equal(r.evidence.checked, 1)
  } finally {
    const { rmSync } = await import('node:fs')
    rmSync(dir, { recursive: true, force: true })
  }
})
