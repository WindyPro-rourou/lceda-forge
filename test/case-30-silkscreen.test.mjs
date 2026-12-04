/**
 * 测试案例 30：丝印可读性（silkscreen）
 *
 * 数据来源（实测 4.1.97）：
 *   ATTR { parentId, key:'Designator', value, layerId(3=顶层丝印/4=底层丝印), x, y, fontSize, strokeWidth, angle, origin }
 *   STRING { layerId, x, y, text, fontSize }
 *   COMPONENT { layerId(1=顶层/2=底层), x, y, angle }
 *
 * 重点回归：**位号与相邻元件本体轮廓重叠不是缺陷** —— 真实量产板（DRC 全绿）
 * 上这是正常设计（丝印印在阻焊层、贴装前完成，器件盖住丝印不影响焊接）。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import * as silkscreen from '../src/checks/silkscreen.js'
import { textBox, SILK_TOP, SILK_BOTTOM, COMP_TOP, COMP_BOTTOM, DEFAULTS } from '../src/checks/silkscreen.js'
import { COMPONENT_SHAPE_LAYER } from '../src/format/footprint.js'

const head = (docType, uuid) => `{"type":"DOCHEAD","ticket":0}||{"docType":"${docType}","uuid":"${uuid}"}|\n`
const rec = (type, id, body, ticket = 1) => `{"type":"${type}","ticket":${ticket},"id":${JSON.stringify(id)}}||${JSON.stringify(body)}|\n`

/** 100×100mil 本体、两个焊盘的封装。 */
function footprintDoc(uuid) {
  return head('FOOTPRINT', uuid) + rec('META', 'META', { title: 'FP' })
    + rec('PAD', 'p1', { layerId: 1, num: '1', centerX: -25, centerY: 0, defaultPad: { width: 20, height: 20 } })
    + rec('POLY', 's1', { layerId: COMPONENT_SHAPE_LAYER, width: 2, path: [-50, -50, 'L', 50, -50, 50, 50, -50, 50, -50, -50] })
}
const deviceDoc = (uuid, fp) => head('DEVICE', uuid) + rec('META', 'META', { title: 'D', attributes: { Footprint: fp } })

/**
 * 一块板：可指定元件位置、位号参数。
 * @param {object} o { comps: [{id, ref, x, y, layer}], desigs: [{parentId, value, x, y, font, layer, angle, origin}] }
 */
function board({ comps = [], desigs = [], texts = [] } = {}) {
  let s = footprintDoc('fp1') + deviceDoc('dev1', 'fp1') + head('PCB', 'pcb1')
  for (const c of comps) {
    s += rec('COMPONENT', c.id, {
      layerId: c.layer ?? COMP_TOP, x: c.x ?? 0, y: c.y ?? 0, angle: c.angle ?? 0,
      attrs: { DeviceName: JSON.stringify({ name: 'D', uuid: 'dev1' }) },
    })
  }
  for (const d of desigs) {
    s += rec('ATTR', 'a' + d.parentId, {
      parentId: d.parentId, key: 'Designator', value: d.value,
      layerId: d.layer ?? SILK_TOP, x: d.x ?? 0, y: d.y ?? 0,
      fontSize: d.font ?? 45, strokeWidth: 6, angle: d.angle ?? 0, origin: d.origin ?? 'LEFT_BOTTOM',
    })
  }
  for (const [i, t] of texts.entries()) {
    s += rec('STRING', `s${i}`, { layerId: t.layer ?? SILK_TOP, x: t.x ?? 0, y: t.y ?? 0, text: t.text, fontSize: t.font ?? 50, strokeWidth: 5 })
  }
  return s
}

function project(text) {
  const dir = mkdtempSync(join(tmpdir(), 'lceda-forge-case30-'))
  writeFileSync(join(dir, 'b.epcb2'), text, 'utf8')
  return dir
}

test('case-30a: 层 ID 常量与实测一致', () => {
  assert.equal(SILK_TOP, 3)
  assert.equal(SILK_BOTTOM, 4)
  assert.equal(COMP_TOP, 1)
  assert.equal(COMP_BOTTOM, 2)
  assert.equal(DEFAULTS.minFontMil, 30)
  assert.equal(DEFAULTS.hardMinFontMil, 20)
})

