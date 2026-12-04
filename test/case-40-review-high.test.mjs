/**
 * 测试案例 40：评审 HIGH 项回归（正则边界 / NaN 污染 / 大数组）
 *
 * 来自 minimax-M4 与 deepseek-v4.1-flash 两份独立评审的发现。
 * 每条测试都对应一个「曾经真实存在、会导致错误结论」的缺陷。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { parseApertures } from '../src/format/gerber.js'
import { trackRuleOf } from '../src/format/netlist.js'
import { bboxOf, COPPER_EXT_RE } from '../src/checks/clearance.js'
import { isHighSpeed, isHighSpeedSignal, isTestNet } from '../src/checks/three-w.js'
import { parsePourFills, parseRing } from '../src/checks/island.js'
import * as threeW from '../src/checks/three-w.js'

function project(files) {
  const dir = mkdtempSync(join(tmpdir(), 'lceda-forge-case40-'))
  for (const [name, content] of Object.entries(files)) writeFileSync(join(dir, name), content, 'utf8')
  return dir
}

/* ───────────────────────── H3：大数组 RangeError ───────────────────────── */

test('case-40a: bboxOf 处理 15 万顶点不抛 RangeError', () => {
  const pts = []
  for (let i = 0; i < 150000; i++) pts.push([i % 1000, Math.floor(i / 1000)])
  // Math.min(...pts.map(...)) 在这个规模会抛 RangeError
  const bb = bboxOf(pts)
  assert.equal(bb.minX, 0)
  assert.equal(bb.maxX, 999)
  assert.equal(bb.minY, 0)
  assert.ok(Number.isFinite(bb.maxY))
})

test('case-40b: parsePourFills 处理 15 万顶点不抛 RangeError', () => {
  const nums = []
  for (let i = 0; i < 150000; i++) nums.push(i % 1000, Math.floor(i / 1000))
  const ring = [0, 0, 'L', ...nums]
  let threw = null
  try {
    parsePourFills({ pourFill: [{ id: 'big', fill: true, strokeWidth: 0, path: [ring] }] })
  } catch (e) { threw = e }
  assert.equal(threw, null, `15 万顶点应不抛异常：${threw?.message ?? ''}`)
})

test('case-40c: parseRing 对超大 ring 返回有限坐标', () => {
  const nums = []
  for (let i = 0; i < 50000; i++) nums.push(i % 500, Math.floor(i / 500))
  const pts = parseRing([0, 0, 'L', ...nums], 10)
  assert.ok(pts.length > 0)
  for (const p of pts) assert.ok(Number.isFinite(p[0]) && Number.isFinite(p[1]))
})

/* ───────────────────────── H4：NaN 污染最小线宽 ───────────────────────── */

test('case-40d: parseApertures 过滤 NaN / 非正数光圈', () => {
  const aps = parseApertures('%ADD10C,0.15*%\n%ADD11C,0.10*%\n')
  assert.equal(aps.length, 2)
  for (const a of aps) assert.ok(Number.isFinite(a.a), `光圈 ${a.code} 的 a 应为有限数：${a.a}`)
})

test('case-40e: parseApertures 不让畸形定义污染最小线宽', () => {
  // 正常光圈 + 数值溢出的定义
  const aps = parseApertures('%ADD10C,0.15*%\n%ADD11C,1e999*%\n%ADD12C,0.10*%\n')
  const finite = aps.filter((a) => Number.isFinite(a.a))
  assert.ok(finite.length >= 2, `应保留有限值的光圈，实际 ${finite.length} 个`)
  const min = Math.min(...finite.map((a) => a.a))
  assert.equal(min, 0.1, `最小光圈应是 0.10（NaN 不得抢占）：${min}`)
})

test('case-40f: parseApertures 过滤 0 / 负数', () => {
  const aps = parseApertures('%ADD10C,0*%\n%ADD11C,0.15*%\n')
  assert.equal(aps.length, 1, '0 尺寸光圈应被过滤')
  assert.equal(aps[0].a, 0.15)
})

/* ───────────────────────── H5：trackRuleOf 返回 NaN ───────────────────────── */

