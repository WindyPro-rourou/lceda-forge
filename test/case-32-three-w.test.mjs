/**
 * 测试案例 32：3W 规则（高速信号串扰）
 *
 * 官方定义（嘉立创 wiki「PCB 中 3W 规则，20H 规则」，2026-12 核对）：
 *   「3W 规则是指：**信号线的中心间距不少于 3 倍线宽**时，则可保证 70% 的电场不互相干扰」
 *   「注意 3W 指的是俩根信号线的**中心距**。例：导线是 5mil，对应 3W 间距，
 *    线与线之间的中心距是 15mil，这里安全间距也就是线与线之间最近的边缘间距是 10mil。」
 *   「普通信号线一般满足 2W 规则即可。」
 *   「时钟线，差分线，视频信号线，音频信号线，复位信号等需满足 3W 规则」
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import * as threeW from '../src/checks/three-w.js'
import { isHighSpeed, isHighSpeedSignal, isTestNet, isDifferentialPair, DEFAULTS } from '../src/checks/three-w.js'

const head = (docType, uuid) => `{"type":"DOCHEAD","ticket":0}||{"docType":"${docType}","uuid":"${uuid}"}|\n`
const rec = (type, id, body, ticket = 1) => `{"type":"${type}","ticket":${ticket},"id":${JSON.stringify(id)}}||${JSON.stringify(body)}|\n`

/** 生成一条水平走线（y 固定，x 从 x1 到 x2）。 */
const hline = (id, net, layer, x1, x2, y, width = 10) =>
  rec('LINE', id, { netName: net, layerId: layer, startX: x1, startY: y, endX: x2, endY: y, width })

/** 生成一条垂直走线。 */
const vline = (id, net, layer, x, y1, y2, width = 10) =>
  rec('LINE', id, { netName: net, layerId: layer, startX: x, startY: y1, endX: x, endY: y2, width })

function board(lines) {
  return head('PCB', 'pcb1') + lines.join('')
}
function project(text) {
  const dir = mkdtempSync(join(tmpdir(), 'lceda-forge-case32-'))
  writeFileSync(join(dir, 'b.epcb2'), text, 'utf8')
  return dir
}

test('case-32a: 阈值与官方一致', () => {
  assert.equal(DEFAULTS.highSpeedW, 3, '官方 3W')
  assert.equal(DEFAULTS.normalW, 2, '官方：普通信号 2W')
  assert.equal(DEFAULTS.minOverlapMil, 20)
})

test('case-32b: isHighSpeed 识别官方列举的高速信号', () => {
  for (const n of ['CLK', 'PDM_CLK', 'XTAL', 'XTAL1', 'CLK_IN', 'OSC_OUT', 'DM', 'DP', 'USB_DM', 'TFT_RST', 'NRST', 'RST_N', 'PROBE_DM', 'D+', 'D-', 'CLK_P', 'CLK_N', 'SPI_SCK', 'SPI_MOSI', 'SPI_MISO', 'I2S_BCLK', 'MIPI_CSI_D0']) {
    assert.equal(isHighSpeed(n), true, `${n} 应为高速`)
  }
})

test('case-32b2: isTestNet 排除测试/探测网络（deepseek 评审指出的误报）', () => {
  // PROBE_DP / PROBE_DM 是 ADC 探测支线，不是高速信号
  for (const n of ['PROBE_DP', 'PROBE_DM', 'PROBE_ADC', 'TEST_CLK', 'TP_SCK', 'ADC_IN', 'SENSE_DP', 'DEBUG_SCK']) {
    assert.equal(isTestNet(n), true, `${n} 应识别为测试网络`)
    assert.equal(isHighSpeedSignal(n), false, `${n} 不应套用 3W`)
  }
  // 正常高速信号不受影响
  for (const n of ['CLK', 'SPI_SCK', 'DM', 'USB_DM']) {
    assert.equal(isTestNet(n), false, `${n} 不是测试网络`)
    assert.equal(isHighSpeedSignal(n), true, `${n} 仍应套用 3W`)
  }
})

