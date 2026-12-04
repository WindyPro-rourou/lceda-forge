/**
 * 测试案例 20：过孔 DFM + 交付版本唯一性
 *
 * 真实依据：
 *  - 过孔：真实 4 层板 111 个过孔，hole 12mil / 外径 24mil（环宽 6mil）
 *  - 版本冲突：交付目录里两个 .epcb2 **同大小不同 SHA256**（人工审计发现）
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import * as viaDfm from '../src/checks/via-dfm.js'
import * as version from '../src/checks/version.js'

const HEAD = '{"type":"DOCHEAD","ticket":0}||{"docType":"PCB","uuid":"p1"}|\n'
const via = (hole, dia, net = 'GND') =>
  `{"type":"VIA","ticket":1,"id":"v${hole}${dia}"}||{"netName":"${net}","centerX":100,"centerY":100,"holeDiameter":${hole},"viaDiameter":${dia}}|\n`
const pad = (num, w, plated = false) =>
  `{"type":"PAD","ticket":2,"id":"p${num}"}||{"num":"${num}","layerId":12,"centerX":50,"centerY":50,"hole":{"holeType":"ROUND","width":${w},"height":${w}},"plated":${plated}}|\n`

function project(files) {
  const dir = mkdtempSync(join(tmpdir(), 'lceda-forge-case20-'))
  for (const [name, content] of Object.entries(files)) writeFileSync(join(dir, name), content, 'utf8')
  return dir
}

test('case-20a: 12/24mil 过孔 → pass（孔 0.305mm / 环宽 0.152mm）', async () => {
  const dir = project({ 'b.epcb2': HEAD + via(12, 24) + via(12, 24, 'VCC') })
  try {
    const r = await viaDfm.run({ cwd: dir })
    assert.equal(r.status, 'pass', JSON.stringify(r.findings))
    assert.equal(r.evidence.viaCount, 2)
    assert.equal(r.evidence.minHoleMm, 0.305)
    assert.equal(r.evidence.minAnnularRingMm, 0.152)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-20b: 孔太小（6mil=0.152mm）→ fail', async () => {
  const dir = project({ 'b.epcb2': HEAD + via(6, 24) })
  try {
    const r = await viaDfm.run({ cwd: dir })
    assert.equal(r.status, 'fail')
    assert.ok(r.findings.some((f) => /过孔钻孔 0\.152mm/.test(f.message)))
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-20c: 环宽太小（孔 20 / 外径 24 → 环宽 2mil）→ fail', async () => {
  const dir = project({ 'b.epcb2': HEAD + via(20, 24) })
  try {
    const r = await viaDfm.run({ cwd: dir })
    assert.equal(r.status, 'fail')
    assert.ok(r.findings.some((f) => /环宽/.test(f.message)))
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-20d: 非金属化安装孔 → info 提示核对间距', async () => {
  const dir = project({ 'b.epcb2': HEAD + pad('MH1', 126) })
  try {
    const r = await viaDfm.run({ cwd: dir })
    assert.equal(r.status, 'pass')
    assert.ok(r.findings.some((f) => f.level === 'info' && /非金属化孔/.test(f.message)))
    assert.equal(r.evidence.holes[0].widthMm, 3.2)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-20e: 没有 .epcb2 → skip', async () => {
  const dir = project({ 'readme.txt': 'x' })
  try {
    const r = await viaDfm.run({ cwd: dir })
    assert.equal(r.status, 'skip')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-20f: 两个 .epcb2 同大小不同内容 → fail（版本冲突，阻断）', async () => {
  const a = HEAD + via(12, 24) + '{"type":"META","ticket":9,"id":"META"}||{"title":"A"}|\n'
  const b = HEAD + via(12, 24) + '{"type":"META","ticket":9,"id":"META"}||{"title":"B"}|\n'
  // 让两者字节数相同但内容不同
  const pad2 = 'x'.repeat(a.length - b.length)
  const dir = project({ 'A.epcb2': a, 'B.epcb2': b + pad2 })
  try {
    const r = await version.run({ cwd: dir })
    // **评审 HIGH-3**：降为 warn 后 status 恒为 pass，连「必须只留一份」的阻断力都丢了。
    // 真实事故（WORDO 两份 4083561/4083592B 的 .epcb2）正是靠这个检查发现的 ——
    // 交付目录里两份**内容不同**的源工程是真实事故，必须阻断。
    assert.equal(r.status, 'fail', `同大小不同内容应阻断：${r.status} ${JSON.stringify(r.findings)}`)
    assert.ok(r.findings.some((f) => f.level === 'error' && /SHA256 不同/.test(f.message)))
    // 精确字节比较：消息里应是字节数而非 KB
    assert.ok(r.findings.some((f) => /字节/.test(f.message)), `应报精确字节数：${JSON.stringify(r.findings)}`)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-20f2: 大小差 31 字节不被说成「大小相同」（评审指出的分桶 bug）', async () => {
  const dir = project({ 'A.epcb2': 'x'.repeat(4083561 % 4096), 'B.epcb2': 'y'.repeat(4083592 % 4096) })
  try {
    const r = await version.run({ cwd: dir })
    // 旧实现 round(size/1024) 分桶会把差 31 字节的两份说成「大小相同」
    const sameSize = r.findings.find((f) => /大小完全相同/.test(f.message))
    assert.equal(sameSize, undefined, `大小不同不应报「大小完全相同」：${JSON.stringify(r.findings)}`)
    // 但「有多份源工程」这条必须有
    assert.ok(r.findings.some((f) => /有 2 个源工程文件/.test(f.message)), JSON.stringify(r.findings))
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-20f3: 分组提示与「多份源工程」提示同时给（M2 修复）', async () => {
  const a = HEAD + via(12, 24) + '{"type":"META","ticket":9,"id":"META"}||{"title":"A"}|\n'
  const b = HEAD + via(12, 24) + '{"type":"META","ticket":9,"id":"META"}||{"title":"B"}|\n'
  const pad2 = 'x'.repeat(a.length - b.length)
  const dir = project({ 'A.epcb2': a, 'B.epcb2': b + pad2, 'C.epcb2': 'z'.repeat(3000) })
  try {
    const r = await version.run({ cwd: dir })
    // 旧实现用 `if (findings.length === 0)` 全局判断 → A/B 那组产生 finding 后，
    // 「请声明哪个是最终版」这条就被跳过了
    assert.ok(r.findings.some((f) => /SHA256 不同/.test(f.message)), 'A/B 同大小不同内容应报')
    assert.ok(r.findings.some((f) => /有 3 个源工程文件/.test(f.message)), `应同时报「多份源工程」：${JSON.stringify(r.findings)}`)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-20g: 单个源文件 → pass', async () => {
  const dir = project({ 'A.epcb2': HEAD + via(12, 24) })
  try {
    const r = await version.run({ cwd: dir })
    assert.equal(r.status, 'pass')
    assert.equal(r.findings.length, 0)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-20h: 空目录 → skip', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'lceda-forge-case20-empty-'))
  try {
    const r = await version.run({ cwd: dir })
    assert.equal(r.status, 'skip')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})
