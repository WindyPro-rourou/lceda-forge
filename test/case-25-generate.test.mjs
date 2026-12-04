/**
 * 测试案例 25：电路生成（IR → 布局 → 官方 API 代码）
 *
 * 定位：把「需求 → 电路」做成确定性管道，而不是让模型直接吐坐标
 * （JCL-EDA 走过的弯路：元件重叠、导线不落盘）。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  normalizeCircuit, validateCircuit, placeCircuit, checkPlacement,
  emitPlaceCode, emitWireCode, emitFlagCode, planSchematic, PAGE,
} from '../src/generate/index.js'

const LED = {
  name: 'LED 点亮',
  parts: [
    { ref: 'R1', lib: 'R0603', value: '1k', pins: { 1: 'VCC', 2: 'LED_A' } },
    { ref: 'D1', lib: 'LED0603', value: 'RED', pins: { 1: 'LED_A', 2: 'GND' } },
  ],
  flags: { VCC: 'power', GND: 'ground' },
}

test('case-25a: normalizeCircuit 由 pins 反推 nets', () => {
  const c = normalizeCircuit({ parts: LED.parts })
  assert.deepEqual(c.nets.LED_A.sort(), ['D1-1', 'R1-2'])
  assert.deepEqual(c.nets.VCC, ['R1-1'])
  assert.equal(c.parts.length, 2)
})

test('case-25b: 位号重复 → 报错', () => {
  assert.throws(() => normalizeCircuit({
    parts: [{ ref: 'R1', lib: 'R0603' }, { ref: 'R1', lib: 'R0603' }],
  }), /位号重复/)
})

test('case-25c: 缺库名 → 报错', () => {
  assert.throws(() => normalizeCircuit({ parts: [{ ref: 'R1' }] }), /缺库名/)
})

test('case-25d: 空电路 → 报错', () => {
  assert.throws(() => normalizeCircuit({ parts: [] }), /至少要有一个器件/)
})

test('case-25e: validateCircuit 抓出引用不存在的引脚', () => {
  const c = normalizeCircuit({
    parts: LED.parts,
    nets: { VCC: ['R1-1'], LED_A: ['R1-2', 'D1-1'], GND: ['D1-2'], BAD: ['R9-1'] },
  })
  const v = validateCircuit(c)
  assert.equal(v.ok, false)
  assert.ok(v.errors.some((e) => /R9-1/.test(e)))
})

test('case-25f: validateCircuit 提示电源/地未标 flag', () => {
  const c = normalizeCircuit({ parts: LED.parts })
  const v = validateCircuit(c)
  assert.equal(v.ok, true)
  assert.ok(v.warnings.some((w) => /VCC.*power/.test(w)))
  assert.ok(v.warnings.some((w) => /GND.*ground/.test(w)))
})

test('case-25g: validateCircuit 提示单引脚网络', () => {
  const c = normalizeCircuit({
    parts: [{ ref: 'R1', lib: 'R0603', pins: { 1: 'VCC', 2: 'FLOAT' } }],
  })
  const v = validateCircuit(c)
  assert.ok(v.warnings.some((w) => /FLOAT.*悬空/.test(w)))
})

test('case-25h: placeCircuit 不重叠且在图框内', () => {
  const c = normalizeCircuit(LED)
  const placed = placeCircuit(c)
  assert.equal(placed.length, 2)
  const p = checkPlacement(placed)
  assert.equal(p.ok, true, p.errors.join('; '))
})

test('case-25i: placeCircuit 对 40 个器件也不重叠', () => {
  const parts = Array.from({ length: 40 }, (_, i) => ({ ref: `R${i + 1}`, lib: 'R0603', pins: { 1: 'VCC', 2: 'GND' } }))
  const c = normalizeCircuit({ parts, flags: { VCC: 'power', GND: 'ground' } })
  const placed = placeCircuit(c)
  assert.equal(placed.length, 40)
  const p = checkPlacement(placed)
  assert.equal(p.ok, true, p.errors.slice(0, 3).join('; '))
})

test('case-25j: checkPlacement 抓出重叠', () => {
  const p = checkPlacement([
    { ref: 'A', x: 100, y: 100, w: 200, h: 100 },
    { ref: 'B', x: 150, y: 120, w: 200, h: 100 },
  ])
  assert.equal(p.ok, false)
  assert.match(p.errors[0], /A 与 B 重叠/)
})

test('case-25k: checkPlacement 抓出越界', () => {
  const p = checkPlacement([{ ref: 'A', x: PAGE.width - 10, y: 100, w: 200, h: 100 }])
  assert.equal(p.ok, false)
  assert.match(p.errors[0], /右边界/)
})

test('case-25l: emitPlaceCode 用 Source API', () => {
  const c = normalizeCircuit(LED)
  const code = emitPlaceCode(c, placeCircuit(c))
  assert.match(code, /sch_SourcePrimitiveComponent/)
  assert.match(code, /lib_Device\.search/)
  assert.match(code, /"ref":"R1"/)
  // 不应出现旧 API
  assert.doesNotMatch(code, /sch_PrimitiveComponent\.create/)
})

test('case-25m: emitPlaceCode 可退回旧 API', () => {
  const c = normalizeCircuit(LED)
  const code = emitPlaceCode(c, placeCircuit(c), { useSource: false })
  assert.match(code, /sch_PrimitiveComponent/)
})

test('case-25n: emitWireCode 必须用 Source API + getGeometry 读引脚', () => {
  const c = normalizeCircuit(LED)
  const code = emitWireCode(c)
  assert.match(code, /sch_SourcePrimitiveWire\.add/)
  assert.match(code, /sch_SourcePin\.getGeometry/)
  // 绝不能用旧导线 API（不落盘）
  assert.doesNotMatch(code, /sch_PrimitiveWire\.create/)
})

test('case-25o: emitWireCode 跳过单引脚网络', () => {
  const c = normalizeCircuit(LED)
  const code = emitWireCode(c)
  assert.match(code, /少于 2 个引脚/)
})

test('case-25p: emitFlagCode 生成电源/地标志', () => {
  const c = normalizeCircuit(LED)
  const code = emitFlagCode(c)
  assert.match(code, /sch_PrimitiveNetFlag\.create/)
  assert.match(code, /"type":"Power"/)
  assert.match(code, /"type":"Ground"/)
})

test('case-25q: 没有 flag 时跳过', () => {
  const c = normalizeCircuit({ parts: LED.parts })
  const code = emitFlagCode(c)
  assert.match(code, /skipped: true/)
})

test('case-25r: planSchematic 一次给出完整方案', () => {
  const plan = planSchematic(LED)
  assert.equal(plan.ready, true, plan.blockers.join('; '))
  assert.equal(plan.placed.length, 2)
  assert.ok(plan.code.place.length > 0)
  assert.ok(plan.code.wire.length > 0)
  assert.ok(plan.code.flags.length > 0)
  assert.deepEqual(plan.blockers, [])
})

test('case-25s: planSchematic 在校验失败时 ready=false', () => {
  const plan = planSchematic({
    parts: LED.parts,
    nets: { VCC: ['R1-1'], LED_A: ['R1-2', 'D1-1'], GND: ['D1-2'], BAD: ['R9-1'] },
  })
  assert.equal(plan.ready, false)
  assert.ok(plan.blockers.some((b) => /R9-1/.test(b)))
})

test('case-25t: 布局是确定性的（同样输入 → 同样输出）', () => {
  const a = placeCircuit(normalizeCircuit(LED))
  const b = placeCircuit(normalizeCircuit(LED))
  assert.deepEqual(a, b)
})
