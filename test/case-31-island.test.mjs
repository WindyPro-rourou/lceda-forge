/**
 * 测试案例 31：孤铜检测（铺铜连通分量）
 *
 * ## 关键实测纠正
 *
 * 嘉立创把复杂铜皮多边形**三角化**存储：`POURED.pourFill` 里是大量共享顶点的三角形。
 * 真实板（USB 灯，DRC 全绿）有 **612 个三角形**，若逐个判面积会误报 162 个「孤铜」。
 *
 * 正确做法：按共享顶点做并查集，合并成**连通分量**再判总面积。
 *   USB 灯：612 个三角形 → 8 个连通分量（主铜皮 1961mm² / 480 面）
 *   WORDO 4L：10 个三角形 → 8 个连通分量（主铜皮 75626mm²）
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import * as island from '../src/checks/island.js'
import { parsePourFills, copperComponents, DEFAULTS } from '../src/checks/island.js'

const head = (docType, uuid) => `{"type":"DOCHEAD","ticket":0}||{"docType":"${docType}","uuid":"${uuid}"}|\n`
const rec = (type, id, body, ticket = 1) => `{"type":"${type}","ticket":${ticket},"id":${JSON.stringify(id)}}||${JSON.stringify(body)}|\n`

/** 生成一个矩形铜皮（单位 10mil）。 */
const rect = (x1, y1, x2, y2, id = 'f1') => ({
  id, fill: true, strokeWidth: 0,
  path: [[x1, y1, 'L', x2, y1, x2, y2, x1, y2, x1, y1]],
})

/**
 * 一块板：POUR + POURED。
 * @param {object} o { pourId, net, layer, keepIsland, fills }
 */
function board({ pourId = 'p1', net = 'GND', layer = 2, keepIsland = false, fills = [], omitPour = false } = {}) {
  let s = head('PCB', 'pcb1')
  if (!omitPour) {
    s += rec('POUR', pourId, { netName: net, layerId: layer, name: `${net}_POUR`, keepIsland, pourType: { pourType: 'SOLID', fineness: 8 }, path: [[0, 0, 'L', 100, 0, 100, 100, 0, 100, 0, 0]] })
  }
  s += rec('POURED', JSON.stringify(['POURED', pourId]), { pourFill: fills })
  return s
}

function project(text) {
  const dir = mkdtempSync(join(tmpdir(), 'lceda-forge-case31-'))
  writeFileSync(join(dir, 'b.epcb2'), text, 'utf8')
  return dir
}

test('case-31a: 阈值与常量', () => {
  assert.equal(DEFAULTS.suspectMm2, 1.0)
  assert.equal(DEFAULTS.tinyMm2, 0.1)
  assert.equal(DEFAULTS.minPoints, 3)
  assert.equal(DEFAULTS.maxAspect, 50)
})

test('case-31b: parsePourFills 单位转 mil（×10）', () => {
  const fills = parsePourFills({ pourFill: [rect(10, 20, 30, 40)] })
  assert.equal(fills.length, 1)
  // 坐标 10 → 100mil
  assert.equal(fills[0].pts[0][0], 100)
  assert.equal(fills[0].pts[0][1], 200)
})

test('case-31c: parseRing 去重首尾重复点', () => {
  // 4 个点但首尾相同 → 实际 3 个顶点
  const fills = parsePourFills({ pourFill: [{ id: 'x', fill: true, strokeWidth: 0, path: [[0, 0, 'L', 10, 0, 10, 10, 0, 0]] }] })
  assert.equal(fills[0].pts.length, 3, '首尾重复点应去重')
  assert.equal(fills[0].rings, 1)
})

