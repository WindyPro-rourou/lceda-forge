/**
 * 测试案例 06：制造交付检查（钻孔去重 + 交付包完整性）
 *
 * 这两条规则来自真实交付事故：
 *  - 三个交付包的 Gerber 里 PTH 与 Via 钻孔文件坐标重叠（重复钻孔）
 *  - 交付目录缺件靠人记（缺 PnP / 缺板信息）
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import * as drillDedup from '../src/checks/drill-dedup.js'
import * as deliverable from '../src/checks/deliverable.js'
import { parseExcellon, coordSet, intersect } from '../src/format/excellon.js'

const fx = (p) => fileURLToPath(new URL(`../test-fixtures/${p}`, import.meta.url))

test('case-06a: 解析 Excellon → 坐标与单位正确（FSLAX46 = 6 位小数）', () => {
  const text = 'M48\nMETRIC\n%FSLAX46Y46*%\nT01C0.3\n%\nT01\nX0100000Y0200000\nM30\n'
  const p = parseExcellon(text)
  assert.equal(p.unit, 'mm')
  assert.equal(p.dec, 6)
  assert.equal(p.holes.length, 1)
  assert.equal(p.holes[0].x, 0.1)
  assert.equal(p.holes[0].y, 0.2)
})

test('case-06b: PTH 与 Via 坐标重叠 → fail 并给出重复数', async () => {
  const r = await drillDedup.run({ cwd: fx('drill-duplicate') })
  assert.equal(r.status, 'fail')
  assert.match(r.summary, /处钻孔坐标重复|对钻孔文件存在坐标重叠/)
  const f = r.findings.find((x) => /相同坐标/.test(x.message))
  assert.ok(f !== undefined, '应报跨文件相同坐标')
  assert.match(f.message, /2 个相同坐标/)
})

test('case-06b2: 文件内重复坐标 → fail（真实：Drill_PTH_Through.DRL 160 孔 / 159 唯一）', async () => {
  const { intraDuplicates } = await import('../src/checks/drill-dedup.js')
  const holes = [
    { x: 0.08, y: 0.096, tool: '01' },
    { x: 0.08, y: 0.096, tool: '01' },
    { x: 1, y: 2, tool: '01' },
  ]
  const dups = intraDuplicates(holes)
  assert.equal(dups.length, 1)
  assert.equal(dups[0].coord, '0.08,0.096')
  assert.equal(dups[0].count, 2)
})

test('case-06c: 两个钻孔文件互不重叠 → pass', async () => {
  const r = await drillDedup.run({ cwd: fx('drill-clean') })
  assert.equal(r.status, 'pass')
  assert.match(r.summary, /互不重叠/)
})

test('case-06d: 交付包四类齐全 → pass', async () => {
  const r = await deliverable.run({ cwd: fx('delivery-complete') })
  assert.equal(r.status, 'pass', JSON.stringify(r.findings))
  assert.match(r.summary, /四类交付物齐全/)
})

test('case-06e: 交付包缺 BOM/PnP/信息 → fail 且逐类点名', async () => {
  const r = await deliverable.run({ cwd: fx('delivery-missing') })
  assert.equal(r.status, 'fail')
  for (const kind of ['bom', 'pnp', 'info']) {
    assert.ok(r.findings.some((f) => f.message.includes(kind)), `应报告缺少 ${kind}`)
  }
})

test('case-06f: 源工程目录（未导出）→ skip 而不是误报缺件', async () => {
  const r = await deliverable.run({ cwd: fx('e2e-project') })
  assert.equal(r.status, 'skip')
  assert.match(r.summary, /源工程目录/)
})

test('case-06g: coordSet/intersect 工具函数', () => {
  const a = coordSet([{ x: 1, y: 2 }, { x: 3, y: 4 }])
  const b = coordSet([{ x: 3, y: 4 }, { x: 5, y: 6 }])
  assert.deepEqual(intersect(a, b), ['3,4'])
})
