/**
 * 测试案例 13：ERC 电气规则（网表级）
 *
 * 真实依据：LED1 直接 GPIO→GND 无串阻（独立电气审计 ok:false 第 1 条）；
 * 以及「单脚网络 = 实际悬空」这类 DRC 不一定报的问题。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import * as erc from '../src/checks/erc.js'
import { parseProtelNetlist } from '../src/format/netlist.js'

const fx = (p) => fileURLToPath(new URL(`../test-fixtures/${p}`, import.meta.url))

test('case-13a: 解析 Protel2 网表（非 S 表达式）', () => {
  const text = '(\nGND\nR1-1 0603-1 Passive\nC1-2 CC-2 Passive\n)\n'
  const nets = parseProtelNetlist(text)
  assert.equal(nets.length, 1)
  assert.equal(nets[0].net, 'GND')
  assert.deepEqual(nets[0].pins.map((p) => `${p.ref}-${p.pin}`), ['R1-1', 'C1-2'])
})

test('case-13b: 单脚网络 / 重复网络 / LED 无限流 → 报出', async () => {
  const r = await erc.run({ cwd: fx('erc-bad') })
  assert.equal(r.status, 'fail')
  assert.ok(r.findings.some((f) => /单脚网络「FLOAT_NET」/.test(f.message)))
  assert.ok(r.findings.some((f) => /网络「GND」重复出现/.test(f.message)))
  assert.ok(r.findings.some((f) => f.level === 'warn' && /LED 可能缺限流电阻/.test(f.message)))
})

test('case-13c: 干净网表 → pass', async () => {
  const r = await erc.run({ cwd: fx('erc-ok') })
  assert.equal(r.status, 'pass', JSON.stringify(r.findings))
})

test('case-13d: LED 与电阻串联 → 不产生「缺限流」提示', async () => {
  const r = await erc.run({ cwd: fx('erc-ok') })
  assert.ok(!r.findings.some((f) => /LED 可能缺限流/.test(f.message)))
})

test('case-13e: 没有 .net → skip', async () => {
  const r = await erc.run({ cwd: fx('gerber-ok') })
  assert.equal(r.status, 'skip')
})