test('case-30b: textBox 按 origin + fontSize 估算包围盒', () => {
  const box = textBox({ x: 100, y: 100, fontSize: 40, value: 'R1', origin: 'LEFT_BOTTOM', angle: 0 })
  assert.equal(box.minX, 100)
  assert.equal(box.minY, 100)
  assert.ok(box.maxX > 100, '宽度应 > 0')
  assert.ok(box.maxY > 100, '高度应 > 0')
  // 高度 ≈ 字号 × 1.15
  assert.ok(Math.abs((box.maxY - box.minY) - 46) < 1)
})

test('case-30c: textBox 处理旋转 180°', () => {
  const box = textBox({ x: 100, y: 100, fontSize: 40, value: 'R1', origin: 'LEFT_BOTTOM', angle: 180 })
  assert.ok(box.maxX <= 100, '180° 时文字向左上延伸')
  assert.ok(box.maxY <= 100)
})

test('case-30d: textBox 处理多行文本', () => {
  const one = textBox({ x: 0, y: 0, fontSize: 40, value: 'AB', origin: 'LEFT_BOTTOM', angle: 0 })
  const two = textBox({ x: 0, y: 0, fontSize: 40, value: 'AB\nCD', origin: 'LEFT_BOTTOM', angle: 0 })
  assert.ok((two.maxY - two.minY) > (one.maxY - one.minY), '多行应更高')
})

