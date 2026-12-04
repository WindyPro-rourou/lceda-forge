/**
 * 测试案例 22：物理连通性（焊盘级并查集）
 *
 * 补 DRC 盲区：DRC 的 Connection 只比对原理图↔PCB 网表，不查焊盘是否真的连上铜。
 * 真实项目出现过「DRC 全零但有 15 个悬空焊盘」。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import * as connectivity from '../src/checks/connectivity.js'
import { pointInPolygon, polygonOf, collectGeometry, analyzeConnectivity } from '../src/format/connectivity.js'
import { parseRecord } from '../src/format/epcb2.js'
import { COMPONENT_SHAPE_LAYER } from '../src/format/footprint.js'

const head = (docType, uuid) => `{"type":"DOCHEAD","ticket":0}||{"docType":"${docType}","uuid":"${uuid}"}|\n`
const rec = (type, id, body, ticket = 1) => `{"type":"${type}","ticket":${ticket},"id":${JSON.stringify(id)}}||${JSON.stringify(body)}|\n`

/** 两个焊盘的封装：1 号在 (-50,0)，2 号在 (50,0)，各 20×20mil。 */
function footprintDoc(uuid) {
  return head('FOOTPRINT', uuid) + rec('META', 'META', { title: 'FP2' })
    + rec('PAD', 'p1', { layerId: 1, num: '1', centerX: -50, centerY: 0, defaultPad: { padType: 'RECT', width: 20, height: 20 } })
    + rec('PAD', 'p2', { layerId: 1, num: '2', centerX: 50, centerY: 0, defaultPad: { padType: 'RECT', width: 20, height: 20 } })
    + rec('POLY', 's1', { layerId: COMPONENT_SHAPE_LAYER, width: 2, path: [-60, -20, 'L', 60, -20, 60, 20, -60, 20, -60, -20] })
}
const deviceDoc = (uuid, fp) => head('DEVICE', uuid) + rec('META', 'META', { title: 'D', attributes: { Footprint: fp } })
const attrDoc = (compId, designator) => rec('ATTR', 'a' + compId, { parentId: compId, key: 'Designator', value: designator })
const compDoc = (id, dev, x, y, layer = 1) =>
  rec('COMPONENT', id, { layerId: layer, x, y, angle: 0, attrs: { DeviceName: JSON.stringify({ name: 'D', uuid: dev }) } })
const padNetDoc = (compId, pin, net) =>
  rec('PAD_NET', JSON.stringify(['PAD_NET', compId, pin, 'e' + pin]), { padNet: net })
const lineDoc = (id, net, layer, x1, y1, x2, y2) =>
  rec('LINE', id, { netName: net, layerId: layer, startX: x1, startY: y1, endX: x2, endY: y2, width: 10 })

function project(text) {
  const dir = mkdtempSync(join(tmpdir(), 'lceda-forge-case22-'))
  writeFileSync(join(dir, 'b.epcb2'), text, 'utf8')
  return dir
}

/**
 * 两个元件：c1 在 (0,0)，c2 在 (300,0)。
 * SIG 网络只有 c1-2 与 c2-1 两个焊盘，可用走线或铺铜连起来；
 * c1-1 / c2-2 各自独立网络（单焊盘网络不算未连通）。
 * c3 的焊盘没有任何 PAD_NET → 空网络焊盘。
 */
function board({ connect = true, extra = '', noNetComponent = false }) {
  return footprintDoc('fp1') + deviceDoc('dev1', 'fp1')
    + head('PCB', 'pcb1')
    + compDoc('c1', 'dev1', 0, 0) + attrDoc('c1', 'R1')
    + compDoc('c2', 'dev1', 300, 0) + attrDoc('c2', 'R2')
    + (noNetComponent ? compDoc('c3', 'dev1', 600, 0) + attrDoc('c3', 'R3') : '')
    + padNetDoc('c1', '1', 'A') + padNetDoc('c1', '2', 'SIG')
    + padNetDoc('c2', '1', 'SIG') + padNetDoc('c2', '2', 'B')
    + (connect ? lineDoc('l1', 'SIG', 1, 50, 0, 250, 0) : '')
    + extra
}

