/**
 * 测试案例 42：网表格式双支持（评审 C7）
 *
 * **评审 C7（CRITICAL）**：`net-pcb.js` 手写 `parseProtelNetlist`，
 * 不认 JLCEDA JSON 网表（嘉立创编辑器 `.net` 的**默认**导出格式）→
 * 解析出 0 个网络 → `fileSet` 空 → `missingInPcb=0` / `errors=0` → **假 PASS**
 * （「网表 ⊆ PCB」恒真，CI 全绿但实际没对账）。
 *
 * 实测真实交付包里两种格式**都存在**：
 *   - `USB_LIGHT_SENSOR_Netlist.net` → JLCEDA JSON
 *   - `WORDO_4L_LOWCOST_Netlist.net` → PROTEL NETLIST 2.0
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { parseNetlistAuto, parseProtelNetlist, parseJlcedaJson } from '../src/format/netlist.js'
import * as netPcb from '../src/checks/net-pcb.js'

/** 真实 JLCEDA JSON 结构：网络在 components.*.pinInfoMap.*.net 里。 */
const JSON_NET = JSON.stringify({
  version: '2.0.0',
  components: {
    R1: {
      props: { Designator: 'R1', Name: 'RES', Value: '10K', Footprint: 'R0603' },
      pinInfoMap: { 1: { number: '1', net: 'GND' }, 2: { number: '2', net: 'VCC' } },
    },
    C1: {
      props: { Designator: 'C1', Name: 'CAP', Value: '100nF', Footprint: 'C0603' },
      pinInfoMap: { 1: { number: '1', net: 'GND' } },
    },
  },
})

/** 真实 Protel2 结构：`(` 单独一行，下一行是网络名。 */
const PROTEL_NET = `PROTEL NETLIST 2.0
[
DESIGNATOR
R1
C1
]
(
GND
R1-1
C1-1
)
(
VCC
R1-2
)
`

function project(files) {
  const dir = mkdtempSync(join(tmpdir(), 'lceda-forge-case42-'))
  for (const [name, content] of Object.entries(files)) writeFileSync(join(dir, name), content, 'utf8')
  return dir
}

/** mock connector：返回预设的 PCB 网络。 */
function mockConnector(pcbNets) {
  return {
    tier: 'mock',
    async invoke() { return { ok: true, result: JSON.stringify({ pcbNets }) } },
    async doctor() { return { ok: true, tier: 'mock' } },
    close() {},
  }
}

/* ───────────────────────── parseNetlistAuto ───────────────────────── */

test('case-42a: parseNetlistAuto 识别 JLCEDA JSON', () => {
  const r = parseNetlistAuto(JSON_NET)
  assert.equal(r.format, 'jlceda-json')
  assert.equal(r.nets.length, 2, `应解析出 2 个网络：${JSON.stringify(r.nets)}`)
  const names = r.nets.map((n) => n.net).sort()
  assert.deepEqual(names, ['GND', 'VCC'])
})

test('case-42b: parseNetlistAuto 识别 Protel2', () => {
  const r = parseNetlistAuto(PROTEL_NET)
  assert.equal(r.format, 'protel2')
  assert.equal(r.nets.length, 2)
  const names = r.nets.map((n) => n.net).sort()
  assert.deepEqual(names, ['GND', 'VCC'])
})

test('case-42c: parseNetlistAuto 对垃圾输入返回 unknown + 空 nets', () => {
  for (const junk of ['garbage', '', '{}', '{"a":1}', 'null']) {
    const r = parseNetlistAuto(junk)
    assert.equal(r.nets.length, 0, `${JSON.stringify(junk)} 不应解析出网络`)
  }
})

test('case-42d: 两种格式解析出的网络名一致（可互相对账）', () => {
  const a = parseNetlistAuto(JSON_NET).nets.map((n) => n.net).sort()
  const b = parseNetlistAuto(PROTEL_NET).nets.map((n) => n.net).sort()
  assert.deepEqual(a, b, '同一电路的两种格式应解析出相同网络')
})

/* ───────────────────────── net-pcb 不再假 PASS ───────────────────────── */

test('case-42e: JSON 网表能被 net-pcb 解析（评审 C7 的核心修复）', async () => {
  const dir = project({ 'b.net': JSON_NET })
  try {
    const r = await netPcb.run({ cwd: dir, connector: mockConnector(['GND', 'VCC']) })
    assert.equal(r.status, 'pass', `JSON 网表应能对账：${r.summary}`)
    assert.equal(r.evidence.fileNets, 2, `应解析出 2 个网络（旧实现是 0）：${JSON.stringify(r.evidence)}`)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-42f: Protel2 网表仍能解析（不回归）', async () => {
  const dir = project({ 'b.net': PROTEL_NET })
  try {
    const r = await netPcb.run({ cwd: dir, connector: mockConnector(['GND', 'VCC']) })
    assert.equal(r.status, 'pass', r.summary)
    assert.equal(r.evidence.fileNets, 2)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-42g: 网表有、PCB 没有 → fail（真实对账生效）', async () => {
  const dir = project({ 'b.net': JSON_NET })
  try {
    const r = await netPcb.run({ cwd: dir, connector: mockConnector(['GND']) }) // PCB 缺 VCC
    assert.equal(r.status, 'fail', `PCB 缺 VCC 应 fail：${r.summary}`)
    assert.ok(r.findings.some((f) => /VCC/.test(f.message)), JSON.stringify(r.findings))
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-42h: 解析出 0 个网络 → skip 而非假 PASS（评审 C7）', async () => {
  const dir = project({ 'b.net': 'garbage not a netlist' })
  try {
    const r = await netPcb.run({ cwd: dir, connector: mockConnector(['GND', 'VCC']) })
    // 旧实现：fileSet 空 → missingInPcb=0 → errors=0 → 假 PASS
    assert.equal(r.status, 'skip', `解析不出网络必须 skip，不能假 PASS：${r.status} ${r.summary}`)
    assert.match(r.summary, /0 个网络|无法对账/)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-42i: 空 .net 文件 → skip', async () => {
  const dir = project({ 'b.net': '' })
  try {
    const r = await netPcb.run({ cwd: dir, connector: mockConnector(['GND']) })
    assert.equal(r.status, 'skip')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-42j: JSON 网表里的空网络引脚被记录（不混入网络集合）', () => {
  const json = JSON.stringify({
    components: {
      R1: {
        props: { Designator: 'R1' },
        pinInfoMap: { 1: { number: '1', net: 'GND' }, 2: { number: '2', net: '' } },
      },
    },
  })
  const r = parseNetlistAuto(json)
  assert.equal(r.format, 'jlceda-json')
  assert.equal(r.nets.length, 1, '空 net 的引脚不应成为网络')
  assert.equal(r.nets[0].net, 'GND')
  assert.ok(Array.isArray(r.emptyPins), '应记录空网络引脚')
  assert.equal(r.emptyPins.length, 1)
})

test('case-42k: parseJlcedaJson 对缺 components 的 JSON 返回 null', () => {
  assert.equal(parseJlcedaJson('{"a":1}'), null)
  assert.equal(parseJlcedaJson('not json'), null)
  assert.equal(parseJlcedaJson('null'), null)
})

test('case-42l: parseProtelNetlist 对 JSON 输入返回空（说明为何需要 auto）', () => {
  // 这正是评审 C7 的根因：net-pcb 旧实现只调 parseProtelNetlist
  const nets = parseProtelNetlist(JSON_NET)
  assert.equal(nets.length, 0, 'parseProtelNetlist 不认 JSON —— 所以必须用 parseNetlistAuto')
})
