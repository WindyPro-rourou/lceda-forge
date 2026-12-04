/**
 * 测试案例 41：xlsx 解析健壮性 + CRLF 检测 + bom-pnp 假 PASS
 *
 * 来自 minimax-M4 评审：
 *   C3 · 自闭合 `<c/>` 吞掉后一格（CRITICAL，会让 BOM 整列丢失或值错位）
 *   M6 · `colToIndex` 无上限（`ZZZZZZZZZZ` → 1.4 亿索引 → 内存耗尽）
 *   M4 · rels 路径拼接错误（绝对 Target 被拼成 `xl/xl/...`）
 *   M5 · sheet 名未做 XML 反转义
 *   H6 · `format` 的 CRLF 检测是死代码
 *   H12 · `bom-pnp` 缺 MPN 列时假 PASS
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { parseSheet, colToIndex } from '../src/format/xlsx.js'
import * as format from '../src/checks/format.js'
import * as bomPnp from '../src/checks/bom-pnp.js'

const Q = String.fromCharCode(34)
function project(files) {
  const dir = mkdtempSync(join(tmpdir(), 'lceda-forge-case41-'))
  for (const [name, content] of Object.entries(files)) writeFileSync(join(dir, name), content, 'utf8')
  return dir
}

/* ───────────────────────── C3：自闭合单元格 ───────────────────────── */

test('case-41a: 自闭合 <c/> 不吞后一格（评审 C3）', () => {
  const xml = `<row r=${Q}1${Q}><c r=${Q}A1${Q}><v>R1</v></c><c r=${Q}B1${Q}/><c r=${Q}C1${Q}><v>999</v></c></row>`
  const row = parseSheet(xml, [])[0]
  // 旧实现：inner 分组可选 → `[\s\S]*?` 吃到下一个 </c> → 999 被错位到 B 列
  assert.deepEqual(row, ['R1', '', '999'], `值错位：${JSON.stringify(row)}`)
})

test('case-41b: 自闭合不让立创编号整列丢失', () => {
  const xml = `<row r=${Q}2${Q}><c r=${Q}A2${Q}><v>C1</v></c><c r=${Q}B2${Q}/><c r=${Q}C2${Q}><v>C1525</v></c></row>`
  const row = parseSheet(xml, [])[0]
  assert.equal(row.length, 3, `列数应为 3，实际 ${row.length}：${JSON.stringify(row)}`)
  assert.equal(row[2], 'C1525', '立创编号不能丢')
})

test('case-41c: 空但非自闭合的 <c></c> 正常处理', () => {
  const xml = `<row r=${Q}3${Q}><c r=${Q}A3${Q}><v>1</v></c><c r=${Q}B3${Q}></c><c r=${Q}C3${Q}><v>3</v></c></row>`
  const row = parseSheet(xml, [])[0]
  assert.deepEqual(row, ['1', '', '3'])
})

test('case-41d: 连续多个自闭合单元格', () => {
  const xml = `<row r=${Q}4${Q}><c r=${Q}A4${Q}><v>a</v></c><c r=${Q}B4${Q}/><c r=${Q}C4${Q}/><c r=${Q}D4${Q}><v>d</v></c></row>`
  const row = parseSheet(xml, [])[0]
  assert.deepEqual(row, ['a', '', '', 'd'])
})

test('case-41e: 自闭合在行末', () => {
  const xml = `<row r=${Q}5${Q}><c r=${Q}A5${Q}><v>a</v></c><c r=${Q}B5${Q}/></row>`
  const row = parseSheet(xml, [])[0]
  assert.deepEqual(row, ['a', ''])
})

/* ───────────────────────── M6：colToIndex 上限 ───────────────────────── */

test('case-41f: colToIndex 正常范围', () => {
  assert.equal(colToIndex('A'), 0)
  assert.equal(colToIndex('B'), 1)
  assert.equal(colToIndex('Z'), 25)
  assert.equal(colToIndex('AA'), 26)
  assert.equal(colToIndex('XFD'), 16383, 'Excel 最大列')
})

test('case-41g: colToIndex 超限返回 -1（评审 M6）', () => {
  // 旧实现返回 146813779479509 → while 循环分配 1.4 亿个空字符串 → 内存耗尽
  assert.equal(colToIndex('ZZZZZZZZZZ'), -1)
  assert.equal(colToIndex('XFE'), -1)
  assert.equal(colToIndex('ZZZ'), -1)
})

test('case-41h: colToIndex 非法输入返回 -1', () => {
  assert.equal(colToIndex(''), -1)
  assert.equal(colToIndex('1'), -1)
  assert.equal(colToIndex('A1'), -1)
})