test('case-32c: isHighSpeed 排除电源与普通信号', () => {
  // 电源主干 + _P/_N 不是差分对（实测：BAT_P 是电池正极）
  // USB_VBUS 是电源不是高速（评审指出旧正则误收）
  for (const n of ['GND', '+3V3', 'SYS', 'KEY_DOWN', 'PWR_EN', 'CC1', 'TFT_CS', 'BAT_P', 'VBUS_P', 'VOUT_N', 'USB_VBUS', 'GND_A', 'VCC_3V3', '3V3_A']) {
    assert.equal(isHighSpeed(n), false, `${n} 应为普通信号`)
  }
})

test('case-32c2: GND/PWR 正则不漏判带后缀的网络名（评审 H10）', () => {
  // 旧正则用 \b，`_` 和数字是单词字符 → GND_A / GND1 / VCC_3V3 全部漏判
  for (const n of ['GND', 'GND_A', 'GND1', 'GND_EARTH', 'AGND_X']) {
    assert.equal(isHighSpeed(n), false, `${n} 是地网络，不是高速`)
  }
})

test('case-32d: isDifferentialPair 识别差分对', () => {
  assert.equal(isDifferentialPair('DM', 'DP'), true)
  assert.equal(isDifferentialPair('USB_DM', 'USB_DP'), true)
  assert.equal(isDifferentialPair('MUX_DP', 'PROBE_DM'), true)
  assert.equal(isDifferentialPair('D+', 'D-'), true)
  assert.equal(isDifferentialPair('CLK_P', 'CLK_N'), true)
  assert.equal(isDifferentialPair('CLK_POS', 'CLK_NEG'), true)
})

test('case-32e: isDifferentialPair 排除非差分对', () => {
  assert.equal(isDifferentialPair('KEY_DOWN', 'PROBE_DM'), false)
  assert.equal(isDifferentialPair('BAT_P', 'SYS'), false)
  assert.equal(isDifferentialPair('SPI_MOSI', 'SPI_MISO'), false)
  assert.equal(isDifferentialPair('CC1', 'CC2'), false)
  assert.equal(isDifferentialPair('CLK', 'CLK'), false, '同网络不是差分对')
})

