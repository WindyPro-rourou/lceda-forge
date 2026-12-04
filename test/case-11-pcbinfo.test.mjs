/**
 * 测试案例 11：PCBInfo 解析 + 钻孔数量对账
 *
 * 真实数据校准（三套交付包）：
 *   WORDO 4L：PTH 160 = 金属化孔 49 + 过孔 111 ✓
 *   USB 灯： PTH 24  = 金属化孔 20 + 过孔 4  ✓
 * 均为「PTH 全孔文件已包含过孔」的形态。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { parsePcbInfo, parsePcbInfoSize } from '../src/format/pcbinfo.js'
import * as drillCount from '../src/checks/drill-count.js'

const fx = (p) => fileURLToPath(new URL(`../test-fixtures/${p}`, import.meta.url))

const REAL_INFO = [
  '工程标题: \t\tWORDO_4L_REDESIGN_2',
  '时间: \t\t2026-11-22 16:47:22',
  '板子尺寸: \t\t3937mil x 3937mil',
  '层: \t\t总计 24, 铜箔层 4',
  '元件: \t\t总计 102,顶层 15,底层 87',
  '焊盘: \t\t总计 367, 顶面表贴 85,底面表贴 228,金属化孔 49, 非金属化孔 5',
  '网络: \t\t总计 72, 未布线 0',
  '过孔: \t\t总计 111, 通孔 111, 盲埋孔 0',
  '铺铜区域: \t\t4',
  '挖槽区域: \t\t7',
].join('\n')

test('case-11a: 解析真实中文 PCBInfo（尺寸 mil、层、元件、焊盘、过孔）', () => {
  const p = parsePcbInfo(REAL_INFO)
  assert.equal(p.widthMm, 100)     // 3937mil ≈ 99.9998 → round2 = 100
  assert.equal(p.heightMm, 100)
  assert.equal(p.copperLayers, 4)
  assert.equal(p.totalLayers, 24)
  assert.equal(p.components, 102)
  assert.equal(p.pads, 367)
  assert.equal(p.drillPth, 49)
  assert.equal(p.drillNpth, 5)
  assert.equal(p.vias, 111)
  assert.equal(p.nets, 72)
  assert.equal(p.pours, 4)
  assert.equal(p.slots, 7)
})

test('case-11b: 兼容英文旧格式 Space : 3937 x 3937 mil', () => {
  const p = parsePcbInfo('Size : 3937 x 3937 mil\nLayer : 4')
  assert.equal(p.widthMm, 100)
  assert.equal(parsePcbInfoSize('Size : 96.5 x 49.5 mm').widthMm, 96.5)
})

test('case-11c: 孔数一致 → pass（PTH 3 = 金属化孔 2 + 过孔 1）', async () => {
  const r = await drillCount.run({ cwd: fx('drill-count-ok') })
  assert.equal(r.status, 'pass', JSON.stringify(r.findings))
  assert.match(r.summary, /PTH 3/)
})

test('case-11d: 孔数不一致 → fail 并给出期望值', async () => {
  const r = await drillCount.run({ cwd: fx('drill-count-bad') })
  assert.equal(r.status, 'fail')
  assert.match(r.findings[0].message, /PTH 文件 5 孔/)
  assert.match(r.findings[0].message, /= 3/)
})

test('case-11e: 没有 PCBInfo → skip（不误报）', async () => {
  const r = await drillCount.run({ cwd: fx('drill-duplicate') })
  assert.equal(r.status, 'skip')
})

test('case-11f: 没有 DRL → skip', async () => {
  const r = await drillCount.run({ cwd: fx('gerber-ok') })
  assert.equal(r.status, 'skip')
})