test('case-22a: 走线把两个焊盘连起来 → pass', async () => {
  const dir = project(board({ connect: true }))
  try {
    const r = await connectivity.run({ cwd: dir })
    assert.equal(r.status, 'pass', JSON.stringify(r.findings))
    assert.equal(r.evidence.disconnected, 0)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-22b: 走线缺失 → 同一网络两个焊盘不连通 → fail', async () => {
  const dir = project(board({ connect: false }))
  try {
    const r = await connectivity.run({ cwd: dir })
    assert.equal(r.status, 'fail')
    const f = r.findings.find((x) => /物理未连通/.test(x.message))
    assert.ok(f !== undefined, '应报物理未连通')
    assert.match(f.message, /SIG/)
    assert.match(f.message, /2 个焊盘分成 2 组/)
    // 第一组算「已连」，其余组算悬空
    assert.match(f.message, /R2-1/)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-22c: 铺铜把焊盘连起来 → pass（必须用实际铜皮 POURED）', async () => {
  // **评审 CRITICAL-2**：`analyzeConnectivity` 现在只认 `actual === true` 的铜皮
  // （POURED.pourFill 的实际填充）。POUR 设计区域（actual:false）不再参与 union ——
  // 旧实现不区分 actual → 设计区域覆盖整板 → 「GND 永远连通」（结构性漏报）。
  const pour = rec('POUR', 'pour1', {
    netName: 'SIG', layerId: 1, name: 'SIG_POUR',
    path: [[-100, -100, 'L', 400, -100, 400, 100, -100, 100, -100, -100]],
  })
  // 实际铜皮：同一 pourId 的 POURED
  const poured = rec('POURED', JSON.stringify(['POURED', 'pour1']), {
    pourFill: [{ id: 'f1', fill: true, strokeWidth: 0, path: [[-100, -100, 'L', 400, -100, 400, 100, -100, 100, -100, -100]] }],
  })
  const dir = project(board({ connect: false, extra: pour + poured }))
  try {
    const r = await connectivity.run({ cwd: dir })
    assert.equal(r.status, 'pass', `${r.summary} ${JSON.stringify(r.findings)}`)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-22c2: 只有设计区域（无实际铜皮）→ 判未连通（评审 CRITICAL-2）', async () => {
  // 两个焊盘相距很远，只有 POUR 设计区域覆盖、无 POURED 实际铜皮
  // → 旧实现会假 PASS（设计区域参与 union），现在应正确报未连通
  const pour = rec('POUR', 'pour1', {
    netName: 'SIG', layerId: 1, name: 'SIG_POUR',
    path: [[-100, -100, 'L', 400, -100, 400, 100, -100, 100, -100, -100]],
  })
  const dir = project(board({ connect: false, extra: pour }))
  try {
    const r = await connectivity.run({ cwd: dir })
    assert.equal(r.status, 'fail', `只有设计区域不应判连通：${r.summary}`)
    assert.ok(r.findings.some((f) => /物理未连通/.test(f.message)), JSON.stringify(r.findings))
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-22d: 空网络焊盘 → warn', async () => {
  const dir = project(board({ connect: true, noNetComponent: true }))
  try {
    const r = await connectivity.run({ cwd: dir })
    assert.ok(r.findings.some((f) => f.level === 'warn' && /空网络焊盘/.test(f.message)))
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-22e: 位号从 ATTR 记录解析（不是 COMPONENT.attrs）', async () => {
  const records = board({ connect: true }).split('\n').map(parseRecord).filter((r) => r !== null)
  const geo = collectGeometry(records)
  const refs = geo.pads.map((p) => p.ref).sort()
  assert.ok(refs.includes('R1'), `应含 R1，实际 ${refs.join(',')}`)
  assert.ok(refs.includes('R2'))
})

test('case-22f: 网络名取自 body.padNet（不是 netName）', async () => {
  const records = board({ connect: true }).split('\n').map(parseRecord).filter((r) => r !== null)
  const geo = collectGeometry(records)
  const nets = new Set(geo.pads.map((p) => p.net))
  assert.ok(nets.has('SIG'), '应含 SIG，实际 ' + [...nets].join(','))
  assert.ok(nets.has('A'))
  assert.ok(nets.has('B'))
})

test('case-22g: pointInPolygon 射线法', () => {
  const sq = [[0, 0], [10, 0], [10, 10], [0, 10]]
  assert.equal(pointInPolygon(5, 5, sq), true)
  assert.equal(pointInPolygon(15, 5, sq), false)
  assert.equal(pointInPolygon(-1, 5, sq), false)
})

test('case-22h: polygonOf 处理 POUR 的嵌套 path', () => {
  const nested = [[0, 0, 'L', 10, 0, 10, 10, 0, 10, 0, 0]]
  assert.deepEqual(polygonOf(nested), [[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]])
  const flat = [0, 0, 'L', 10, 0, 10, 10]
  assert.deepEqual(polygonOf(flat), [[0, 0], [10, 0], [10, 10]])
})

test('case-22i: 没有 .epcb2 → skip', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'lceda-forge-case22-empty-'))
  try {
    const r = await connectivity.run({ cwd: dir })
    assert.equal(r.status, 'skip')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-22j: analyzeConnectivity 报告分组数', () => {
  const records = board({ connect: false }).split('\n').map(parseRecord).filter((r) => r !== null)
  const r = analyzeConnectivity(collectGeometry(records))
  const sig = r.nets.find((n) => n.net === 'SIG')
  assert.ok(sig !== undefined)
  assert.equal(sig.groups, 2)
  assert.equal(sig.pads, 2)
})
