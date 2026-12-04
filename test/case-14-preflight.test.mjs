/**
 * 测试案例 14：预检（连接/文档/能力）
 *
 * 来自真实教训：约 1/4 的失败是「前置条件没核对」——
 * 在 PCB 上调 sch_*、导出时没激活对应文档、铺铜没重建就跑 DRC。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as preflight from '../src/checks/preflight.js'
import { DemoConnector } from '../src/demo.js'

/** 造一个返回指定预检数据的假连接器。 */
function fake(data, ok = true) {
  return {
    tier: 'test',
    async invoke() {
      return ok ? { ok: true, result: JSON.stringify(data) } : { ok: false, error: 'boom' }
    },
  }
}

const HEALTHY = {
  doc: { documentType: 3, uuid: 'p1', tabId: 'p1@x' },
  project: { name: 'x/y', uuid: 'u', boards: [{ name: 'B1', schematic: { uuid: 's', pages: 1 }, pcb: { uuid: 'p' } }] },
  caps: {
    schDrc: { present: true, methods: { check: true } },
    pcbDrc: { present: true, methods: { check: true } },
    manufacture: { present: true, methods: { getNetlistFile: true, getBomFile: true } },
    pcbManufacture: { present: true, methods: { getGerberFile: true, getPickAndPlaceFile: true, getPcbInfoFile: true, getPcbOrderUrl: true } },
    autoRouting: { present: true, methods: { autoRouting: true, startAutoRouting: true } },
    importChanges: { present: true, methods: { importChanges: true } },
    pour: { present: true, methods: { create: true, rebuild: true } },
  },
  error: '',
}

test('case-14a: 健康上下文 → pass', async () => {
  const r = await preflight.run(fake(HEALTHY))
  assert.equal(r.status, 'pass', JSON.stringify(r.findings))
  assert.match(r.summary, /当前 PCB/)
})

test('case-14b: 没有打开文档 → fail', async () => {
  const r = await preflight.run(fake({ ...HEALTHY, doc: null }))
  assert.equal(r.status, 'fail')
  assert.ok(r.findings.some((f) => /没有打开的文档/.test(f.message)))
})

test('case-14c: 未知文档类型 → fail 并给出期望值', async () => {
  const r = await preflight.run(fake({ ...HEALTHY, doc: { documentType: 7 } }))
  assert.equal(r.status, 'fail')
  assert.match(r.findings[0].message, /documentType=7/)
})

test('case-14d: 铺铜重建不可用 → info 提示（不阻断）', async () => {
  const caps = { ...HEALTHY.caps, pour: { present: true, methods: { create: true, rebuild: false } } }
  const r = await preflight.run(fake({ ...HEALTHY, caps }))
  assert.equal(r.status, 'pass')
  assert.ok(r.findings.some((f) => f.level === 'info' && /铺铜重建 API 不可用/.test(f.message)))
})

test('case-14e: importChanges 可用 → 给出快照警告', async () => {
  const r = await preflight.run(fake(HEALTHY))
  assert.ok(r.findings.some((f) => /importChanges/.test(f.message) && /快照/.test(f.message)))
})

test('case-14f: 没有 PCB → warn（下游检查会 skip）', async () => {
  const boards = [{ name: 'B1', schematic: { uuid: 's', pages: 1 }, pcb: null }]
  const r = await preflight.run(fake({ ...HEALTHY, project: { ...HEALTHY.project, boards } }))
  assert.equal(r.status, 'pass')
  assert.ok(r.findings.some((f) => /没有 PCB/.test(f.message)))
})

test('case-14g: 调用失败 → error（不静默通过）', async () => {
  const r = await preflight.run(fake(HEALTHY, false))
  assert.equal(r.status, 'error')
  assert.match(r.summary, /预检无法执行/)
})

test('case-14h: listCallable 能找到不可枚举的原型方法', () => {
  class A { hidden() { return 1 } }
  const names = preflight.listCallable(new A())
  assert.ok(names.includes('hidden'), `应含 hidden，实际 ${names.join(',')}`)
})

test('case-14i: demo 连接器支持预检', async () => {
  const r = await preflight.run(new DemoConnector())
  assert.equal(r.status, 'pass')
  assert.match(r.summary, /档位 demo/)
})