test('case-30e: 位号齐全、字号正常 → pass', async () => {
  const dir = project(board({
    comps: [{ id: 'c1', x: 0, y: 0 }],
    desigs: [{ parentId: 'c1', value: 'R1', x: 200, y: 200, font: 45 }],
  }))
  try {
    const r = await silkscreen.run({ cwd: dir })
    assert.equal(r.status, 'pass', JSON.stringify(r.findings))
    assert.equal(r.evidence.designators, 1)
    assert.equal(r.evidence.missing, 0)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-30f: 位号缺失 → fail', async () => {
  const dir = project(board({ comps: [{ id: 'c1', x: 0, y: 0 }] }))
  try {
    const r = await silkscreen.run({ cwd: dir })
    assert.equal(r.status, 'fail')
    assert.ok(r.findings.some((f) => /没有位号丝印/.test(f.message)))
    assert.equal(r.evidence.missing, 1)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-30g: 字号过小 → warn；极小 → fail', async () => {
  const small = project(board({
    comps: [{ id: 'c1', x: 0, y: 0 }],
    desigs: [{ parentId: 'c1', value: 'R1', x: 200, y: 200, font: 25 }],
  }))
  try {
    const r = await silkscreen.run({ cwd: small })
    assert.equal(r.status, 'pass')
    assert.ok(r.findings.some((f) => f.level === 'warn' && /字号 25mil/.test(f.message)))
  } finally { rmSync(small, { recursive: true, force: true }) }

  const tiny = project(board({
    comps: [{ id: 'c1', x: 0, y: 0 }],
    desigs: [{ parentId: 'c1', value: 'R1', x: 200, y: 200, font: 15 }],
  }))
  try {
    const r = await silkscreen.run({ cwd: tiny })
    assert.equal(r.status, 'fail')
    assert.ok(r.findings.some((f) => f.level === 'error' && /基本看不清/.test(f.message)))
  } finally { rmSync(tiny, { recursive: true, force: true }) }
})

test('case-30h: 位号层与元件层不匹配 → fail', async () => {
  // 元件在顶层，位号却在底层丝印
  const dir = project(board({
    comps: [{ id: 'c1', x: 0, y: 0, layer: COMP_TOP }],
    desigs: [{ parentId: 'c1', value: 'R1', x: 200, y: 200, layer: SILK_BOTTOM }],
  }))
  try {
    const r = await silkscreen.run({ cwd: dir })
    assert.equal(r.status, 'fail')
    assert.ok(r.findings.some((f) => /丝印层 4.*顶层/.test(f.message)))
    assert.equal(r.evidence.layerMismatch, 1)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-30i: 底层元件 + 底层丝印 → pass', async () => {
  const dir = project(board({
    comps: [{ id: 'c1', x: 0, y: 0, layer: COMP_BOTTOM }],
    desigs: [{ parentId: 'c1', value: 'R1', x: 200, y: 200, layer: SILK_BOTTOM }],
  }))
  try {
    const r = await silkscreen.run({ cwd: dir })
    assert.equal(r.status, 'pass', JSON.stringify(r.findings))
    assert.equal(r.evidence.layerMismatch, 0)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-30j: 位号被相邻元件本体遮挡 → 只给 info（回归误报修正）', async () => {
  // c1 的位号压在 c2 的本体轮廓上（c2 自己的位号放远处，避免干扰）
  const dir = project(board({
    comps: [
      { id: 'c1', x: 0, y: 0 },
      { id: 'c2', x: 300, y: 300 },
    ],
    desigs: [
      { parentId: 'c1', value: 'R1', x: 280, y: 280, font: 45 },
      { parentId: 'c2', value: 'R2', x: 3000, y: 3000, font: 45 },
    ],
  }))
  try {
    const r = await silkscreen.run({ cwd: dir })
    assert.equal(r.status, 'pass', JSON.stringify(r.findings))
    const covered = r.findings.filter((f) => /本体轮廓重叠/.test(f.message))
    assert.ok(covered.length > 0, '应给出提示')
    assert.ok(covered.every((f) => f.level === 'info'), '遮挡只给 info，不给 warn/error')
    assert.match(covered[0].message, /非缺陷/)
    assert.match(covered[0].message, /不影响焊接/)
    assert.equal(r.evidence.covered, 1)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-30k: 位号远离所有元件 → 无遮挡提示', async () => {
  const dir = project(board({
    comps: [{ id: 'c1', x: 0, y: 0 }, { id: 'c2', x: 3000, y: 3000 }],
    desigs: [{ parentId: 'c1', value: 'R1', x: 900, y: 900, font: 45 }],
  }))
  try {
    const r = await silkscreen.run({ cwd: dir })
    assert.equal(r.findings.filter((f) => /本体轮廓重叠/.test(f.message)).length, 0)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-30l: 字号不统一（>2 种）→ warn', async () => {
  const dir = project(board({
    comps: [{ id: 'c1', x: 0, y: 0 }, { id: 'c2', x: 500, y: 0 }, { id: 'c3', x: 900, y: 0 }],
    desigs: [
      { parentId: 'c1', value: 'R1', x: 100, y: 100, font: 45 },
      { parentId: 'c2', value: 'R2', x: 600, y: 100, font: 30 },
      { parentId: 'c3', value: 'R3', x: 1000, y: 100, font: 60 },
    ],
  }))
  try {
    const r = await silkscreen.run({ cwd: dir })
    assert.ok(r.findings.some((f) => f.level === 'warn' && /字号不统一/.test(f.message)))
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-30m: 自由文字被统计', async () => {
  const dir = project(board({
    comps: [{ id: 'c1', x: 0, y: 0 }],
    desigs: [{ parentId: 'c1', value: 'R1', x: 200, y: 200, font: 45 }],
    texts: [{ text: 'WindyPro', x: 100, y: 800 }, { text: 'v1.0', x: 100, y: 700 }],
  }))
  try {
    const r = await silkscreen.run({ cwd: dir })
    assert.equal(r.evidence.texts, 2)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-30n: 没有 .epcb2 → skip', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'lceda-forge-case30-empty-'))
  try {
    const r = await silkscreen.run({ cwd: dir })
    assert.equal(r.status, 'skip')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-30o: config.expect 可覆盖字号阈值', async () => {
  const dir = project(board({
    comps: [{ id: 'c1', x: 0, y: 0 }],
    desigs: [{ parentId: 'c1', value: 'R1', x: 200, y: 200, font: 25 }],
  }))
  try {
    // 放宽到 20mil，则 25mil 应无提示
    const r = await silkscreen.run({ cwd: dir, config: { expect: { minFontMil: 20, hardMinFontMil: 10 } } })
    assert.equal(r.findings.filter((f) => /字号/.test(f.message)).length, 0)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})
