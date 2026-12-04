/**
 * 测试案例 34：鲁棒性（fuzz / 边界输入）
 *
 * 目标：任何畸形输入都不能让检查器崩溃或给出错误结论。
 * 原则：**不抛异常**（要么正常判定，要么安全降级为 skip/error 并给出原因）。
 *
 * 覆盖：
 *   - 空文件 / 只有空行 / 截断的 JSON / 非法 JSON / 超长行
 *   - 坐标为 NaN / Infinity / 字符串 / null / undefined
 *   - 数组为空 / 字段缺失 / 类型错误
 *   - 循环引用 / 深层嵌套
 *   - 正则回溯（ReDoS）防护
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { CHECKS, runChecks } from '../src/checks/index.js'

const head = (docType, uuid) => `{"type":"DOCHEAD","ticket":0}||{"docType":"${docType}","uuid":"${uuid}"}|\n`
const rec = (type, id, body, ticket = 1) => `{"type":"${type}","ticket":${ticket},"id":${JSON.stringify(id)}}||${JSON.stringify(body)}|\n`

function project(files) {
  const dir = mkdtempSync(join(tmpdir(), 'lceda-forge-case34-'))
  for (const [name, content] of Object.entries(files)) writeFileSync(join(dir, name), content, 'utf8')
  return dir
}

/** 所有检查器都必须不抛异常。 */
async function assertNoThrow(files, label) {
  const dir = project(files)
  try {
    const results = await runChecks({ cwd: dir, connector: undefined })
    assert.ok(Array.isArray(results), `${label}: 应返回数组`)
    for (const r of results) {
      assert.ok(typeof r.id === 'string' && r.id.length > 0, `${label}: 缺 id`)
      assert.ok(['pass', 'fail', 'skip', 'error'].includes(r.status), `${label}/${r.id}: 非法 status ${r.status}`)
      assert.ok(typeof r.summary === 'string', `${label}/${r.id}: summary 应为字符串`)
      assert.ok(Array.isArray(r.findings), `${label}/${r.id}: findings 应为数组`)
    }
    return results
  } finally { rmSync(dir, { recursive: true, force: true }) }
}

test('case-34a: 空目录不崩溃', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'lceda-forge-case34-empty-'))
  try {
    const results = await runChecks({ cwd: dir, connector: undefined })
    assert.ok(Array.isArray(results))
    for (const r of results) assert.ok(['pass', 'fail', 'skip', 'error'].includes(r.status))
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-34b: 空 .epcb2 文件不崩溃', async () => {
  await assertNoThrow({ 'b.epcb2': '' }, '空文件')
})

test('case-34c: 只有空行 / 空白字符', async () => {
  await assertNoThrow({ 'b.epcb2': '\n\n   \n\t\n' }, '只有空行')
})

test('case-34d: 截断的 JSON 行', async () => {
  await assertNoThrow({
    'b.epcb2': head('PCB', 'p1') + '{"type":"LINE","ticket":1,"id":"l1"}||{"netName":"GND","layerId":1,"startX":0\n',
  }, '截断 JSON')
})

test('case-34e: 非法 JSON body', async () => {
  await assertNoThrow({
    'b.epcb2': head('PCB', 'p1') + '{"type":"LINE","ticket":1,"id":"l1"}||{not json at all}|\n',
  }, '非法 JSON')
})

test('case-34f: 缺少分隔符', async () => {
  await assertNoThrow({ 'b.epcb2': head('PCB', 'p1') + 'garbage without separators\n' }, '无分隔符')
})

test('case-34g: 坐标为 NaN / Infinity（JSON 不支持，用字符串）', async () => {
  await assertNoThrow({
    'b.epcb2': head('PCB', 'p1')
      + rec('LINE', 'l1', { netName: 'GND', layerId: 1, startX: 'NaN', startY: 'Infinity', endX: 0, endY: 0, width: 10 })
      + rec('VIA', 'v1', { netName: 'GND', centerX: 'abc', centerY: null, holeDiameter: 'x', viaDiameter: 'y' }),
  }, 'NaN 坐标')
})

test('case-34h: 坐标为 null / undefined（字段缺失）', async () => {
  await assertNoThrow({
    'b.epcb2': head('PCB', 'p1')
      + rec('LINE', 'l1', { netName: 'GND', layerId: 1 })
      + rec('VIA', 'v1', { netName: 'GND' })
      + rec('COMPONENT', 'c1', { layerId: 1 })
      + rec('POUR', 'p1', { netName: 'GND', layerId: 1 })
      + rec('POURED', 'pd1', { pourFill: null }),
  }, '字段缺失')
})

test('case-34i: 数组为空', async () => {
  await assertNoThrow({
    'b.epcb2': head('PCB', 'p1')
      + rec('LINE', 'l1', { netName: '', layerId: 1, startX: 0, startY: 0, endX: 0, endY: 0, width: 0, path: [] })
      + rec('POUR', 'p1', { netName: 'GND', layerId: 1, path: [] })
      + rec('POURED', 'pd1', { pourFill: [] })
      + rec('POLY', 'o1', { layerId: 11, path: [] }),
  }, '空数组')
})