test('case-31c2: parseRing 正确处理 ARC（3 个参数：角度 + 终点）', () => {
  // [x, y, "L", x2, y2, "ARC", 角度, x3, y3]
  const ring = [0, 0, 'L', 10, 0, 'ARC', 90, 10, 10]
  const fills = parsePourFills({ pourFill: [{ id: 'a', fill: true, strokeWidth: 0, path: [ring] }] })
  assert.equal(fills.length, 1)
  // ARC 应被离散成多个点（> 3）
  assert.ok(fills[0].pts.length > 3, `ARC 应离散成多点，实际 ${fills[0].pts.length}`)
  // 终点应是 (100, 100)（×10 转 mil）
  const last = fills[0].pts[fills[0].pts.length - 1]
  assert.ok(Math.abs(last[0] - 100) < 0.01 && Math.abs(last[1] - 100) < 0.01, `终点应为 (100,100)，实际 ${JSON.stringify(last)}`)
  // 角度值不应被当成坐标
  assert.ok(!fills[0].pts.some((p) => Math.abs(p[0] - 900) < 1), 'ARC 的角度 90 不应成为坐标（否则 ×10 = 900）')
})

test('case-31c3: parseRing 正确处理多 ring（外轮廓 + 孔洞）', () => {
  const outer = [0, 0, 'L', 100, 0, 100, 100, 0, 100, 0, 0]
  const hole = [40, 40, 'L', 60, 40, 60, 60, 40, 60, 40, 40]
  const fills = parsePourFills({ pourFill: [{ id: 'm', fill: true, strokeWidth: 0, path: [outer, hole] }] })
  assert.equal(fills.length, 2, '每个 ring 应是一个多边形')
  assert.equal(fills[0].rings, 2)
})

test('case-31d: 细长碎片边界判为退化', () => {
  // 1000×1 mil 的细长条：长宽比 1000 > 50
  const fills = parsePourFills({ pourFill: [{ id: 'x', fill: true, strokeWidth: 0, path: [[0, 0, 'L', 100, 0, 100, 0.1, 0, 0]] }] })
  assert.equal(fills[0].degenerate, true)
})

test('case-31e: copperComponents 按共享顶点合并（三角剖分不误报）', () => {
  // 两个共享顶点 (0,0) 的三角形 → 应合并成 1 个分量
  const fills = parsePourFills({
    pourFill: [
      { id: 'a', fill: true, strokeWidth: 0, path: [[0, 0, 'L', 10, 0, 10, 10, 0, 0]] },
      { id: 'b', fill: true, strokeWidth: 0, path: [[0, 0, 'L', 10, 10, 0, 10, 0, 0]] },
    ],
  }).filter((f) => f.fill && !f.degenerate)
  const comps = copperComponents(fills)
  assert.equal(comps.length, 1, '共享顶点应合并为 1 个连通分量')
  assert.equal(comps[0].polys, 2)
})

test('case-31f: 不共享顶点的三角形是独立分量', () => {
  const fills = parsePourFills({
    pourFill: [
      { id: 'a', fill: true, strokeWidth: 0, path: [[0, 0, 'L', 10, 0, 10, 10, 0, 0]] },
      { id: 'b', fill: true, strokeWidth: 0, path: [[50, 50, 'L', 60, 50, 60, 60, 50, 50]] },
    ],
  }).filter((f) => f.fill && !f.degenerate)
  const comps = copperComponents(fills)
  assert.equal(comps.length, 2)
})

