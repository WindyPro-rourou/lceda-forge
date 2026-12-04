/**
 * 测试案例 33：叠层质量（参考平面 / 信号层相邻）
 *
 * 官方四条基本原则（嘉立创 wiki「六层板通用叠层参考」，2026-12 核对）：
 *   1. 元器件面（顶层）与焊接面（底层）下方优先设置完整地平面
 *   2. 尽可能避免两个信号层直接相邻，减少层间串扰
 *   3. 所有信号层尽可能与地平面相邻，确保回流路径连续
 *   4. 关键信号紧邻地层布线，走线不跨参考平面分割区
 *
 * ## 关键实测纠正
 *
 * 内层常「既有走线又有铺铜」（WORDO 4L 的层 15 有 194 条走线 + GND 平面）。
 * 初版把它纯归为信号层、丢掉铺铜信息，导致 18 条误报。
 * 正确做法：信号层要同时记录 `hasRef`（自带参考铺铜）。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import * as sq from '../src/checks/stackup-quality.js'
import { classifyLayer, matchPlan, SIX_LAYER_PLANS, FOUR_LAYER_PLANS } from '../src/checks/stackup-quality.js'
import { parseRecord } from '../src/format/epcb2.js'

/** 把若干行文本解析成记录数组（复用真实解析器）。 */
const parseAll = (lines) => lines.map((s) => parseRecord(s.trim())).filter((r) => r !== null)

const head = (docType, uuid) => `{"type":"DOCHEAD","ticket":0}||{"docType":"${docType}","uuid":"${uuid}"}|\n`
const rec = (type, id, body, ticket = 1) => `{"type":"${type}","ticket":${ticket},"id":${JSON.stringify(id)}}||${JSON.stringify(body)}|\n`

const line = (id, layer, x1, y1, x2, y2, net = 'SIG') =>
  rec('LINE', id, { netName: net, layerId: layer, startX: x1, startY: y1, endX: x2, endY: y2, width: 10 })
const pour = (id, layer, net) =>
  rec('POUR', id, { netName: net, layerId: layer, name: `${net}_${layer}`, keepIsland: false, path: [[0, 0, 'L', 1000, 0, 1000, 1000, 0, 1000, 0, 0]] })
const pad = (id, layer) => rec('PAD', id, { layerId: layer, num: '1', centerX: 100, centerY: 100, defaultPad: { width: 20, height: 20 } })

function project(text) {
  const dir = mkdtempSync(join(tmpdir(), 'lceda-forge-case33-'))
  writeFileSync(join(dir, 'b.epcb2'), text, 'utf8')
  return dir
}
const pcb = (lines) => head('PCB', 'pcb1') + lines.join('')

test('case-33a: 官方方案表完整', () => {
  assert.equal(SIX_LAYER_PLANS.length, 4)
  assert.deepEqual(SIX_LAYER_PLANS[2].seq, ['S', 'G', 'S', 'G', 'P', 'S'], '方案三是高速首选')
  assert.match(SIX_LAYER_PLANS[2].note, /高速设计首选/)
  assert.equal(FOUR_LAYER_PLANS.length, 2)
  assert.deepEqual(FOUR_LAYER_PLANS[0].seq, ['S', 'G', 'P', 'S'])
})

test('case-33b: classifyLayer 识别纯信号层', () => {
  const recs = parseAll([line('l1', 1, 0, 0, 100, 0)])
  const info = classifyLayer(recs, 1)
  assert.equal(info.type, 'S')
  assert.equal(info.hasRef, false)
  assert.equal(info.lines, 1)
})

test('case-33c: classifyLayer 识别带参考铺铜的信号层（实测纠正）', () => {
  const recs = parseAll([line('l1', 15, 0, 0, 100, 0), pour('p1', 15, 'GND')])
  const info = classifyLayer(recs, 15)
  assert.equal(info.type, 'S', '有走线 → 信号层')
  assert.equal(info.hasRef, true, '但自带 GND 参考铺铜')
  assert.deepEqual(info.refNets, ['GND'])
})

test('case-33d: classifyLayer 识别纯地平面', () => {
  const recs = parseAll([pour('p1', 15, 'GND')])
  const info = classifyLayer(recs, 15)
  assert.equal(info.type, 'G')
  assert.equal(info.hasRef, true)
})

test('case-33e: classifyLayer 识别纯电源平面', () => {
  const recs = parseAll([pour('p1', 16, '+3V3')])
  const info = classifyLayer(recs, 16)
  assert.equal(info.type, 'P')
})

test('case-33f: classifyLayer 识别空层', () => {
  const info = classifyLayer([], 99)
  assert.equal(info.type, 'E')
  assert.equal(info.hasRef, false)
})

test('case-33g: matchPlan 匹配官方方案', () => {
  const m = matchPlan(['S', 'G', 'S', 'G', 'P', 'S'], SIX_LAYER_PLANS)
  assert.equal(m.plan.name, '方案三')
  assert.equal(m.score, 1)
})

test('case-33h: matchPlan 部分匹配给相似度', () => {
  const m = matchPlan(['S', 'S', 'S', 'S', 'S', 'S'], SIX_LAYER_PLANS)
  assert.ok(m !== null)
  assert.ok(m.score < 1)
})