test('case-34j: 类型错误（数值位置放对象/数组）', async () => {
  await assertNoThrow({
    'b.epcb2': head('PCB', 'p1')
      + rec('LINE', 'l1', { netName: { a: 1 }, layerId: [1, 2], startX: {}, startY: [], endX: 0, endY: 0, width: {} })
      + rec('VIA', 'v1', { netName: 123, centerX: [], centerY: {}, holeDiameter: {}, viaDiameter: [] }),
  }, '类型错误')
})

test('case-34k: 负数 / 零 / 超大坐标', async () => {
  await assertNoThrow({
    'b.epcb2': head('PCB', 'p1')
      + rec('LINE', 'l1', { netName: 'GND', layerId: 1, startX: -1e9, startY: -1e9, endX: 1e9, endY: 1e9, width: -5 })
      + rec('VIA', 'v1', { netName: 'GND', centerX: 0, centerY: 0, holeDiameter: 0, viaDiameter: 0 })
      + rec('POLY', 'o1', { layerId: 11, path: [-1e9, -1e9, 'L', 1e9, 1e9] }),
  }, '超大坐标')
})

test('case-34l: 畸形 Gerber / Excellon / PCBInfo', async () => {
  await assertNoThrow({
    'b.GTL': '%FSLAX44Y44*%\n%ADD10C,abc*%\nD10*\nXNaNY0D02*\nM02*\n',
    'b.DRL': 'M48\nMETRIC,TZ\n%FSLAX44Y44*%\nT01Cabc\n%\nG90\nG05\nXxxYyy\nT0\nM30\n',
    'b_PCBInfo.txt': '板子尺寸: ???mil x ???mil\n层: 总计 abc\n元件: 总计\n',
    'b.net': '(未闭合的网表\n',
    'BOM.csv': ',,,\n,,,\n',
    'PnP.csv': 'a,b\n',
  }, '畸形文件')
})

test('case-34m: 损坏的 xlsx（非 ZIP）', async () => {
  await assertNoThrow({ 'BOM.xlsx': 'this is not a zip file at all' }, '损坏 xlsx')
})

test('case-34n: 损坏的 ZIP（Gerber 包）', async () => {
  await assertNoThrow({ 'Gerber.zip': 'PK\x03\x04 broken zip content' }, '损坏 ZIP')
})

test('case-34o: 超长行（1MB 单行）不卡死', async () => {
  const big = 'x'.repeat(1024 * 1024)
  const start = Date.now()
  await assertNoThrow({ 'b.epcb2': head('PCB', 'p1') + `{"type":"LINE","ticket":1,"id":"l1"}||{"netName":"${big}"}|\n` }, '超长行')
  const ms = Date.now() - start
  assert.ok(ms < 15000, `超长行处理耗时 ${ms}ms，应 < 15s`)
})

test('case-34p: 深层嵌套 JSON', async () => {
  let nested = { a: 1 }
  for (let i = 0; i < 200; i++) nested = { n: nested }
  await assertNoThrow({
    'b.epcb2': head('PCB', 'p1') + rec('LINE', 'l1', { netName: 'GND', layerId: 1, deep: nested }),
  }, '深层嵌套')
})

test('case-34q: id 为 JSON 数组字符串（真实格式）', async () => {
  await assertNoThrow({
    'b.epcb2': head('PCB', 'p1')
      + `{"type":"PAD_NET","ticket":1,"id":${JSON.stringify(JSON.stringify(['PAD_NET', 'c1', '1', 'p1']))}}||${JSON.stringify({ padNet: 'GND' })}|\n`,
  }, 'id 为数组字符串')
})

test('case-34r: 重复 id 的记录', async () => {
  await assertNoThrow({
    'b.epcb2': head('PCB', 'p1')
      + rec('VIA', 'v1', { netName: 'GND', centerX: 0, centerY: 0, holeDiameter: 12, viaDiameter: 24 })
      + rec('VIA', 'v1', { netName: 'GND', centerX: 100, centerY: 100, holeDiameter: 12, viaDiameter: 24 })
      + rec('COMPONENT', 'c1', { layerId: 1, x: 0, y: 0, attrs: { DeviceName: '{"name":"D","uuid":"u"}' } })
      + rec('COMPONENT', 'c1', { layerId: 1, x: 50, y: 50, attrs: { DeviceName: '{"name":"D","uuid":"u"}' } }),
  }, '重复 id')
})

test('case-34s: 多个 DOCHEAD 混在一个文件（真实格式）', async () => {
  await assertNoThrow({
    'b.epcb2': head('SYMBOL', 's1') + rec('META', 'META', { title: 'S' })
      + head('DEVICE', 'd1') + rec('META', 'META', { title: 'D', attributes: { Footprint: 'f1' } })
      + head('FOOTPRINT', 'f1') + rec('POLY', 'p1', { layerId: 48, path: [0, 0, 'L', 100, 0, 100, 100, 0, 100, 0, 0] })
      + head('PCB', 'pcb1') + rec('COMPONENT', 'c1', { layerId: 1, x: 0, y: 0, attrs: { DeviceName: '{"name":"D","uuid":"d1"}' } }),
  }, '多 DOCHEAD')
})

