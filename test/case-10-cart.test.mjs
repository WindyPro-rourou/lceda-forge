/**
 * 测试案例 10：BOM → 立创购物车导入 CSV
 *
 * 硬知识：立创「BOM 配单」导入只认两列 `商品编号,购买数量`，只认 C 号；
 * 同 C 号多行必须合并；Quantity 是单板数量，采购量 = ×套数；DNP（数量 0）必须跳过。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { tableToCart, toCartCsv, cartFromBom } from '../src/cart.js'
import { parseBom } from '../src/checks/bom.js'

const fx = (p) => fileURLToPath(new URL(`../test-fixtures/${p}`, import.meta.url))

const BOM = [
  'No.,Quantity,Comment,Designator,Footprint,Value,Manufacturer Part,Manufacturer,Supplier Part,Supplier',
  '1,2,1kΩ,"R1,R2",R0603,1kΩ,0603WAF1001T5E,UNI-ROYAL,C21190,LCSC',
  '2,1,100nF,C1,C0603,100nF,CC0603KRX7R9BB104,YAGEO,C14663,LCSC',
  '3,1,10kΩ,R3,R0603,10kΩ,0603WAF1002T5E,UNI-ROYAL,C21190,LCSC',
  '4,0,30kΩ,R4,R0805,30kΩ,WR08X303JTL,UNI-ROYAL,C168495,LCSC',
].join('\n') + '\n'

const table = () => parseBom(BOM)

test('case-10a: 同 C 号合并 + ×套数 + DNP 跳过', () => {
  const { rows, skipped } = tableToCart(table(), 5)
  assert.equal(rows.length, 2)
  const byLcsc = Object.fromEntries(rows.map((r) => [r.lcsc, r.qty]))
  assert.equal(byLcsc.C21190, 15) // (2 + 1) × 5
  assert.equal(byLcsc.C14663, 5)  // 1 × 5
  assert.equal(skipped.length, 1)
  assert.match(skipped[0].reason, /数量为 0/)
})

test('case-10b: 生成的 CSV 只有两列且表头固定', () => {
  const { rows } = tableToCart(table(), 1)
  const csv = toCartCsv(rows)
  const lines = csv.replace(/^\uFEFF/, '').trim().split('\n')
  assert.equal(lines[0], '商品编号,购买数量')
  for (const line of lines.slice(1)) assert.match(line, /^C\d+,\d+$/)
})

test('case-10c: 缺立创编号列 → 明确报错', () => {
  const bad = parseBom('No.,Quantity,Designator\n1,2,R1\n')
  assert.throws(() => tableToCart(bad, 1), /缺少「立创编号/)
})

test('case-10d: 套数非法时回落为 1（不产生 0 或 NaN 数量）', () => {
  const { rows } = tableToCart(table(), 'abc')
  const byLcsc = Object.fromEntries(rows.map((r) => [r.lcsc, r.qty]))
  assert.equal(byLcsc.C21190, 3)
})

test('case-10e: 文件级 cartFromBom 真实落盘（CSV）', async () => {
  const out = fx('cart/out-test.csv')
  const r = await cartFromBom({ bomPath: fx('cart/bom.csv'), outPath: out, sets: 2 })
  assert.equal(r.ok, true)
  assert.equal(r.lines, 2)
  assert.equal(r.totalQty, 8) // (3 + 1) × 2
  const text = readFileSync(out, 'utf8')
  assert.match(text, /商品编号,购买数量/)
})

test('case-10f: 支持 xlsx 输入（真实交付包形态）', async () => {
  // 没有 xlsx 夹具时跳过（真实包在 research/ 下，不进仓库）
  const xlsx = fx('cart/bom.xlsx')
  let exists = true
  try { readFileSync(xlsx) } catch { exists = false }
  if (!exists) return
  const out = fx('cart/out-xlsx.csv')
  const r = await cartFromBom({ bomPath: xlsx, outPath: out, sets: 1 })
  assert.equal(r.ok, true)
  assert.ok(r.lines > 0)
})