test('case-33i: matchPlan 层数不符返回 null', () => {
  assert.equal(matchPlan(['S', 'G', 'S'], SIX_LAYER_PLANS), null)
  assert.equal(matchPlan(['S', 'G', 'S'], FOUR_LAYER_PLANS), null)
})

test('case-33j: 四层标准叠层 → 无 warn', async () => {
  const dir = project(pcb([
    line('l1', 1, 0, 0, 100, 0),
    pour('p1', 15, 'GND'),
    pour('p2', 16, '+3V3'),
    line('l2', 2, 0, 0, 100, 0),
  ]))
  try {
    const r = await sq.run({ cwd: dir })
    assert.equal(r.status, 'pass')
    const warns = r.findings.filter((f) => f.level === 'warn')
    assert.equal(warns.length, 0, JSON.stringify(warns))
    assert.deepEqual(r.evidence.files[0].seq, ['S', 'G', 'P', 'S'])
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-33k: 四层全信号无参考 → warn（原则 2 + 3）', async () => {
  const dir = project(pcb([
    line('l1', 1, 0, 0, 100, 0),
    line('l2', 15, 0, 0, 100, 0),
    line('l3', 16, 0, 0, 100, 0),
    line('l4', 2, 0, 0, 100, 0),
  ]))
  try {
    const r = await sq.run({ cwd: dir })
    assert.ok(r.findings.some((f) => f.level === 'warn' && /信号层直接相邻且都无参考铺铜/.test(f.message)))
    assert.ok(r.findings.some((f) => f.level === 'warn' && /没有相邻参考平面/.test(f.message)))
    assert.ok(r.findings.some((f) => f.level === 'warn' && /顶层下方.*没有参考平面/.test(f.message)))
    assert.ok(r.findings.some((f) => f.level === 'warn' && /底层上方.*没有参考平面/.test(f.message)))
    assert.equal(r.status, 'pass', '叠层质量是建议，不阻断')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-33k2: 四层标准 S-G-P-S 底层参考电源平面 → 只给 info（回归误报修正）', async () => {
  const dir = project(pcb([
    line('l1', 1, 0, 0, 100, 0),
    pour('p1', 15, 'GND'),
    pour('p2', 16, '+3V3'),
    line('l2', 2, 0, 0, 100, 0),
  ]))
  try {
    const r = await sq.run({ cwd: dir })
    assert.equal(r.findings.filter((f) => f.level === 'warn').length, 0, JSON.stringify(r.findings))
    assert.ok(r.findings.some((f) => f.level === 'info' && /底层参考平面是电源层/.test(f.message)))
    assert.ok(r.findings.some((f) => f.level === 'info' && /四层标准/.test(f.message)))
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-33l: 信号层带参考铺铜 → 只给 info（回归误报修正）', async () => {
  // 真实板形态：每层都有走线 + 铺铜
  const dir = project(pcb([
    line('l1', 1, 0, 0, 100, 0), pour('p1', 1, 'GND'),
    line('l2', 15, 0, 0, 100, 0), pour('p2', 15, 'GND'),
    line('l3', 16, 0, 0, 100, 0), pour('p3', 16, '+3V3'),
    line('l4', 2, 0, 0, 100, 0), pour('p4', 2, 'GND'),
  ]))
  try {
    const r = await sq.run({ cwd: dir })
    const warns = r.findings.filter((f) => f.level === 'warn')
    assert.equal(warns.length, 0, `不应有 warn：${JSON.stringify(warns)}`)
    assert.ok(r.findings.some((f) => f.level === 'info' && /已部分屏蔽/.test(f.message)))
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-33m: 只有 2 层 → 跳过原则 1', async () => {
  const dir = project(pcb([line('l1', 1, 0, 0, 100, 0), line('l2', 2, 0, 0, 100, 0)]))
  try {
    const r = await sq.run({ cwd: dir })
    assert.equal(r.findings.filter((f) => /顶层下方/.test(f.message)).length, 0, '2 层板不判原则 1')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-33n: 走线方向正交 → detail 标注缓解', async () => {
  const dir = project(pcb([
    line('l1', 1, 0, 0, 1000, 0),   // 水平
    line('l2', 15, 0, 0, 0, 1000),  // 垂直
  ]))
  try {
    const r = await sq.run({ cwd: dir })
    const f = r.findings.find((x) => /信号层直接相邻/.test(x.message))
    assert.ok(f !== undefined)
    assert.match(f.detail, /已正交/)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-33o: 没有 .epcb2 → skip', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'lceda-forge-case33-empty-'))
  try {
    const r = await sq.run({ cwd: dir })
    assert.equal(r.status, 'skip')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-33p: 证据含层明细与官方方案表', async () => {
  const dir = project(pcb([
    line('l1', 1, 0, 0, 100, 0),
    pour('p1', 15, 'GND'),
    pour('p2', 16, '+3V3'),
    line('l2', 2, 0, 0, 100, 0),
  ]))
  try {
    const r = await sq.run({ cwd: dir })
    assert.equal(r.evidence.files.length, 1)
    assert.equal(r.evidence.files[0].layers.length, 4)
    assert.ok(Array.isArray(r.evidence.sixLayerPlans))
    assert.ok(Array.isArray(r.evidence.fourLayerPlans))
    // 每层都记录了 hasRef
    for (const l of r.evidence.files[0].layers) assert.ok(typeof l.hasRef === 'boolean')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

