/**
 * 测试案例 21：元件本体重叠（courtyard）
 *
 * 真实投诉：用户连续三次说「这些元件已经超级重合了」。
 * 链路：COMPONENT → DeviceName.uuid → DEVICE.attributes.Footprint → FOOTPRINT（layerId 48 本体轮廓）
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import * as courtyard from '../src/checks/courtyard.js'
import {
  footprintBodies, deviceFootprints, componentPlacements, placedBBox, toBoard, overlapOf, COMPONENT_SHAPE_LAYER,
} from '../src/format/footprint.js'
import { parseRecord } from '../src/format/epcb2.js'

const head = (docType, uuid) => `{"type":"DOCHEAD","ticket":0}||{"docType":"${docType}","uuid":"${uuid}"}|\n`
const rec = (type, id, body, ticket = 1) => `{"type":"${type}","ticket":${ticket},"id":${JSON.stringify(id)}}||${JSON.stringify(body)}|\n`

/** 一个 100×100mil 本体的封装。 */
function footprintDoc(uuid, half = 50) {
  return head('FOOTPRINT', uuid)
    + rec('META', 'META', { title: 'TEST_FP' })
    + rec('POLY', 'shape1', { layerId: COMPONENT_SHAPE_LAYER, width: 2, path: [-half, -half, 'L', half, -half, half, half, -half, half, -half, -half] })
}
function deviceDoc(uuid, fpUuid) {
  return head('DEVICE', uuid) + rec('META', 'META', { title: 'TEST_DEV', attributes: { Footprint: fpUuid } })
}
function comp(id, designator, x, y, deviceUuid, layer = 1, angle = 0) {
  return rec('COMPONENT', id, {
    layerId: layer, x, y, angle,
    attrs: { Designator: designator, DeviceName: JSON.stringify({ name: 'DEV', uuid: deviceUuid }) },
  })
}

/** 顺序要紧：COMPONENT 必须紧跟在 PCB 的 DOCHEAD 之后（否则会落到 DEVICE 段里）。 */
function pcb(comps) {
  return head('PCB', 'pcb1') + comps
}

function project(text, name = 'b.epcb2') {
  const dir = mkdtempSync(join(tmpdir(), 'lceda-forge-case21-'))
  writeFileSync(join(dir, name), text, 'utf8')
  return dir
}

test('case-21a: 两个元件相距很远 → pass', async () => {
  const text = footprintDoc('fp1') + deviceDoc('dev1', 'fp1')
    + pcb(comp('c1', 'R1', 0, 0, 'dev1') + comp('c2', 'R2', 500, 500, 'dev1'))
  const dir = project(text)
  try {
    const r = await courtyard.run({ cwd: dir })
    assert.equal(r.status, 'pass', JSON.stringify(r.findings))
    assert.equal(r.evidence.overlaps, 0)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-21b: 两个元件本体重叠 → fail 并给出面积', async () => {
  const text = footprintDoc('fp1') + deviceDoc('dev1', 'fp1')
    + pcb(comp('c1', 'R1', 0, 0, 'dev1') + comp('c2', 'R2', 40, 40, 'dev1'))
  const dir = project(text)
  try {
    const r = await courtyard.run({ cwd: dir })
    assert.equal(r.status, 'fail')
    assert.ok(r.findings.some((f) => /R1.*R2.*重叠/.test(f.message)))
    // 重叠 60×60mil = 1.524×1.524mm ≈ 2.32mm²
    assert.match(r.findings[0].message, /2\.32mm²/)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-21c: 不同层不算重叠', async () => {
  const text = footprintDoc('fp1') + deviceDoc('dev1', 'fp1')
    + pcb(comp('c1', 'R1', 0, 0, 'dev1', 1) + comp('c2', 'R2', 0, 0, 'dev1', 2))
  const dir = project(text)
  try {
    const r = await courtyard.run({ cwd: dir })
    assert.equal(r.status, 'pass')
    assert.equal(r.evidence.overlaps, 0)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-21d: 没有本体轮廓时退化为焊盘包围盒 → warn 不 fail', async () => {
  const text = head('FOOTPRINT', 'fp1') + rec('META', 'META', { title: 'PAD_ONLY' })
    + rec('PAD', 'p1', { layerId: 1, num: '1', centerX: -30, centerY: 0, defaultPad: { padType: 'RECT', width: 20, height: 20 } })
    + rec('PAD', 'p2', { layerId: 1, num: '2', centerX: 30, centerY: 0, defaultPad: { padType: 'RECT', width: 20, height: 20 } })
    + deviceDoc('dev1', 'fp1')
    + pcb(comp('c1', 'R1', 0, 0, 'dev1') + comp('c2', 'R2', 20, 0, 'dev1'))
  const dir = project(text)
  try {
    const r = await courtyard.run({ cwd: dir })
    assert.equal(r.status, 'pass') // warn 不阻断
    assert.ok(r.findings.some((f) => f.level === 'warn' && /焊盘包围盒/.test(f.message)))
    assert.equal(r.evidence.fallbackPads, 2)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-21e: 没有 .epcb2 → skip', async () => {
  const dir = project('nothing', 'readme.txt')
  try {
    const r = await courtyard.run({ cwd: dir })
    assert.equal(r.status, 'skip')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-21f: toBoard 旋转 90°', () => {
  const p = toBoard([10, 0], { x: 100, y: 200, angle: 90, layer: 1 })
  assert.ok(Math.abs(p[0] - 100) < 1e-6)
  assert.ok(Math.abs(p[1] - 210) < 1e-6)
})

test('case-21g: 底层先 y=-y 再旋转（与官方回读对齐）', () => {
  const p = toBoard([10, 20], { x: 0, y: 0, angle: 0, layer: 2 })
  assert.ok(Math.abs(p[0] - 10) < 1e-6)
  assert.ok(Math.abs(p[1] + 20) < 1e-6)
})

test('case-21h: overlapOf 只在真正相交时返回重叠量', () => {
  const a = { minX: 0, minY: 0, maxX: 10, maxY: 10 }
  const b = { minX: 5, minY: 5, maxX: 15, maxY: 15 }
  const c = { minX: 20, minY: 20, maxX: 30, maxY: 30 }
  assert.deepEqual(overlapOf(a, b), { ox: 5, oy: 5 })
  assert.equal(overlapOf(a, c), null)
})

test('case-21i: footprintBodies / deviceFootprints / componentPlacements 解析链路', () => {
  const text = footprintDoc('fp1') + deviceDoc('dev1', 'fp1')
    + pcb(comp('c1', 'R1', 10, 20, 'dev1'))
  const records = text.split('\n').map(parseRecord).filter((r) => r !== null)
  const bodies = footprintBodies(records)
  assert.ok(bodies.has('fp1'))
  assert.equal(bodies.get('fp1').source, 'shape')
  assert.equal(deviceFootprints(records).get('dev1'), 'fp1')
  const comps = componentPlacements(records)
  assert.equal(comps.length, 1)
  assert.equal(comps[0].designator, 'R1')
  assert.equal(comps[0].deviceUuid, 'dev1')
  const box = placedBBox(bodies.get('fp1').bbox, comps[0])
  assert.ok(box.minX <= 10 && box.maxX >= 10)
})
