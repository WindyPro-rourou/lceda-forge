/**
 * 测试案例 46：官方 `eda.*` API 契约锁定
 *
 * **赛事合规证据**：规则「不予立项」第 4 条 = 「未实质接入嘉立创 EDA」。
 * 本案例锁定 5 个 api 类检查器**确实调用官方 eda.* API**，且调用契约稳定：
 *   - 任何改动如果把官方 API 换成自研解析或假数据，本测试会红
 *   - 官方 API 缺失/超时/返回异常时必须安全降级（不崩溃、不假 PASS）
 *
 * 覆盖的官方 API：
 *   preflight → eda.dmt_SelectControl.getCurrentDocumentInfo / eda.dmt_Project.*
 *   drc       → eda.pcb_Drc.check / eda.sch_Drc.check
 *   netlist   → eda.sch_ManufactureData.getNetlistFile / eda.pcb_Net.getAllNetsName
 *   net-pcb   → eda.pcb_Net.getAllNetsName
 *   bom       → eda.sch_ManufactureData.getBomFile
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as preflight from '../src/checks/preflight.js'
import * as drc from '../src/checks/drc.js'
import * as netlist from '../src/checks/netlist.js'
import * as netPcb from '../src/checks/net-pcb.js'
import * as bom from '../src/checks/bom.js'
import { makeMock, makeHealthyMock } from '../test-fixtures/mock-connector.mjs'

const API_CHECKS = [
  ['preflight', preflight],
  ['drc', drc],
  ['netlist', netlist],
  ['net-pcb', netPcb],
  ['bom', bom],
]

/* ───────────────────────── 官方 API 确实被调用 ───────────────────────── */

test('case-46a: 5 个 api 类检查器的 CODE 都调用官方 eda.* API', () => {
  for (const [id, mod] of API_CHECKS) {
    assert.equal(mod.kind, 'api', `${id} 应是 api 类`)
    assert.equal(typeof mod.CODE, 'string', `${id} 应导出 CODE`)
    assert.ok(mod.CODE.length > 20, `${id} 的 CODE 不应是空壳`)
    assert.match(mod.CODE, /\beda\.\w+/, `${id} 的 CODE 必须调用官方 eda.* API`)
  }
})

test('case-46b: drc 用官方 DRC API（pcb_Drc / sch_Drc）', () => {
  assert.match(drc.CODE, /eda\.pcb_Drc\.check/, 'PCB 文档应走 eda.pcb_Drc.check')
  assert.match(drc.CODE, /eda\.sch_Drc\.check/, '原理图应走 eda.sch_Drc.check')
  assert.match(drc.CODE, /getCurrentDocumentInfo/, '应先判断文档类型')
})

test('case-46c: netlist / bom 用官方 sch_ManufactureData', () => {
  assert.match(netlist.CODE, /eda\.sch_ManufactureData\.getNetlistFile/, 'netlist 应走官方网表导出')
  assert.match(bom.CODE, /eda\.sch_ManufactureData\.getBomFile/, 'bom 应走官方 BOM 导出')
})

test('case-46d: net-pcb / netlist 用官方 pcb_Net.getAllNetsName', () => {
  assert.match(netPcb.CODE, /eda\.pcb_Net\.getAllNetsName/, 'net-pcb 应读官方 PCB 网络')
  assert.match(netlist.CODE, /eda\.pcb_Net\.getAllNetsName/, 'netlist 应读官方 PCB 网络做比对')
})

/* ───────────────────────── 契约：mock connector 驱动 ───────────────────────── */

test('case-46e: drc 解析官方 DRC 返回并报出违规', async () => {
  // makeMock 按 CODE 特征分派：Drc.check → {domain, count, violations}
  const conn = makeMock({
    drc: [
      { type: 'Clearance', message: '铜皮间距 3.2mil < 6mil', primitives: ['L10', 'L11'] },
      { type: 'BoardOutline', message: '板框未闭合', primitives: ['POLY1'] },
    ],
  })
  const r = await drc.run(conn)
  assert.equal(r.status, 'fail', `有违规应 fail：${r.summary}`)
  assert.match(r.summary, /2 条违规/, `应报 2 条：${r.summary}`)
  assert.ok(r.findings.some((f) => /Clearance/.test(f.message)), JSON.stringify(r.findings))
  assert.ok(r.findings.some((f) => /L10/.test(f.detail ?? '')), `应带出图元：${JSON.stringify(r.findings)}`)
})

test('case-46f: drc 无违规时 pass', async () => {
  const r = await drc.run(makeMock({ drc: [] }))
  assert.equal(r.status, 'pass', `无违规应 pass：${r.summary}`)
  assert.match(r.summary, /0 违规/)
})

test('case-46f2: drc 的 CODE 同时含 pcb_Drc 与 sch_Drc 分支（按文档类型分派）', () => {
  assert.match(drc.CODE, /documentType === 3/, '应按 documentType 判断是否为 PCB')
  assert.match(drc.CODE, /eda\.pcb_Drc\.check/, 'PCB 分支')
  assert.match(drc.CODE, /eda\.sch_Drc\.check/, '原理图分支')
})

test('case-46g: bom 解析官方 getBomFile 的 CSV', async () => {
  const r = await bom.run(makeHealthyMock())
  assert.equal(r.status, 'pass', `${r.summary} ${JSON.stringify(r.findings)}`)
})

test('case-46g2: bom 缺立创编号时 fail', async () => {
  const conn = makeMock({
    bomText: 'No.\tQuantity\tComment\tDesignator\tFootprint\tValue\tSupplier Part\tSupplier\n'
      + '1\t1\t100nF\tC1\tC0603\t100nF\t\tLCSC\n',
  })
  const r = await bom.run(conn)
  assert.equal(r.status, 'fail', `缺立创编号应 fail：${r.summary}`)
  assert.ok(r.findings.some((f) => /缺立创编号/.test(f.message)), JSON.stringify(r.findings))
})

