/**
 * 测试案例 45：第 6 轮评审的 5 项必修
 *
 *   C6 · bom（api）与 bom-file（离线）规则**真正统一**（共用 judgeBomRow）
 *   polyBBox · R-aware（与 polygonOf 统一，否则 R 板框尺寸差 3mm）
 *   M4 · xlsx rels Target 路径归一化（绝对/相对 `../`）
 *   M4+ · xlsx 属性顺序无关（Id/Target、name/r:id 顺序不固定）
 *   M5 · sheet 名 XML 反转义
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import * as bomApi from '../src/checks/bom.js'
import * as bomFile from '../src/checks/bom-file.js'
import { judgeBomRow } from '../src/checks/bom-file.js'
import { polyBBox } from '../src/format/epcb2.js'
import { normalizeSheetPath, unescapeXml } from '../src/format/xlsx.js'

const H = 'No.\tQuantity\tComment\tDesignator\tFootprint\tValue\tSupplier Part\tSupplier'

function project(files) {
  const dir = mkdtempSync(join(tmpdir(), 'lceda-forge-case45-'))
  for (const [name, content] of Object.entries(files)) writeFileSync(join(dir, name), content, 'utf8')
  return dir
}

/** mock connector：返回 BOM 文本。 */
const mockConn = (text) => ({ invoke: async () => ({ ok: true, result: JSON.stringify({ text }) }) })

/* ───────────────────────── C6：规则真正统一 ───────────────────────── */

const C6_CASES = [
  ['正常', '1\t2\t1kΩ\tR1\tR0603\t1kΩ\tC21190\tLCSC', 'pass'],
  ['DNP+坏编号', '1\t0\t100nF\tC7\tC0603\t100nF\tBADCODE\tLCSC', 'fail'],
  ['DNP+空编号', '1\t0\t100nF\tC7\tC0603\t100nF\t\tLCSC', 'fail'],
  ['DNP空数量+坏编号', '1\t\t100nF\tC7\tC0603\t100nF\tBADCODE\tLCSC', 'fail'],
  ['负数量', '1\t-5\t100nF\tC7\tC0603\t100nF\tC14663\tLCSC', 'fail'],
  ['非数字数量', '1\tabc\t100nF\tC7\tC0603\t100nF\tC14663\tLCSC', 'fail'],
  ['合计行(有Comment)', '1\t105\t合计\t\t\t\t\t', 'fail'],
  ['合计行(全空)', '1\t105\t\t\t\t\t\t', 'pass'],
  ['组合编号', '1\t105\t100nF\tC7\tC0603\t100nF\tC17414(100)+C2907219(5)\tLCSC', 'pass'],
  ['缺位号', '1\t1\t100nF\t\tC0603\t100nF\tC14663\tLCSC', 'fail'],
  ['坏编号', '1\t1\t100nF\tC7\tC0603\t100nF\tBADCODE\tLCSC', 'fail'],
  ['正常+DNP混装', '1\t2\t1kΩ\tR1\tR0603\t1kΩ\tC21190\tLCSC\n2\t0\t100nF\tC7\tC0603\t100nF\tC14663\tLCSC', 'pass'],
]

