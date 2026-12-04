/**
 * 测试案例 17：零依赖 xlsx 读取
 *
 * 真实约束：交付包的 BOM/PnP/购物车都是 xlsx，而 CI 工具链更适合 CSV。
 * 本模块用 Node 内置 zlib 直接解 ZIP + 读 sheet XML，不引第三方依赖。
 *
 * 夹具 `test-fixtures/xlsx/sample.xlsx` 由真实交付包的 BOM 脱敏生成（见脚本说明）。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import {
  readXlsx, readZipEntries, readZipFile, parseSharedStrings, parseSheet, colToIndex, rowsToCsv,
} from '../src/format/xlsx.js'
import { readTable } from '../src/format/table.js'

const fx = (p) => fileURLToPath(new URL(`../test-fixtures/${p}`, import.meta.url))

test('case-17a: colToIndex 列字母换算', () => {
  assert.equal(colToIndex('A'), 0)
  assert.equal(colToIndex('B'), 1)
  assert.equal(colToIndex('Z'), 25)
  assert.equal(colToIndex('AA'), 26)
  assert.equal(colToIndex('AB'), 27)
})

test('case-17b: parseSharedStrings 取 <si><t> 文本', () => {
  const xml = '<sst><si><t>R1</t></si><si><t>1k&amp;2</t></si></sst>'
  assert.deepEqual(parseSharedStrings(xml), ['R1', '1k&2'])
})

test('case-17c: parseSheet 处理共享字符串 / 内联 / 数值 / 空格补齐', () => {
  const shared = ['GND', 'VCC']
  const xml = '<sheetData>'
    + '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row>'
    + '<row r="2"><c r="A2"><v>12.5</v></c><c r="C2" t="inlineStr"><is><t>hi</t></is></c></row>'
    + '</sheetData>'
  const rows = parseSheet(xml, shared)
  assert.deepEqual(rows[0], ['GND', 'VCC'])
  assert.deepEqual(rows[1], ['12.5', '', 'hi']) // B2 缺失 → 补空
})

test('case-17d: 非 ZIP 输入 → 明确报错', () => {
  assert.throws(() => readZipEntries(Buffer.from('not a zip at all, just text padding......')), /不是有效的 ZIP/)
})

test('case-17e: rowsToCsv 转义逗号与引号', () => {
  const csv = rowsToCsv([['a', 'b,c'], ['d"e', 'f']])
  assert.equal(csv, 'a,"b,c"\n"d""e",f\n')
})

const SAMPLE = fx('xlsx/sample.xlsx')
const hasSample = existsSync(SAMPLE)

test('case-17f: 读取真实形态 xlsx（表头 + 行数）', { skip: !hasSample && '缺少 test-fixtures/xlsx/sample.xlsx' }, () => {
  const r = readXlsx(SAMPLE)
  assert.ok(r.rows.length > 1, '应有多行')
  const header = r.rows[0].map((h) => String(h))
  assert.ok(header.some((h) => /designator|位号/i.test(h)), `表头应含位号列：${header.join('|')}`)
  assert.ok(Array.isArray(r.sheets) && r.sheets.length > 0)
})

test('case-17g: readTable 统一 CSV 与 xlsx 输出形状', { skip: !hasSample && '缺少 xlsx 夹具' }, () => {
  const csv = readTable(fx('cart/bom.csv'))
  const xlsx = readTable(SAMPLE)
  for (const t of [csv, xlsx]) {
    assert.ok(Array.isArray(t.headers))
    assert.ok(Array.isArray(t.rows))
    assert.ok(t.rows.length > 0)
    assert.equal(typeof t.rows[0], 'object')
  }
  assert.equal(xlsx.sheetName !== undefined, true, 'xlsx 应带 sheetName')
})

test('case-17h: ZIP entry 读取（存储/压缩两种方式）', { skip: !hasSample && '缺少 xlsx 夹具' }, () => {
  const buf = readFileSync(SAMPLE)
  const entries = readZipEntries(buf)
  assert.ok(entries.has('xl/workbook.xml'))
  const content = readZipFile(buf, entries.get('xl/workbook.xml')).toString('utf8')
  assert.match(content, /<workbook/)
})