test('case-31g: 大铜皮 → pass', async () => {
  // 1000×1000 mil = 25.4×25.4mm ≈ 645mm²
  const dir = project(board({ fills: [rect(0, 0, 100, 100)] }))
  try {
    const r = await island.run({ cwd: dir })
    assert.equal(r.status, 'pass', JSON.stringify(r.findings))
    assert.equal(r.evidence.components, 1)
    assert.ok(r.evidence.totalAreaMm2 > 600)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-31h: 极小孤铜 → warn（不阻断，因可能是清除残留）', async () => {
  // 2×2 mil ≈ 0.00026mm²
  const dir = project(board({ fills: [rect(0, 0, 0.2, 0.2)] }))
  try {
    const r = await island.run({ cwd: dir })
    assert.equal(r.status, 'pass', '实测：量产板上存在清除残留，不应判 FAIL')
    assert.ok(r.findings.some((f) => f.level === 'warn' && /极小残留铜皮/.test(f.message)))
    assert.equal(r.evidence.tiny, 1)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-31i: 疑似孤铜（0.1~1mm²）→ warn', async () => {
  // 20×20 mil ≈ 0.26mm²
  const dir = project(board({ fills: [rect(0, 0, 2, 2)] }))
  try {
    const r = await island.run({ cwd: dir })
    assert.equal(r.status, 'pass')
    assert.ok(r.findings.some((f) => f.level === 'warn' && /疑似孤铜/.test(f.message)))
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-31j: keepIsland=false 时提示设计意图', async () => {
  const dir = project(board({ keepIsland: false, fills: [rect(0, 0, 2, 2)] }))
  try {
    const r = await island.run({ cwd: dir })
    assert.ok(r.findings.some((f) => /keepIsland=false/.test(f.message)))
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-31k: 关联 POUR 拿到网络与层', async () => {
  const dir = project(board({ pourId: 'px', net: '+3V3', layer: 16, fills: [rect(0, 0, 2, 2)] }))
  try {
    const r = await island.run({ cwd: dir })
    assert.ok(r.findings.some((f) => /\+3V3@L16/.test(f.message)), JSON.stringify(r.findings))
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-31l: POUR 已删除但铜皮残留 → 标注「对应 POUR 已删除」', async () => {
  const dir = project(board({ omitPour: true, fills: [rect(0, 0, 2, 2)] }))
  try {
    const r = await island.run({ cwd: dir })
    assert.ok(r.findings.some((f) => /对应 POUR 已删除/.test(f.message)), JSON.stringify(r.findings))
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-31m: 多个孤铜分别报告', async () => {
  const dir = project(board({
    fills: [rect(0, 0, 2, 2, 'a'), rect(50, 50, 52, 52, 'b'), rect(90, 90, 92, 92, 'c')],
  }))
  try {
    const r = await island.run({ cwd: dir })
    assert.equal(r.evidence.components, 3)
    assert.equal(r.evidence.suspects, 3)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-31n: 描边（fill:false）不参与孤铜判定', async () => {
  const dir = project(board({
    fills: [
      rect(0, 0, 100, 100),
      { id: 'line', fill: false, strokeWidth: 1, path: [[0, 0, 'L', 10, 10]] },
    ],
  }))
  try {
    const r = await island.run({ cwd: dir })
    assert.equal(r.evidence.strokes, 1)
    assert.equal(r.evidence.components, 1)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-31o: POURED 存在但 pourFill 全空 → info 提示', async () => {
  const dir = project(board({ fills: [] }))
  try {
    const r = await island.run({ cwd: dir })
    assert.equal(r.status, 'pass')
    assert.equal(r.evidence.pouredRecords, 1)
    assert.ok(r.findings.some((f) => /pourFill 全空/.test(f.message)), JSON.stringify(r.findings))
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-31o2: 完全没有 POURED 记录 → info 提示', async () => {
  // 只有 POUR，没有 POURED
  let s = head('PCB', 'pcb1')
  s += rec('POUR', 'p1', { netName: 'GND', layerId: 2, name: 'GND_POUR', keepIsland: false, path: [[0, 0, 'L', 100, 0, 100, 100, 0, 100, 0, 0]] })
  const dir = project(s)
  try {
    const r = await island.run({ cwd: dir })
    assert.equal(r.status, 'pass')
    assert.equal(r.evidence.pouredRecords, 0)
    assert.ok(r.findings.some((f) => /没有 POURED 记录/.test(f.message)), JSON.stringify(r.findings))
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-31p: 没有 .epcb2 → skip', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'lceda-forge-case31-empty-'))
  try {
    const r = await island.run({ cwd: dir })
    assert.equal(r.status, 'skip')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-31q: config.expect 可覆盖阈值', async () => {
  const dir = project(board({ fills: [rect(0, 0, 2, 2)] }))
  try {
    // 把疑似阈值降到 0.01mm²，则 0.26mm² 不再算孤铜
    const r = await island.run({ cwd: dir, config: { expect: { suspectMm2: 0.01, tinyMm2: 0.001 } } })
    assert.equal(r.evidence.suspects, 0)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})
