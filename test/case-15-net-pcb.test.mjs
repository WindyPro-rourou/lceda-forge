/**
 * 测试案例 15：网表文件 ↔ PCB 网络一致性
 *
 * 用于发现「产物与源不一致」：网表是旧的 / PCB 改过但没重新导出。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import * as netPcb from '../src/checks/net-pcb.js'

const NET = '(\nGND\nR1-1 0603-1 Passive\n)\n(\nVCC\nR1-2 0603-2 Passive\n)\n(\nSIG\nU1-2 MCU-2 Passive\n)\n'

function project(net = NET) {
  const dir = mkdtempSync(join(tmpdir(), 'lceda-forge-case15-'))
  writeFileSync(join(dir, 'board.net'), net, 'utf8')
  return dir
}
function conn(pcbNets) {
  return { tier: 'test', async invoke() { return { ok: true, result: JSON.stringify({ pcbNets, error: '' }) } } }
}

test('case-15a: 网表 ⊆ PCB → pass', async () => {
  const dir = project()
  try {
    const r = await netPcb.run({ cwd: dir, connector: conn(['GND', 'VCC', 'SIG', 'EXTRA']) })
    assert.equal(r.status, 'pass', JSON.stringify(r.findings))
    assert.match(r.summary, /网表 3 网络/)
    assert.ok(r.findings.some((f) => f.level === 'warn' && /EXTRA/.test(f.message)))
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-15b: 网表有、PCB 没有 → fail', async () => {
  const dir = project()
  try {
    const r = await netPcb.run({ cwd: dir, connector: conn(['GND', 'VCC']) })
    assert.equal(r.status, 'fail')
    assert.ok(r.findings.some((f) => /PCB 没有：SIG/.test(f.message)))
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-15c: 大小写差异不算问题', async () => {
  const dir = project()
  try {
    const r = await netPcb.run({ cwd: dir, connector: conn(['gnd', 'vcc', 'sig']) })
    assert.equal(r.status, 'pass')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-15d: 没有 PCB 网络可读 → skip', async () => {
  const dir = project()
  try {
    const r = await netPcb.run({ cwd: dir, connector: conn(null) })
    assert.equal(r.status, 'skip')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-15e: 没有 .net 文件 → skip', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'lceda-forge-case15-empty-'))
  try {
    const r = await netPcb.run({ cwd: dir, connector: conn(['GND']) })
    assert.equal(r.status, 'skip')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-15f: 没有连接器（离线）→ skip 而不是 error', async () => {
  const dir = project()
  try {
    const r = await netPcb.run({ cwd: dir })
    assert.equal(r.status, 'skip')
    assert.match(r.summary, /需要连接编辑器/)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})