test('case-46h: netlist 比对官方网表与 PCB 网络', async () => {
  // makeMock：getNetlistFile → {netlistText, pcbNets}（pcbNets 来自 eda.pcb_Net.getAllNetsName）
  const conn = makeMock({
    netlistText: '(\nGND\nR1-1\n)\n(\nVCC\nR1-2\n)\n',
    pcbNets: ['GND', 'VCC'],
  })
  const r = await netlist.run(conn)
  assert.equal(r.status, 'pass', `网表一致应 pass：${r.summary}`)
})

test('case-46i: netlist 报出「网表有、PCB 没有」', async () => {
  const conn = makeMock({
    netlistText: '(\nGND\nR1-1\n)\n(\nMISSING_NET\nR1-2\n)\n',
    pcbNets: ['GND'],
  })
  const r = await netlist.run(conn)
  assert.equal(r.status, 'fail', `PCB 缺网络应 fail：${r.summary}`)
  assert.ok(r.findings.some((f) => /MISSING_NET/.test(f.message)), JSON.stringify(r.findings))
})

test('case-46i2: netlist 在 pcbNets 为 null 时 skip（读不到 ≠ 读到空）', async () => {
  // pcbNets=null 表示「官方 API 没读到 PCB 网络」→ 应 skip（无法对账）
  // pcbNets=[] 表示「读到了，但 PCB 上没有网络」→ 应 fail（网表有 PCB 没有）
  const conn = {
    tier: 'mock',
    async invoke() { return { ok: true, result: JSON.stringify({ netlistText: '(\nGND\nR1-1\n)\n', pcbNets: null }) } },
    async doctor() { return { ok: true, tier: 'mock' } },
    close() {},
  }
  const r = await netlist.run(conn)
  assert.equal(r.status, 'skip', `读不到 PCB 网络应 skip 而非假 PASS：${r.status} ${r.summary}`)
})

test('case-46i2b: pcbNets 为空数组时 fail（读到了但为空 ≠ 读不到）', async () => {
  const conn = makeMock({ netlistText: '(\nGND\nR1-1\n)\n', pcbNets: [] })
  const r = await netlist.run(conn)
  assert.equal(r.status, 'fail', `PCB 上没有网络应 fail：${r.status} ${r.summary}`)
})

test('case-46i3: net-pcb 用官方 pcb_Net.getAllNetsName 对账', async () => {
  // net-pcb 需要目录里的 .net 文件 + connector 返回 pcbNets
  const { mkdtempSync, writeFileSync, rmSync } = await import('node:fs')
  const { join } = await import('node:path')
  const { tmpdir } = await import('node:os')
  const dir = mkdtempSync(join(tmpdir(), 'lceda-forge-case46-'))
  writeFileSync(join(dir, 'b.net'), '(\nGND\nR1-1\n)\n', 'utf8')
  try {
    const conn = {
      tier: 'mock',
      async invoke() { return { ok: true, result: JSON.stringify({ pcbNets: ['GND'] }) } },
      async doctor() { return { ok: true, tier: 'mock' } },
      close() {},
    }
    const r = await netPcb.run({ cwd: dir, connector: conn })
    assert.equal(r.status, 'pass', `网表 ⊆ PCB 应 pass：${r.summary}`)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

/* ───────────────────────── 降级：不崩溃、不假 PASS ───────────────────────── */

test('case-46j: 无连接器时 5 个 api 检查器全部安全 skip', async () => {
  // 注意签名差异：preflight/drc/netlist/bom 是 run(connector)，
  // net-pcb 是 run({cwd, connector})（它还要读目录里的 .net 文件）
  for (const conn of [null, undefined, {}, { invoke: 'not-a-function' }]) {
    for (const [id, mod] of API_CHECKS) {
      const r = id === 'net-pcb' ? await mod.run({ cwd: '.', connector: conn }) : await mod.run(conn)
      assert.equal(r.status, 'skip', `${id} 在 ${JSON.stringify(conn)} 时应 skip，实际 ${r.status}`)
      assert.ok(typeof r.summary === 'string' && r.summary.length > 0, `${id} 应给出 summary`)
    }
  }
})

test('case-46k: 官方 API 报错时降级为 error 而非假 PASS', async () => {
  const failConn = {
    tier: 'mock-eda',
    async invoke() { return { ok: false, error: '官方桥未连接' } },
    async doctor() { return { ok: false, tier: 'mock-eda' } },
    close() {},
  }
  for (const [id, mod] of API_CHECKS) {
    const r = id === 'net-pcb' ? await mod.run({ cwd: '.', connector: failConn }) : await mod.run(failConn)
    assert.notEqual(r.status, 'pass', `${id} 在官方 API 报错时不能假 PASS：${r.status} ${r.summary}`)
  }
})

test('case-46l: 官方 API 返回非 JSON 时不崩溃', async () => {
  const junkConn = {
    tier: 'mock-eda',
    async invoke() { return { ok: true, result: '<<not json>>' } },
    async doctor() { return { ok: true, tier: 'mock-eda' } },
    close() {},
  }
  for (const [id, mod] of API_CHECKS) {
    const r = id === 'net-pcb' ? await mod.run({ cwd: '.', connector: junkConn }) : await mod.run(junkConn)
    assert.ok(['skip', 'error', 'fail', 'pass'].includes(r.status), `${id} 返回了非法状态 ${r.status}`)
    assert.ok(typeof r.summary === 'string', `${id} 应有 summary`)
  }
})