test('case-32f: 中心距 ≥3W → pass', async () => {
  // 两条平行线，中心距 40mil ≥ 3×10=30mil
  const dir = project(board([
    hline('l1', 'CLK', 1, 0, 500, 0, 10),
    hline('l2', 'TFT_RST', 1, 0, 500, 40, 10),
  ]))
  try {
    const r = await threeW.run({ cwd: dir })
    assert.equal(r.evidence.violations.length, 0)
    assert.equal(r.evidence.highSpeedPairs, 1)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-32g: 中心距 <3W → warn（3W 违规）', async () => {
  // 中心距 20mil < 30mil
  const dir = project(board([
    hline('l1', 'CLK', 1, 0, 500, 0, 10),
    hline('l2', 'TFT_RST', 1, 0, 500, 20, 10),
  ]))
  try {
    const r = await threeW.run({ cwd: dir })
    assert.equal(r.evidence.violations.length, 1)
    assert.ok(r.findings.some((f) => f.level === 'warn' && /3W 违规/.test(f.message)))
    // 3W 是设计建议，不阻断
    assert.equal(r.status, 'pass')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-32h: 官方示例验证 —— 5mil 线宽对应 15mil 中心距', async () => {
  // 官方原文：「导线是 5mil，对应 3W 间距，线与线之间的中心距是 15mil」
  const dir = project(board([
    hline('l1', 'CLK', 1, 0, 500, 0, 5),
    hline('l2', 'TFT_RST', 1, 0, 500, 15, 5),
  ]))
  try {
    const r = await threeW.run({ cwd: dir })
    assert.equal(r.evidence.violations.length, 0, '15mil 中心距正好满足 3W')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-32i: 官方示例 —— 中心距 14mil < 15mil 违规', async () => {
  const dir = project(board([
    hline('l1', 'CLK', 1, 0, 500, 0, 5),
    hline('l2', 'TFT_RST', 1, 0, 500, 14, 5),
  ]))
  try {
    const r = await threeW.run({ cwd: dir })
    assert.equal(r.evidence.violations.length, 1)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-32j: 差分对豁免（差分对要紧耦合）', async () => {
  // DM/DP 中心距 20mil < 3W，但它们是差分对 → 不算违规
  const dir = project(board([
    hline('l1', 'DM', 1, 0, 500, 0, 10),
    hline('l2', 'DP', 1, 0, 500, 20, 10),
  ]))
  try {
    const r = await threeW.run({ cwd: dir })
    assert.equal(r.evidence.violations.length, 0, '差分对不适用 3W')
    assert.equal(r.evidence.diffPairSkipped, 1)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-32k: 同网络不算串扰', async () => {
  const dir = project(board([
    hline('l1', 'CLK', 1, 0, 500, 0, 10),
    hline('l2', 'CLK', 1, 0, 500, 10, 10),
  ]))
  try {
    const r = await threeW.run({ cwd: dir })
    assert.equal(r.evidence.violations.length, 0)
    assert.equal(r.evidence.sameNetSkipped, 1)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-32l: 不同层不算串扰', async () => {
  const dir = project(board([
    hline('l1', 'CLK', 1, 0, 500, 0, 10),
    hline('l2', 'TFT_RST', 2, 0, 500, 0, 10),
  ]))
  try {
    const r = await threeW.run({ cwd: dir })
    assert.equal(r.evidence.violations.length, 0)
    assert.equal(r.evidence.highSpeedPairs, 0)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-32m: 垂直平行线也判', async () => {
  const dir = project(board([
    vline('l1', 'CLK', 1, 0, 0, 500, 10),
    vline('l2', 'TFT_RST', 1, 20, 0, 500, 10),
  ]))
  try {
    const r = await threeW.run({ cwd: dir })
    assert.equal(r.evidence.violations.length, 1)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-32n: 投影不重叠不算平行耦合', async () => {
  // l1 x: 0~100；l2 x: 200~300 → 投影不重叠
  const dir = project(board([
    hline('l1', 'CLK', 1, 0, 100, 0, 10),
    hline('l2', 'TFT_RST', 1, 200, 300, 10, 10),
  ]))
  try {
    const r = await threeW.run({ cwd: dir })
    assert.equal(r.evidence.highSpeedPairs, 0)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-32o: 平行重叠过短不算（<20mil）', async () => {
  const dir = project(board([
    hline('l1', 'CLK', 1, 0, 100, 0, 10),
    hline('l2', 'TFT_RST', 1, 90, 200, 10, 10), // 重叠 10mil
  ]))
  try {
    const r = await threeW.run({ cwd: dir })
    assert.equal(r.evidence.highSpeedPairs, 0)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-32p: 普通信号不报 3W（只统计 2W 参考）', async () => {
  // 中心距 15mil < 2W=20mil → 普通信号 2W 不足（只统计，不报 3W）
  const dir = project(board([
    hline('l1', 'SYS', 1, 0, 500, 0, 10),
    hline('l2', 'KEY_DOWN', 1, 0, 500, 15, 10),
  ]))
  try {
    const r = await threeW.run({ cwd: dir })
    assert.equal(r.evidence.violations.length, 0, '普通信号只需 2W，不报 3W')
    assert.equal(r.evidence.normalInfo, 1, '应统计 2W 参考')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-32q: 没有 .epcb2 → skip', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'lceda-forge-case32-empty-'))
  try {
    const r = await threeW.run({ cwd: dir })
    assert.equal(r.status, 'skip')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-32r: config.expect 可覆盖倍数', async () => {
  const dir = project(board([
    hline('l1', 'CLK', 1, 0, 500, 0, 10),
    hline('l2', 'TFT_RST', 1, 0, 500, 20, 10),
  ]))
  try {
    // 放宽到 2W，则 20mil 中心距正好满足
    const r = await threeW.run({ cwd: dir, config: { expect: { highSpeedW: 2 } } })
    assert.equal(r.evidence.violations.length, 0)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-32s: 违规明细含网络/层/中心距/需求', async () => {
  const dir = project(board([
    hline('l1', 'CLK', 1, 0, 500, 0, 10),
    hline('l2', 'TFT_RST', 1, 0, 500, 20, 10),
  ]))
  try {
    const r = await threeW.run({ cwd: dir })
    assert.equal(r.evidence.violations.length, 1)
    const v = r.evidence.violations[0]
    assert.equal(v.a, 'CLK')
    assert.equal(v.b, 'TFT_RST')
    assert.equal(v.layer, 1)
    assert.equal(v.centerDist, 20)
    assert.equal(v.need, 30)
    assert.equal(v.width, 10)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})