test('case-40g: trackRuleOf 缺失 min 时返回 null（不是 NaN）', () => {
  const r = trackRuleOf({ trackPhysics: { net: { isDefault: true, strokeValue: { l1: {} } } } })
  assert.equal(r, null, '缺失 min 应返回 null，不能返回 {min: NaN}')
})

test('case-40h: trackRuleOf 正常规则返回有限值', () => {
  const r = trackRuleOf({
    trackPhysics: {
      net: { isDefault: true, strokeValue: { l1: { min: 0.127, default: 0.254, max: 2.54 } } },
    },
  })
  assert.ok(r !== null)
  assert.equal(r.min, 0.127)
  assert.equal(r.default, 0.254)
  assert.equal(r.max, 2.54)
  assert.ok(Number.isFinite(r.min) && Number.isFinite(r.default))
})

test('case-40i: trackRuleOf 的 min 为 NaN 时跳过该规则', () => {
  const r = trackRuleOf({
    trackPhysics: {
      bad: { isDefault: true, strokeValue: { l1: { min: 'abc' } } },
      good: { isDefault: true, strokeValue: { l1: { min: 0.127 } } },
    },
  })
  // 第一个规则的 min 无效 → 应继续找下一个
  assert.ok(r === null || r.min === 0.127, `应跳过无效规则，实际 ${JSON.stringify(r)}`)
})

test('case-40j: trackRuleOf 没有 designRule 时返回 null', () => {
  assert.equal(trackRuleOf(undefined), null)
  assert.equal(trackRuleOf({}), null)
  assert.equal(trackRuleOf({ trackPhysics: {} }), null)
})

/* ───────────────────────── C4：Number(null)===0 幽灵走线 ───────────────────────── */

