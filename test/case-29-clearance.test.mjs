/**
 * 测试案例 29：安全间距（clearance）
 *
 * 阈值来自嘉立创官方 wiki「PCB设计中的安全间距」：
 *   最小线宽线距 4mil（建议 ≤6mil）/ 免费打样过孔 >11.8/17.7mil /
 *   标准钻头 8/10/12/11.8/13.8/23.6mil / 20H 电源层内缩
 *
 * 重点回归：**真实量产板（DRC 全绿）的铺铜多边形本身就画在 12mil 内缩处**
 * —— 那是设计区域边界，实际铜皮会按安全间距规则再内缩，不能判 FAIL。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import * as clearance from '../src/checks/clearance.js'
import { WIKI } from '../src/checks/clearance.js'

const head = (docType, uuid) => `{"type":"DOCHEAD","ticket":0}||{"docType":"${docType}","uuid":"${uuid}"}|\n`
const rec = (type, id, body, ticket = 1) => `{"type":"${type}","ticket":${ticket},"id":${JSON.stringify(id)}}||${JSON.stringify(body)}|\n`

/** 一个 N×N mil 的板框 + 可选铺铜 / 过孔。 */
function board({ size = 1000, pour = null, vias = [] } = {}) {
  let s = head('PCB', 'pcb1')
  s += rec('POLY', 'outline', { layerId: 11, path: [0, 0, 'L', size, 0, size, size, 0, size, 0, 0] })
  for (const [i, v] of vias.entries()) {
    s += rec('VIA', `v${i}`, { netName: v.net ?? 'GND', centerX: 100 + i * 50, centerY: 100, holeDiameter: v.hole, viaDiameter: v.dia })
  }
  if (pour !== null) {
    // pour: { inset, net, layer, name }
    const a = pour.inset
    const b = size - pour.inset
    s += rec('POUR', 'pour1', {
      netName: pour.net ?? 'GND', layerId: pour.layer ?? 1, name: pour.name ?? 'P',
      path: [[a, a, 'L', b, a, b, b, a, b, a, a]],
    })
  }
  return s
}

/**
 * 一个最小圆形光圈的 Gerber（线宽 = 直径）。
 * **单位陷阱**：`%MOIN*%` 下 %ADD 的数值是**英寸**；`%MOMM*%` 下是毫米。
 * 这里统一用 `%MOMM*%` 并传 mm，避免混淆（parseApertures 会按 %MO 换算成 mm）。
 */
function gerber(diaMm) {
  return `%FSLAX44Y44*%\n%MOMM*%\n%ADD10C,${diaMm.toFixed(4)}*%\nD10*\nX0Y0D02*\nX10000Y0D01*\nM02*\n`
}

function project(files) {
  const dir = mkdtempSync(join(tmpdir(), 'lceda-forge-case29-'))
  for (const [name, content] of Object.entries(files)) writeFileSync(join(dir, name), content, 'utf8')
  return dir
}

test('case-29a: 官方 wiki 阈值表完整', () => {
  assert.equal(WIKI.minTraceMil, 4)
  assert.equal(WIKI.adviseTraceMil, 6)
  assert.equal(WIKI.freeSampleViaHoleMil, 11.8)
  assert.equal(WIKI.freeSampleViaDiaMil, 17.7)
  assert.deepEqual(WIKI.standardViaHolesMil, [8, 10, 12, 11.8, 13.8, 23.6])
  assert.equal(WIKI.pullback20HMmil, 20)
  assert.equal(WIKI.pullbackPreferMil, 40)
  // 铜皮到板框：只报零内缩，避免误报
  assert.equal(WIKI.copperToEdgeFailMil, 3)
})