test('case-41i: 超限列不耗内存', () => {
  const xml = `<row r=${Q}1${Q}><c r=${Q}A1${Q}><v>x</v></c><c r=${Q}ZZZZZZZZZZ1${Q}><v>y</v></c></row>`
  const start = Date.now()
  const row = parseSheet(xml, [])[0]
  const ms = Date.now() - start
  assert.equal(row.length, 1, `超限列应被跳过，实际 ${row.length} 列`)
  assert.ok(ms < 1000, `应快速返回，实际 ${ms}ms`)
})

/* ───────────────────────── H6：CRLF 检测 ───────────────────────── */

test('case-41j: CRLF 文件被检出（评审 H6：旧实现是死代码）', async () => {
  const good = '{"type":"DOCHEAD","ticket":0}||{"docType":"PCB","uuid":"p"}|\n'
    + '{"type":"META","ticket":1,"id":"META"}||{"title":"T"}|\n'
  const dir = project({
    'lf.epcb2': good,
    'crlf.epcb2': good.replace(/\n/g, '\r\n'),
  })
  try {
    const r = await format.run({ cwd: dir })
    const crlf = (r.findings ?? []).filter((f) => /CRLF/.test(f.message ?? ''))
    assert.ok(crlf.length > 0, `CRLF 应被检出（旧实现先 replace 再查 endsWith 永远为假）：${JSON.stringify(r.findings)}`)
    assert.ok(crlf.some((f) => /crlf\.epcb2/.test(f.message)), '应点名 crlf.epcb2')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-41k: LF 文件不误报 CRLF', async () => {
  const good = '{"type":"DOCHEAD","ticket":0}||{"docType":"PCB","uuid":"p"}|\n'
    + '{"type":"META","ticket":1,"id":"META"}||{"title":"T"}|\n'
  const dir = project({ 'lf.epcb2': good })
  try {
    const r = await format.run({ cwd: dir })
    const crlf = (r.findings ?? []).filter((f) => /CRLF/.test(f.message ?? ''))
    assert.equal(crlf.length, 0, `LF 文件不应报 CRLF：${JSON.stringify(crlf)}`)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

/* ───────────────────────── H12：bom-pnp 假 PASS ───────────────────────── */

test('case-41l: BOM 缺 MPN 列 → skip 而非假 PASS（评审 H12）', async () => {
  // BOM 没有 Manufacturer Part 列
  const BOM = 'Comment,Designator,Footprint,Quantity,Supplier,Supplier Part,Description,Value\n'
    + 'cap,C1,C0603,1,LCSC,C14663,MLCC,100nF\n'
  const PNP = 'Designator,Mid X,Mid Y,Layer,Rotation,Device\n'
    + 'C1,100,100,Top,0,CC0603KRX7R9BB104\n'
  const dir = project({ 'BOM.csv': BOM, 'board_PnP.csv': PNP })
  try {
    const r = await bomPnp.run({ cwd: dir })
    // 旧实现：mpnCol=null → bomMap 全存空串 → `if (mpn === '') continue` 跳过所有位号
    // → compared=0 / errors=0 → 假 PASS（CI 全绿但实际没对账）
    assert.equal(r.status, 'skip', `缺 MPN 列应 skip，不能假 PASS：${r.status} ${r.summary}`)
    assert.match(r.summary, /Manufacturer Part/, '应说明缺哪一列')
    assert.ok(r.findings.some((f) => /无法对账|没有 Manufacturer Part/.test(f.message)), JSON.stringify(r.findings))
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-41m: BOM 有 MPN 列时正常对账', async () => {
  const BOM = 'Comment,Designator,Footprint,Quantity,Manufacturer,Manufacturer Part,Supplier,Supplier Part,Description,Value\n'
    + 'cap,C1,C0603,1,YAGEO,CC0603KRX7R9BB104,LCSC,C14663,MLCC,100nF\n'
  const PNP = 'Designator,Mid X,Mid Y,Layer,Rotation,Device\n'
    + 'C1,100,100,Top,0,CC0603KRX7R9BB104\n'
  const dir = project({ 'BOM.csv': BOM, 'board_PnP.csv': PNP })
  try {
    const r = await bomPnp.run({ cwd: dir })
    assert.equal(r.status, 'pass', `${r.summary} ${JSON.stringify(r.findings)}`)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-41n: BOM 有 MPN 列且不一致 → fail', async () => {
  const BOM = 'Comment,Designator,Footprint,Quantity,Manufacturer,Manufacturer Part,Supplier,Supplier Part,Description,Value\n'
    + 'cap,C1,C0603,1,YAGEO,CC0603KRX7R9BB104,LCSC,C14663,MLCC,100nF\n'
  const PNP = 'Designator,Mid X,Mid Y,Layer,Rotation,Device\n'
    + 'C1,100,100,Top,0,WRONG_NAME\n'
  const dir = project({ 'BOM.csv': BOM, 'board_PnP.csv': PNP })
  try {
    const r = await bomPnp.run({ cwd: dir })
    assert.equal(r.status, 'fail', `器件名不一致应 fail：${r.summary}`)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})