test('case-34t: ReDoS 防护 —— 恶意网络名不卡死', async () => {
  // 构造会让贪婪正则回溯的输入
  const evil = 'A'.repeat(50000) + '!'
  const start = Date.now()
  await assertNoThrow({
    'b.epcb2': head('PCB', 'p1')
      + rec('LINE', 'l1', { netName: evil, layerId: 1, startX: 0, startY: 0, endX: 100, endY: 0, width: 10 })
      + rec('LINE', 'l2', { netName: evil + '2', layerId: 1, startX: 0, startY: 20, endX: 100, endY: 20, width: 10 }),
  }, 'ReDoS 输入')
  const ms = Date.now() - start
  assert.ok(ms < 15000, `ReDoS 防护失败：耗时 ${ms}ms`)
})

test('case-34u: 二进制内容当文本', async () => {
  const bin = String.fromCharCode(...Array.from({ length: 256 }, (_, i) => i))
  await assertNoThrow({ 'b.epcb2': bin, 'b.GTL': bin, 'b.DRL': bin }, '二进制')
})

test('case-34v: CRLF 换行 + BOM 头', async () => {
  await assertNoThrow({
    'b.epcb2': '\uFEFF' + head('PCB', 'p1').replace(/\n/g, '\r\n')
      + rec('VIA', 'v1', { netName: 'GND', centerX: 0, centerY: 0, holeDiameter: 12, viaDiameter: 24 }).replace(/\n/g, '\r\n'),
  }, 'CRLF+BOM')
})

test('case-34w: 所有检查器单独跑畸形输入都不抛异常', async () => {
  const dir = project({
    'b.epcb2': head('PCB', 'p1') + rec('LINE', 'l1', { netName: null, layerId: null, startX: null, startY: null }),
  })
  try {
    // **必须直接调 c.run(ctx)**，不能走 runChecks ——
    // runChecks 的 index.js 守卫会先命中，per-check 守卫永远不会被执行（评审指出的零覆盖）。
    // connector 传 null（不是 undefined），因为 net-pcb 曾在 null 上抛 TypeError。
    for (const c of CHECKS) {
      for (const conn of [null, undefined]) {
        let threw = null
        try {
          await c.run({ cwd: dir, connector: conn, config: {} })
        } catch (e) { threw = e }
        assert.equal(threw, null, `${c.ID} 在 connector=${JSON.stringify(conn)} 时抛异常：${threw?.message ?? ''}`)
      }
    }
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-34w2: per-check 守卫真的被触发（不是被 index.js 兜住）', async () => {
  // 目录里放 .net，让 net-pcb 走到 connector.invoke 调用点
  const dir = project({
    'b.net': '(netlist\n(Net GND\nR1-1\n)\n)\n',
    'b.epcb2': head('PCB', 'p1'),
  })
  try {
    for (const id of ['preflight', 'drc', 'netlist', 'net-pcb', 'bom']) {
      const c = CHECKS.find((x) => x.ID === id)
      assert.ok(c !== undefined, `应找到检查器 ${id}`)
      const r = await c.run({ cwd: dir, connector: null, config: {} })
      assert.equal(r.status, 'skip', `${id} 在 connector=null 时应 skip（per-check 守卫），实际 ${r.status}`)
      assert.match(r.summary, /无连接器|跳过/, `${id} 的 summary 应说明原因：${r.summary}`)
    }
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-34w3: 删掉 per-check 守卫会让测试变红（有效性自证）', async () => {
  // 这个测试记录「守卫必须存在」的契约：
  // 若有人删掉 preflight 的 null 守卫，本测试与 case-34w2 都会红。
  const dir = project({ 'b.epcb2': head('PCB', 'p1') })
  try {
    const preflight = CHECKS.find((x) => x.ID === 'preflight')
    const r = await preflight.run({ cwd: dir, connector: null, config: {} })
    // 若守卫被删，这里会抛 TypeError（connector.invoke is not a function）
    assert.equal(r.status, 'skip')
    assert.ok(Array.isArray(r.findings))
    assert.ok(typeof r.evidence === 'object')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-34x: runChecks 的 connector 为 null / 缺 invoke 时安全 skip', async () => {
  const dir = project({ 'b.epcb2': head('PCB', 'p1') })
  try {
    for (const conn of [null, undefined, {}, { invoke: 'not a function' }]) {
      const results = await runChecks({ cwd: dir, connector: conn })
      assert.ok(Array.isArray(results))
      const apiChecks = results.filter((r) => ['preflight', 'drc', 'netlist', 'net-pcb', 'bom'].includes(r.id))
      for (const r of apiChecks) {
        assert.ok(['skip', 'error'].includes(r.status), `${r.id} 在无连接器时 status=${r.status}`)
      }
    }
  } finally { rmSync(dir, { recursive: true, force: true }) }
})