for (const [name, row, want] of C6_CASES) {
  test('case-45a: C6 统一 —— ' + name + '（api 与 file 一致）', async () => {
    const csv = H + '\n' + row + '\n'
    const dir = project({ 'BOM.csv': csv })
    try {
      const a = await bomApi.run(mockConn(csv))
      const f = await bomFile.run({ cwd: dir })
      // 评审复核发现 6/18 不一致，且 bom-file 方向是**漏报**
      const detail = 'api=' + a.status + ' vs file=' + f.status
        + '\n  api: ' + JSON.stringify(a.findings.map((x) => x.message))
        + '\n  file: ' + JSON.stringify(f.findings.map((x) => x.message))
      assert.equal(a.status, f.status, detail)
      assert.equal(a.status, want, name + ' 期望 ' + want + '，实际 ' + a.status)
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })
}

test('case-45b: judgeBomRow 是共享判定函数（单一真相源）', () => {
  // 合计行：位号 + 编号 + Comment 全空
  assert.equal(judgeBomRow({ designator: '', qtyRaw: '105', supplier: '', comment: '', lineNo: 2 }).kind, 'summary')
  // 有 Comment 的不是合计行
  assert.notEqual(judgeBomRow({ designator: '', qtyRaw: '105', supplier: '', comment: '合计', lineNo: 2 }).kind, 'summary')
  // DNP
  assert.equal(judgeBomRow({ designator: 'C1', qtyRaw: '0', supplier: 'C14663', comment: 'x', lineNo: 2 }).kind, 'dnp')
  // DNP + 坏编号 → 仍要报编号错
  const v = judgeBomRow({ designator: 'C1', qtyRaw: '0', supplier: 'BAD', comment: 'x', lineNo: 2 })
  assert.ok(v.errors.some((e) => /格式不对/.test(e)), `DNP 行也应校验编号：${JSON.stringify(v.errors)}`)
  // 负数量 → error
  assert.ok(judgeBomRow({ designator: 'C1', qtyRaw: '-5', supplier: 'C14663', comment: 'x', lineNo: 2 }).errors.some((e) => /数量无效/.test(e)))
  // 非数字数量 → error
  assert.ok(judgeBomRow({ designator: 'C1', qtyRaw: 'abc', supplier: 'C14663', comment: 'x', lineNo: 2 }).errors.some((e) => /数量无效/.test(e)))
})

/* ───────────────────────── polyBBox R-aware ───────────────────────── */

test('case-45c: polyBBox 是 R-aware（评审：与 polygonOf 统一）', () => {
  // trash-PCB1_1 的 R 板框：["R", 0, 3937.0079, 3937.0079, 3937.0079, 0, 118.1102]
  // 旧实现把第 7 参数（rotation/offset）当成 y 坐标 → 高 3818.90mil（错）
  const bb = polyBBox([['R', 0, 3937.0079, 3937.0079, 3937.0079, 0, 118.1102]])
  assert.ok(Math.abs(bb.heightMil - 3937.0079) < 0.01, `R 板框高应为 3937.01，实际 ${bb.heightMil}（旧的 R-blind 版本给 3818.90）`)
  assert.ok(Math.abs(bb.widthMil - 3937.0079) < 0.01, `R 板框宽应为 3937.01，实际 ${bb.widthMil}`)
})

test('case-45d: polyBBox 的 R 语义（y 是底边向上延伸 h）', () => {
  // USB 灯的 R 铺铜：["R",75,1550,2220,1535] → x 75..2295 / y 15..1550
  const bb = polyBBox([['R', 75, 1550, 2220, 1535, 0, 0]])
  assert.equal(bb.minX, 75)
  assert.equal(bb.maxX, 2295)
  assert.equal(bb.minY, 15, 'y 顶边 = yBottom - h = 1550 - 1535')
  assert.equal(bb.maxY, 1550, 'y 底边')
})

test('case-45e: polyBBox 的 C（圆）路径', () => {
  const bb = polyBBox([['C', 100, 100, 50]])
  assert.ok(Math.abs(bb.minX - 50) < 0.01 && Math.abs(bb.maxX - 150) < 0.01, `圆的 x 范围应为 50..150：${JSON.stringify(bb)}`)
  assert.ok(Math.abs(bb.widthMil - 100) < 0.01, `圆直径应为 100：${bb.widthMil}`)
})

test('case-45f: polyBBox 的 L 折线不回归', () => {
  const bb = polyBBox([[0, 0, 'L', 100, 0, 100, 100, 0, 100]])
  assert.equal(bb.minX, 0)
  assert.equal(bb.maxX, 100)
  assert.equal(bb.widthMil, 100)
  assert.equal(bb.heightMil, 100)
})

test('case-45g: polyBBox 对非法输入返回 null', () => {
  assert.equal(polyBBox(null), null)
  assert.equal(polyBBox([]), null)
  assert.equal(polyBBox([['R', 'a', 'b', 'c', 'd']]), null, 'R 的非法值应返回 null')
  assert.equal(polyBBox([['R', 0, 0, -5, 10]]), null, '负宽度应返回 null')
})

/* ───────────────────────── M4：xlsx Target 路径 ───────────────────────── */

test('case-45h: normalizeSheetPath 处理三种合法 Target（评审 M4）', () => {
  assert.equal(normalizeSheetPath('worksheets/sheet1.xml'), 'xl/worksheets/sheet1.xml')
  // 旧实现对已带 xl/ 前缀的路径又加一次 → xl/xl/... → 抛错
  assert.equal(normalizeSheetPath('/xl/worksheets/sheet1.xml'), 'xl/worksheets/sheet1.xml')
  assert.equal(normalizeSheetPath('../xl/worksheets/sheet1.xml'), 'xl/worksheets/sheet1.xml')
  assert.equal(normalizeSheetPath('xl/worksheets/sheet1.xml'), 'xl/worksheets/sheet1.xml')
  assert.equal(normalizeSheetPath('/worksheets/sheet2.xml'), 'xl/worksheets/sheet2.xml')
  assert.equal(normalizeSheetPath('////xl/worksheets/sheet1.xml'), 'xl/worksheets/sheet1.xml')
})

test('case-45i: unescapeXml 已导出（评审 M5）', () => {
  assert.equal(typeof unescapeXml, 'function')
  assert.equal(unescapeXml('A&amp;B'), 'A&B')
  assert.equal(unescapeXml('&lt;x&gt;'), '<x>')
  assert.equal(unescapeXml('&quot;q&quot;'), '"q"')
  assert.equal(unescapeXml('plain'), 'plain')
})
