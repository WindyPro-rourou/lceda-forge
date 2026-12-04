/**
 * 测试案例 04：叠层与板框尺寸（纯文件解析，不需要打开 EDA）
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, copyFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import * as stackup from '../src/checks/stackup.js'
import { parseFile, summarizePcb } from '../src/format/epcb2.js'

const FIXTURE = fileURLToPath(new URL('../test-fixtures/sample.epcb2', import.meta.url))

/** 造一个 <tmp>/pcb/<name>.epcb2 的工程目录。 */
function makeProject(withPcb = true) {
  const dir = mkdtempSync(join(tmpdir(), 'lceda-forge-case04-'))
  if (withPcb) {
    mkdirSync(join(dir, 'pcb'), { recursive: true })
    copyFileSync(FIXTURE, join(dir, 'pcb', 'Sample.epcb2'))
  }
  return dir
}

test('case-04a: 解析 .epcb2 → 层数/板框尺寸正确', () => {
  const records = parseFile(FIXTURE)
  assert.ok(records.length >= 6)
  const info = summarizePcb(records)
  assert.equal(info.layerCount, 4)
  assert.deepEqual(info.layers.map((l) => l.id), [1, 2, 15, 16])
  assert.equal(info.widthMil, 3800)
  assert.equal(info.heightMil, 1950)
  assert.equal(info.widthMm, 96.52)
  assert.equal(info.heightMm, 49.53)
})

test('case-04b: 期望尺寸 96.5×49.5mm（容差 0.25）→ pass', async () => {
  const dir = makeProject()
  try {
    const r = await stackup.run({ cwd: dir, config: { expect: { sizeMm: [96.5, 49.5] } } })
    assert.equal(r.status, 'pass', JSON.stringify(r.findings))
    assert.match(r.summary, /4 层/)
    assert.match(r.summary, /96\.52×49\.53mm/)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-04c: 期望尺寸不符 → fail', async () => {
  const dir = makeProject()
  try {
    const r = await stackup.run({ cwd: dir, config: { expect: { sizeMm: [100, 50] } } })
    assert.equal(r.status, 'fail')
    assert.ok(r.findings.some((f) => /板宽/.test(f.message)))
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-04d: 没有 pcb/ 目录 → skip（原理图阶段不误报）', async () => {
  const dir = makeProject(false)
  try {
    const r = await stackup.run({ cwd: dir })
    assert.equal(r.status, 'skip')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-04e: 缺板框 → fail 并明确说「没有 layerId=11 的 POLY」', async () => {
  const dir = makeProject(false)
  mkdirSync(join(dir, 'pcb'), { recursive: true })
  const { writeFileSync } = await import('node:fs')
  writeFileSync(join(dir, 'pcb', 'NoOutline.epcb2'),
    '{"type":"LAYER","ticket":1,"id":"l1"}||{"layerId":1,"name":"TopLayer"}|\n', 'utf8')
  try {
    const r = await stackup.run({ cwd: dir })
    assert.equal(r.status, 'fail')
    assert.ok(r.findings.some((f) => /找不到板框/.test(f.message)))
  } finally { rmSync(dir, { recursive: true, force: true }) }
})
