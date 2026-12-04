/**
 * 测试案例 08：DFM 可制造性（线宽 / 钻孔）
 *
 * 依据真实事故：4mil 以下线宽导致 DRC 大面积报错；
 * 过孔/槽到铜 0.154–0.176mm 低于 NPTH 0.20mm 能力。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import * as dfm from '../src/checks/dfm.js'
import { parseApertures } from '../src/format/gerber.js'

const fx = (p) => fileURLToPath(new URL(`../test-fixtures/${p}`, import.meta.url))

test('case-08a: 解析 Gerber 光圈（C/R，含单位换算）', () => {
  const text = '%MOMM*%\n%ADD10C,0.150000*%\n%ADD11R,1.000000X0.800000*%\n'
  const aps = parseApertures(text)
  assert.equal(aps.length, 2)
  assert.deepEqual(aps[0], { code: 10, shape: 'C', a: 0.15, b: null })
  assert.deepEqual(aps[1], { code: 11, shape: 'R', a: 1, b: 0.8 })
})

test('case-08b: 线宽 0.08mm + 钻孔 0.15mm → 双项 fail', async () => {
  const r = await dfm.run({ cwd: fx('dfm-bad') })
  assert.equal(r.status, 'fail')
  assert.equal(r.findings.length, 2)
  assert.ok(r.findings.some((f) => /最小线宽 0\.08mm/.test(f.message)))
  assert.ok(r.findings.some((f) => /最小钻孔 0\.15mm/.test(f.message)))
})

test('case-08c: 线宽 0.25mm + 钻孔 0.3mm → pass', async () => {
  const r = await dfm.run({ cwd: fx('dfm-ok') })
  assert.equal(r.status, 'pass')
  assert.match(r.summary, /线宽 ≥0\.25mm/)
  assert.match(r.summary, /钻孔 ≥0\.3mm/)
})

test('case-08d: 阈值可通过配置放宽/收紧', async () => {
  const r = await dfm.run({ cwd: fx('dfm-ok'), config: { expect: { minTraceMm: 0.3 } } })
  assert.equal(r.status, 'fail')
  assert.match(r.findings[0].message, /0\.3mm/)
})

test('case-08e: 源工程目录（无 Gerber/DRL）→ skip', async () => {
  const r = await dfm.run({ cwd: fx('e2e-project') })
  assert.equal(r.status, 'skip')
})
