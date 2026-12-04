/**
 * 测试案例 07：Gerber 板框尺寸 vs PCBInfo
 *
 * 真实案例：USB 光感板 GKO 实测 59.995×40.005mm，PCBInfo 写 57.44×39.75mm，
 * README 又写 60×40 —— 三个口径，靠人眼根本发现不了。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import * as gerberGeom from '../src/checks/gerber-geom.js'
import { parseGerber, bboxSizeMm } from '../src/format/gerber.js'

const fx = (p) => fileURLToPath(new URL(`../test-fixtures/${p}`, import.meta.url))

test('case-07a: 解析 Gerber（FSLAX46 + MOMM）→ 尺寸正确', () => {
  const text = '%FSLAX46Y46*%\n%MOMM*%\nX0Y0D02*\nX100000000Y0D01*\nX100000000Y50000000D01*\n'
  const g = parseGerber(text)
  assert.equal(g.unit, 'mm')
  assert.equal(g.dec, 6)
  const size = bboxSizeMm(g.bbox)
  assert.equal(size.width, 100)
  assert.equal(size.height, 50)
})

test('case-07b: 解析 PCBInfo Size（mil）→ 转 mm', () => {
  const r = gerberGeom.parsePcbInfoSize('Size : 3937 x 3937 mil\n')
  assert.equal(r.widthMm, 100) // 3937mil = 99.9998mm，round2 → 100
  assert.equal(r.unit, 'mil')
})

test('case-07c: PCBInfo 用 mm 也能解析', () => {
  const r = gerberGeom.parsePcbInfoSize('Size : 96.5 x 49.5 mm')
  assert.equal(r.widthMm, 96.5)
  assert.equal(r.heightMm, 49.5)
})

test('case-07d: 板框与 PCBInfo 不一致 → fail（复现真实 2.55mm 差异）', async () => {
  const r = await gerberGeom.run({ cwd: fx('gerber-mismatch') })
  assert.equal(r.status, 'fail')
  assert.match(r.summary, /1 项尺寸/)
  assert.match(r.findings[0].message, /59\.995×40\.005mm/)
  assert.match(r.findings[0].message, /57\.44×39\.75mm/)
})

test('case-07e: 一致 → pass', async () => {
  const r = await gerberGeom.run({ cwd: fx('gerber-ok') })
  assert.equal(r.status, 'pass')
  assert.match(r.summary, /100×100mm/)
})

test('case-07f: 没有 GKO → skip（源工程目录不误报）', async () => {
  const r = await gerberGeom.run({ cwd: fx('e2e-project') })
  assert.equal(r.status, 'skip')
})

test('case-07g: 期望尺寸配置不符 → fail', async () => {
  const r = await gerberGeom.run({ cwd: fx('gerber-ok'), config: { expect: { sizeMm: [96.5, 49.5] } } })
  assert.equal(r.status, 'fail')
  assert.ok(r.findings.some((f) => /板宽/.test(f.message)))
})