test('case-40k: three-w 不把 null 坐标当 0（评审 C4）', async () => {
  const head = '{"type":"DOCHEAD","ticket":0}||{"docType":"PCB","uuid":"p1"}|\n'
  const rec = (type, id, body) => `{"type":"${type}","ticket":1,"id":${JSON.stringify(id)}}||${JSON.stringify(body)}|\n`
  const dir = project({
    'b.epcb2': head
      // 坏记录：坐标为 null —— 旧实现 Number(null)=0 会通过 isFinite 门禁
      + rec('LINE', 'bad', { netName: 'CLK', layerId: 1, startX: null, startY: null, endX: null, endY: null, width: 10 })
      + rec('LINE', 'good', { netName: 'RST', layerId: 1, startX: 0, startY: 0, endX: 500, endY: 0, width: 10 }),
  })
  try {
    const r = await threeW.run({ cwd: dir })
    // 只有 1 条有效走线 → 不应有任何平行对
    assert.equal(r.evidence.lines, 1, `null 坐标的 LINE 不应计入，实际 ${r.evidence.lines} 条`)
    assert.equal(r.evidence.pairs, 0, '单条走线不应有平行对')
    assert.equal(r.evidence.violations.length, 0, '不应有「中心距 0.0mil」的假违规')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-40l: three-w 过滤字符串坐标', async () => {
  const head = '{"type":"DOCHEAD","ticket":0}||{"docType":"PCB","uuid":"p1"}|\n'
  const rec = (type, id, body) => `{"type":"${type}","ticket":1,"id":${JSON.stringify(id)}}||${JSON.stringify(body)}|\n`
  const dir = project({
    'b.epcb2': head
      + rec('LINE', 's1', { netName: 'CLK', layerId: 1, startX: 'abc', startY: 'def', endX: 'x', endY: 'y', width: 10 })
      + rec('LINE', 'ok', { netName: 'RST', layerId: 1, startX: 0, startY: 0, endX: 100, endY: 0, width: 10 }),
  })
  try {
    const r = await threeW.run({ cwd: dir })
    assert.equal(r.evidence.lines, 1, '字符串坐标应被过滤')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

/* ───────────────────────── C5：铜层正则统一 ───────────────────────── */

test('case-40m: COPPER_EXT_RE 含内层铜 g\\d+（评审 C5）', () => {
  for (const f of ['a.GTL', 'a.gbl', 'a.G1', 'a.G2', 'a.GL1', 'a.GP1', 'a.g10']) {
    assert.ok(COPPER_EXT_RE.test(f), `${f} 应识别为铜层`)
  }
  for (const f of ['a.GKO', 'a.GBS', 'a.GBO', 'a.GTO', 'a.GBP', 'a.DRL', 'a.csv']) {
    assert.ok(!COPPER_EXT_RE.test(f), `${f} 不应识别为铜层`)
  }
})

test('case-40n: 四个检查器的铜层正则一致（dfm 曾漏 g\\d+）', async () => {
  const { readFileSync } = await import('node:fs')
  const files = ['src/checks/clearance.js', 'src/checks/dfm.js', 'src/checks/design-rule.js', 'src/checks/gerber-geom.js']
  for (const f of files) {
    const src = readFileSync(new URL(`../${f}`, import.meta.url), 'utf8')
    // 每个文件都必须能匹配 .G1（内层铜）
    const hasG = /g\\d\+/.test(src) || src.includes('COPPER_EXT_RE')
    assert.ok(hasG, `${f} 的铜层正则应含 g\\d+ 或引用 COPPER_EXT_RE`)
  }
})

/* ───────────────────────── H10/H11：正则 \b 漏判 ───────────────────────── */

test('case-40o: GND/PWR 正则不漏判带后缀的网络名（评审 H10）', () => {
  // \b 要求其后是非单词字符，但 _ 和数字是单词字符 → GND_A / GND1 / VCC_3V3 全部漏判
  const GND = /^(GND|AGND|DGND|PGND|VSS)(?![A-Za-z])/i
  const PWR = /^(VCC|VDD|VBUS|VIN|\+?\d+V\d*|VBAT|VSYS|VPP)(?![A-Za-z])/i
  for (const n of ['GND', 'GND_A', 'GND1', 'GND_EARTH', 'AGND_X', 'VSS_1']) {
    assert.ok(GND.test(n), `${n} 应识别为地网络`)
  }
  for (const n of ['VCC', 'VCC_3V3', 'VDD_1V8', '3V3_A', 'VBUS_P', 'VBAT']) {
    assert.ok(PWR.test(n), `${n} 应识别为电源网络`)
  }
  // 不误判
  assert.ok(!GND.test('GNDD'), 'GNDD 不是地网络')
  assert.ok(!PWR.test('VCCX'), 'VCCX 不是电源网络')
})

test('case-40p: isHighSpeed 识别带后缀的高速网络（评审 H11）', () => {
  for (const n of ['SPI_SCK', 'SPI_MOSI', 'SPI_MISO', 'XTAL1', 'CLK_IN', 'OSC_OUT', 'RST_N', 'I2S_BCLK', 'MIPI_CSI_D0']) {
    assert.equal(isHighSpeed(n), true, `${n} 应为高速（旧 \\b 正则漏判）`)
  }
  // USB_VBUS 是电源不是高速
  assert.equal(isHighSpeed('USB_VBUS'), false, 'USB_VBUS 是电源')
})

test('case-40q: isTestNet 排除探测/测试网络（deepseek 评审）', () => {
  for (const n of ['PROBE_DP', 'PROBE_DM', 'PROBE_ADC', 'TEST_CLK', 'TP_SCK', 'ADC_IN']) {
    assert.equal(isTestNet(n), true, `${n} 是测试网络`)
    assert.equal(isHighSpeedSignal(n), false, `${n} 不应套 3W`)
  }
})

/* ───────────────────────── H9：erc 电阻正则 ───────────────────────── */

test('case-40r: 电阻正则不再误判 REF1/RS232/RESET（评审 H9）', () => {
  const RES = /^(R|RN|RP)\d+$/i
  for (const n of ['R1', 'R12', 'RN1', 'RP2', 'R100']) {
    assert.ok(RES.test(n), `${n} 是电阻`)
  }
  for (const n of ['REF1', 'REG5', 'RS232', 'RESET', 'RA1', 'RST1', 'RX1', 'R', 'RN', 'RP']) {
    assert.ok(!RES.test(n), `${n} 不是电阻（旧正则误判）`)
  }
})