test('case-29b: 线宽低于 4mil 极限 → fail', async () => {
  // 0.09mm = 3.54mil < 4mil
  const dir = project({ 'b.GTL': gerber(0.09) })
  try {
    const r = await clearance.run({ cwd: dir })
    assert.equal(r.status, 'fail')
    assert.ok(r.findings.some((f) => /低于官方工艺极限/.test(f.message)))
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-29c: 线宽在 4~6mil 极限区 → warn 不阻断', async () => {
  // 0.127mm = 5mil
  const dir = project({ 'b.GTL': gerber(0.127) })
  try {
    const r = await clearance.run({ cwd: dir })
    assert.equal(r.status, 'pass')
    assert.ok(r.findings.some((f) => f.level === 'warn' && /工艺极限区/.test(f.message)))
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-29d: 线宽 ≥6mil → pass 无提示', async () => {
  // 0.2mm = 7.87mil
  const dir = project({ 'b.GTL': gerber(0.2) })
  try {
    const r = await clearance.run({ cwd: dir })
    assert.equal(r.status, 'pass')
    assert.equal(r.findings.filter((f) => /线宽/.test(f.message)).length, 0)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-29e: 过孔孔径低于免费打样下限 11.8mil → fail', async () => {
  // 孔 8mil / 外径 16mil
  const dir = project({ 'b.epcb2': board({ vias: [{ hole: 8, dia: 16 }] }) })
  try {
    const r = await clearance.run({ cwd: dir })
    assert.equal(r.status, 'fail')
    assert.ok(r.findings.some((f) => /免费打样做不了/.test(f.message)))
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-29f: 标准 12/24mil 过孔 → pass', async () => {
  const dir = project({ 'b.epcb2': board({ vias: [{ hole: 12, dia: 24 }] }) })
  try {
    const r = await clearance.run({ cwd: dir })
    assert.equal(r.status, 'pass')
    assert.equal(r.evidence.vias.minHoleMil, 12)
    assert.equal(Object.keys(r.evidence.vias.nonStandard).length, 0)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-29g: 非标钻头尺寸 → warn（且低于免费打样下限 → 同时 fail）', async () => {
  // 孔 9mil：既不在标准表里，也低于免费打样下限 11.8mil
  const dir = project({ 'b.epcb2': board({ vias: [{ hole: 9, dia: 20 }] }) })
  try {
    const r = await clearance.run({ cwd: dir })
    assert.equal(r.status, 'fail')
    assert.ok(r.findings.some((f) => f.level === 'warn' && /非标.*孔径|非标钻头/.test(f.message)), JSON.stringify(r.findings))
    assert.ok(r.findings.some((f) => /免费打样做不了/.test(f.message)))
    assert.deepEqual(r.evidence.vias.nonStandard, { 9: 1 })
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-29g2: 达标但非标的孔径（如 15mil）→ 只 warn 不 fail', async () => {
  const dir = project({ 'b.epcb2': board({ vias: [{ hole: 15, dia: 30 }] }) })
  try {
    const r = await clearance.run({ cwd: dir })
    assert.equal(r.status, 'pass', JSON.stringify(r.findings))
    assert.ok(r.findings.some((f) => f.level === 'warn' && /非标.*孔径|非标钻头/.test(f.message)))
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-29h: 铺铜贴板框（内缩 <3mil）→ fail', async () => {
  const dir = project({ 'b.epcb2': board({ pour: { inset: 1, net: 'GND' } }) })
  try {
    const r = await clearance.run({ cwd: dir })
    assert.equal(r.status, 'fail')
    assert.ok(r.findings.some((f) => /几乎贴板框/.test(f.message)))
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-29i: 真实量产板 12mil 内缩 → 不判 FAIL（回归误报修正）', async () => {
  const dir = project({ 'b.epcb2': board({ pour: { inset: 12, net: 'GND' } }) })
  try {
    const r = await clearance.run({ cwd: dir })
    assert.equal(r.status, 'pass', JSON.stringify(r.findings))
    // 只给 info，不给 error/warn
    const pour = r.findings.filter((f) => /铺铜/.test(f.message))
    assert.ok(pour.length > 0)
    assert.ok(pour.every((f) => f.level === 'info'), '铺铜内缩 12mil 应只给 info')
    assert.match(pour[0].message, /设计区域边界/)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-29j: 20H 电源层内缩不足 → 只给 info（前提是 GND 完整）', async () => {
  const dir = project({
    'b.epcb2': board({ pour: { inset: 12, net: '+3V3', layer: 16, name: 'PWR' } })
      + rec('POUR', 'pour2', { netName: 'GND', layerId: 15, name: 'GND_PLANE', path: [[20, 20, 'L', 980, 20, 980, 980, 20, 980, 20, 20]] }),
  })
  try {
    const r = await clearance.run({ cwd: dir })
    assert.equal(r.status, 'pass')
    const pb = r.findings.find((f) => /20H/.test(f.message))
    assert.ok(pb !== undefined, '应给 20H 提示')
    assert.equal(pb.level, 'info', '20H 不足不应阻断')
    assert.match(pb.message, /GND 平面仍完整/)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-29k: 电源层内缩 ≥20mil → 无 20H 提示', async () => {
  const dir = project({
    'b.epcb2': board({ pour: { inset: 40, net: '+3V3', layer: 16, name: 'PWR' } })
      + rec('POUR', 'pour2', { netName: 'GND', layerId: 15, name: 'GND_PLANE', path: [[20, 20, 'L', 980, 20, 980, 980, 20, 980, 20, 20]] }),
  })
  try {
    const r = await clearance.run({ cwd: dir })
    assert.equal(r.findings.filter((f) => /20H/.test(f.message)).length, 0)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-29l: 空目录 → pass（无数据可查）', async () => {
  const dir = project({ 'readme.txt': 'x' })
  try {
    const r = await clearance.run({ cwd: dir })
    assert.equal(r.status, 'pass')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-29m: config.expect 可覆盖阈值', async () => {
  // 把线宽极限放宽到 2mil，则 3.54mil 应通过
  const dir = project({ 'b.GTL': gerber(0.09) })
  try {
    const r = await clearance.run({ cwd: dir, config: { expect: { minTraceMil: 2, adviseTraceMil: 3 } } })
    assert.equal(r.status, 'pass')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-29n: 证据字段完整可追溯', async () => {
  const dir = project({ 'b.GTL': gerber(0.2), 'b.epcb2': board({ vias: [{ hole: 12, dia: 24 }], pour: { inset: 12, net: 'GND' } }) })
  try {
    const r = await clearance.run({ cwd: dir })
    assert.ok(r.evidence.trace !== null)
    assert.equal(r.evidence.trace.file, 'b.GTL')
    assert.ok(r.evidence.vias !== null)
    assert.equal(r.evidence.vias.count, 1)
    assert.ok(r.evidence.pours !== null)
    assert.equal(r.evidence.limits.minTraceMil, 4)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})
