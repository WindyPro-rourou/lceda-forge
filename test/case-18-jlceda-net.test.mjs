/**
 * 测试案例 18：JLCEDA JSON 网表 + 设计规则
 *
 * 真实发现：编辑器导出的 `.net` 默认是 JLCEDA JSON（version 2.0.0），
 * 连接性在 `components[].pinInfoMap[].net` 里，**顶层没有 nets**；
 * 而 `designRule.trackPhysics` 带板子自己的线宽规则。
 * Protel2 格式（`getNetlistFile('NET','Protel2')`）则没有设计规则。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { parseJlcedaJson, parseNetlistAuto, trackRuleOf } from '../src/format/netlist.js'
import * as erc from '../src/checks/erc.js'
import * as designRule from '../src/checks/design-rule.js'

const JSON_NET = JSON.stringify({
  version: '2.0.0',
  projectId: 'p1',
  components: {
    gge1: {
      props: { Designator: 'R1', Name: '10k', 'Supplier Part': 'C25804', 'Manufacturer Part': '0603WAF1002T5E', 'JLCPCB Part Class': 'Basic Part' },
      pinInfoMap: { 1: { number: '1', net: 'VCC' }, 2: { number: '2', net: 'GND' } },
    },
    gge2: {
      props: { Designator: 'LED1', Name: 'LED', 'Supplier Part': 'C2286', 'Manufacturer Part': 'LED-0603' },
      pinInfoMap: { 1: { number: '1', net: 'SIG' }, 2: { number: '2', net: 'FLOAT' } },
    },
    gge3: {
      props: { Designator: 'U1', Name: 'MCU' },
      pinInfoMap: { 1: { number: '1', net: 'SIG' }, 7: { number: '7', net: '' } },
    },
  },
  designRule: {
    trackPhysics: {
      copperThickness1oz: { name: 'copperThickness1oz', isDefault: true, unit: 'mm', strokeValue: { 1: { default: 0.254, min: 0.127, max: 2.54 } } },
      copperThickness2oz: { name: 'copperThickness2oz', isDefault: false, unit: 'mm', strokeValue: { 1: { default: 0.254, min: 0.203, max: 2.54 } } },
    },
    netRule: {},
  },
}, null, 1)

function project(files) {
  const dir = mkdtempSync(join(tmpdir(), 'lceda-forge-case18-'))
  for (const [name, content] of Object.entries(files)) writeFileSync(join(dir, name), content, 'utf8')
  return dir
}

test('case-18a: parseJlcedaJson 从 pinInfoMap 重建网络', () => {
  const r = parseJlcedaJson(JSON_NET)
  assert.ok(r !== null)
  const names = r.nets.map((n) => n.net).sort()
  assert.deepEqual(names, ['FLOAT', 'GND', 'SIG', 'VCC'])
  const sig = r.nets.find((n) => n.net === 'SIG')
  assert.deepEqual(sig.pins.map((p) => p.raw).sort(), ['LED1-1', 'U1-1'])
})

test('case-18b: 空网络引脚被收集（真实案例 U2-7）', () => {
  const r = parseJlcedaJson(JSON_NET)
  assert.deepEqual(r.emptyPins, [{ ref: 'U1', pin: '7' }])
})

test('case-18c: 组件属性含立创编号与 JLCPCB Part Class', () => {
  const r = parseJlcedaJson(JSON_NET)
  const r1 = r.components.find((c) => c.designator === 'R1')
  assert.equal(r1.supplierPart, 'C25804')
  assert.equal(r1.manufacturerPart, '0603WAF1002T5E')
  assert.equal(r1.partClass, 'Basic Part')
})

test('case-18d: trackRuleOf 取 isDefault 的那组', () => {
  const r = parseJlcedaJson(JSON_NET)
  const t = trackRuleOf(r.designRule)
  assert.equal(t.min, 0.127)
  assert.equal(t.default, 0.254)
  assert.equal(t.source, 'copperThickness1oz')
})

test('case-18e: parseNetlistAuto 自动识别两种格式', () => {
  assert.equal(parseNetlistAuto(JSON_NET).format, 'jlceda-json')
  const protel = '(\nGND\nR1-1 0603-1 Passive\n)\n'
  assert.equal(parseNetlistAuto(protel).format, 'protel2')
  assert.equal(parseNetlistAuto('完全不是网表').format, 'unknown')
})

test('case-18f: ERC 报告空网络引脚与单脚网络', async () => {
  const dir = project({ 'board.net': JSON_NET })
  try {
    const r = await erc.run({ cwd: dir })
    assert.equal(r.status, 'fail') // FLOAT 是单脚网络
    assert.ok(r.findings.some((f) => /单脚网络「FLOAT」/.test(f.message)))
    assert.ok(r.findings.some((f) => /空网络引脚：U1-7/.test(f.message)))
    assert.match(JSON.stringify(r.evidence.formats), /jlceda-json/)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-18g: design-rule 读出声明规则（无 Gerber 时只报声明）', async () => {
  const dir = project({ 'board.net': JSON_NET })
  try {
    const r = await designRule.run({ cwd: dir })
    assert.equal(r.status, 'pass')
    assert.match(r.summary, /min 0\.127/)
    assert.equal(r.evidence.rule.min, 0.127)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-18h: 声明 min 低于工艺下限 → fail', async () => {
  const bad = JSON_NET.replace('"min": 0.127', '"min": 0.08')
  assert.notEqual(bad, JSON_NET, '替换应生效')
  const dir = project({ 'board.net': bad })
  try {
    const r = await designRule.run({ cwd: dir })
    assert.equal(r.status, 'fail')
    assert.match(r.findings[0].message, /低于工艺下限/)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-18i: Protel2 网表没有设计规则 → skip', async () => {
  const dir = project({ 'board.net': '(\nGND\nR1-1 0603-1 Passive\n)\n' })
  try {
    const r = await designRule.run({ cwd: dir })
    assert.equal(r.status, 'skip')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})
