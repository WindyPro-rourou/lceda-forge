/**
 * 测试案例 27：成本估算
 *
 * 定位：不是精确报价，而是「下单前心里有数」的量级估算。
 * 关键：按 MPN 细化区间（ESP32 是 MCU 不是普通 IC），且明确声明非官方报价。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import {
  categoryOf, refineByMpn, estimateBom, estimateBoard, estimateSmt, estimateCost, renderCostText,
  PRICE_HINTS, MPN_HINTS, BOARD_PRICE, SMT_PRICE,
} from '../src/cost/index.js'

const BOM = `No.,Quantity,Designator,Manufacturer Part,Supplier Part,JLCPCB Part Class
1,1,R1,0603WAF1001T5E,C21190,Basic Part
2,2,C1,CC0603KRX7R9BB104,C14663,Basic Part
3,1,U1,ESP32-S3-WROOM-1-N8R2,C2913202,Extended Part
4,1,U2,TPS63020DSJR,C15483,Extended Part
5,0,R9,0603WAF1003T5E,C21190,Basic Part
`

// parsePcbInfo 需要真实格式：元件/焊盘/网络/过孔 都带「总计 N」
const PCBINFO = '板子尺寸: 1000mil x 1000mil\n层: 总计 2, 铜箔层 2\n元件: 总计 5\n焊盘: 总计 20, 金属化孔 4, 非金属化孔 0\n网络: 总计 4\n过孔: 总计 2\n铺铜区域: 1\n挖槽区域: 0\n'

function project(files) {
  const dir = mkdtempSync(join(tmpdir(), 'lceda-forge-case27-'))
  for (const [name, content] of Object.entries(files)) writeFileSync(join(dir, name), content, 'utf8')
  return dir
}

test('case-27a: categoryOf 按位号分类', () => {
  assert.equal(categoryOf('R1'), 'resistor')
  assert.equal(categoryOf('C12'), 'capacitor')
  assert.equal(categoryOf('U3'), 'ic')
  assert.equal(categoryOf('LED1'), 'led')
  assert.equal(categoryOf('J1'), 'connector')
  assert.equal(categoryOf('ZZ9'), 'other')
})

test('case-27b: refineByMpn 识别 MCU / 电源 IC / Type-C', () => {
  assert.equal(refineByMpn('ESP32-S3-WROOM-1')?.label, 'MCU')
  assert.equal(refineByMpn('TPS63020DSJR')?.label, '电源IC')
  assert.equal(refineByMpn('TYPE-C-31-M-12')?.label, 'Type-C')
  assert.equal(refineByMpn('AMS1117-3.3')?.label, 'LDO')
  assert.equal(refineByMpn('完全不认识的料号'), null)
})

test('case-27c: MPN 细化后区间比类别粗估更准', () => {
  const mcu = refineByMpn('ESP32-S3-WROOM-1-N8R2')
  const ic = PRICE_HINTS.ic
  // MCU 区间应整体高于通用 IC 区间下限
  assert.ok(mcu.min >= ic.min, `MCU 下限 ${mcu.min} 应 ≥ 通用 IC 下限 ${ic.min}`)
  assert.ok(mcu.refined === true)
})

test('case-27d: estimateBom 跳过 DNP 并按套数放大', () => {
  const table = {
    headers: ['No.', 'Quantity', 'Designator', 'Manufacturer Part', 'Supplier Part', 'JLCPCB Part Class'],
    rows: [
      { 'No.': '1', Quantity: '1', Designator: 'R1', 'Manufacturer Part': '0603WAF1001T5E', 'Supplier Part': 'C21190', 'JLCPCB Part Class': 'Basic Part' },
      { 'No.': '2', Quantity: '2', Designator: 'C1', 'Manufacturer Part': 'CC0603', 'Supplier Part': 'C14663', 'JLCPCB Part Class': 'Basic Part' },
      { 'No.': '3', Quantity: '0', Designator: 'R9', 'Manufacturer Part': 'X', 'Supplier Part': 'C1', 'JLCPCB Part Class': 'Basic Part' },
    ],
  }
  const r = estimateBom(table, { sets: 5 })
  assert.equal(r.rows.length, 2, 'DNP 行应被跳过')
  assert.equal(r.rows[0].qty, 5)
  assert.equal(r.rows[1].qty, 10)
  assert.ok(r.totalMin > 0)
  assert.ok(r.totalMax >= r.totalMin)
})

test('case-27e: priceOverrides 覆盖单价', () => {
  const table = {
    headers: ['Designator', 'Quantity', 'Manufacturer Part', 'Supplier Part'],
    rows: [{ Designator: 'R1', Quantity: '1', 'Manufacturer Part': 'X', 'Supplier Part': 'C21190' }],
  }
  const r = estimateBom(table, { sets: 1, priceOverrides: { C21190: 1.0 } })
  assert.equal(r.rows[0].unitMin, 1)
  assert.equal(r.rows[0].unitMax, 1)
})

test('case-27f: estimateBoard 按面积与层数', () => {
  const small = estimateBoard({ widthMm: 25.4, heightMm: 25.4, copperLayers: 2 }, { sets: 1 })
  const big = estimateBoard({ widthMm: 100, heightMm: 100, copperLayers: 4 }, { sets: 1 })
  assert.equal(small.available, true)
  assert.ok(big.totalMin > small.totalMin, '大板 4 层应更贵')
  assert.equal(small.layers, 2)
  assert.equal(big.layers, 4)
})

test('case-27g: estimateBoard 沉金更贵', () => {
  const hasl = estimateBoard({ widthMm: 50, heightMm: 50, copperLayers: 2 }, { sets: 1, finish: 'hasl' })
  const enig = estimateBoard({ widthMm: 50, heightMm: 50, copperLayers: 2 }, { sets: 1, finish: 'enig' })
  assert.ok(enig.totalMin > hasl.totalMin)
})

test('case-27h: estimateBoard 缺尺寸时不可用', () => {
  const r = estimateBoard({ widthMm: 0, heightMm: 0 }, { sets: 1 })
  assert.equal(r.available, false)
  assert.match(r.reason, /板框尺寸/)
})

test('case-27i: estimateSmt 按焊点计费，扩展库加钱', () => {
  const base = estimateSmt({ pads: 100, components: 40 }, null, { sets: 1, extendedCount: 0 })
  const ext = estimateSmt({ pads: 100, components: 40 }, null, { sets: 1, extendedCount: 5 })
  assert.equal(base.padCount, 100)
  assert.ok(ext.totalMin > base.totalMin, '扩展库应加钱')
})

test('case-27j: estimateSmt 缺焊盘数时按元件数估', () => {
  const r = estimateSmt({ pads: 0, components: 40 }, null, { sets: 1 })
  assert.equal(r.available, true)
  assert.equal(r.padCount, 100) // 40 × 2.5
})

test('case-27k: estimateCost 完整估算（真实形态）', () => {
  const dir = project({ 'BOM.csv': BOM, 'board_PCBInfo.txt': PCBINFO })
  try {
    const r = estimateCost(dir, { sets: 5 })
    assert.equal(r.available, true)
    assert.equal(r.sets, 5)
    assert.equal(r.board.available, true)
    assert.equal(r.smt.available, true)
    assert.ok(r.total.min > 0)
    assert.ok(r.total.max >= r.total.min)
    assert.ok(r.total.perBoardMin <= r.total.min)
    assert.match(r.disclaimer, /非立创官方报价/)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-27l: 没有 BOM → 不可用', () => {
  const dir = project({ 'x.txt': 'a' })
  try {
    const r = estimateCost(dir, { sets: 1 })
    assert.equal(r.available, false)
    assert.match(r.reason, /BOM/)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-27m: renderCostText 输出可读', () => {
  const dir = project({ 'BOM.csv': BOM, 'board_PCBInfo.txt': PCBINFO })
  try {
    const text = renderCostText(estimateCost(dir, { sets: 2 }))
    assert.match(text, /成本估算（2 套）/)
    assert.match(text, /物料：/)
    assert.match(text, /板费：/)
    assert.match(text, /贴片：/)
    assert.match(text, /合计：/)
    assert.match(text, /注：/)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-27n: 价格表覆盖常见类别', () => {
  for (const k of ['resistor', 'capacitor', 'ic', 'led', 'connector', 'other']) {
    assert.ok(PRICE_HINTS[k] !== undefined, `应含 ${k}`)
    assert.ok(PRICE_HINTS[k].max >= PRICE_HINTS[k].min)
  }
  assert.ok(MPN_HINTS.length >= 8)
  assert.ok(BOARD_PRICE.perCm2.max >= BOARD_PRICE.perCm2.min)
  assert.ok(SMT_PRICE.perPad.max >= SMT_PRICE.perPad.min)
})
