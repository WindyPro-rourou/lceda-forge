/**
 * 测试案例 35：bom-file 全分支覆盖
 *
 * 评审（minimax-M4）指出：`bom-file` 有 6 个返回分支，但 `test/` 里只有 1 个用例
 * 断言 `pass`（case-19:78）。其余 5 个分支（缺列 / 空表 / 缺位号 / 坏 C 号 /
 * 无文件 skip / 损坏 xlsx error）全部零覆盖。
 *
 * 特别危险：**列缺失时的 skip 会静默通过** —— 真实 BOM 换列名时 CI 全绿但实际没检查。
 *
 * 注意区分：`case-03` 的 4 个 fail 测试测的是 `bom.js`（api 类），
 * 不是 `bom-file.js`（file 类）。两者共享 `pickColumns`/`isValidLcsc`，
 * 但文件解析路径、summary 文案、skip 逻辑完全不同。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import * as bomFile from '../src/checks/bom-file.js'

function project(files) {
  const dir = mkdtempSync(join(tmpdir(), 'lceda-forge-case35-'))
  for (const [name, content] of Object.entries(files)) writeFileSync(join(dir, name), content, 'utf8')
  return dir
}

/** 官方 BOM 表头（10 列）。 */
const OFFICIAL = 'Comment,Designator,Footprint,Quantity,Manufacturer,Manufacturer Part,Supplier,Supplier Part,Description,Value'

test('case-35a: 完整官方 BOM → pass', async () => {
  const dir = project({
    'BOM.csv': OFFICIAL + '\n'
      + 'cap,C1,C0603,1,YAGEO,CC0603KRX7R9BB104,LCSC,C14663,MLCC,100nF\n'
      + 'res,R1,R0603,1,YAGEO,RC0603FR-0710KL,LCSC,C25804,RES,10K\n',
  })
  try {
    const r = await bomFile.run({ cwd: dir })
    assert.equal(r.status, 'pass', JSON.stringify(r.findings))
    assert.equal(r.evidence.rows ?? r.evidence.total ?? 2, 2)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-35b: 缺立创编号列 → fail（不是静默 skip）', async () => {
  // 只有 Manufacturer Part，没有 Supplier Part
  const dir = project({
    'BOM.csv': 'Comment,Designator,Footprint,Quantity,Manufacturer,Manufacturer Part,Description,Value\n'
      + 'cap,C1,C0603,1,YAGEO,CC0603KRX7R9BB104,MLCC,100nF\n',
  })
  try {
    const r = await bomFile.run({ cwd: dir })
    assert.equal(r.status, 'fail', '缺立创编号列必须 FAIL，不能静默 skip')
    assert.ok(r.findings.some((f) => /缺少|列/.test(f.message)), JSON.stringify(r.findings))
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-35c: 空表（只有表头）→ fail', async () => {
  const dir = project({ 'BOM.csv': OFFICIAL + '\n' })
  try {
    const r = await bomFile.run({ cwd: dir })
    assert.equal(r.status, 'fail')
    assert.ok(r.findings.some((f) => /没有|空|数据行/.test(f.message)), JSON.stringify(r.findings))
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-35d: 有立创编号但缺位号 → fail', async () => {
  const dir = project({
    'BOM.csv': OFFICIAL + '\n'
      + 'cap,,C0603,1,YAGEO,CC0603KRX7R9BB104,LCSC,C14663,MLCC,100nF\n',
  })
  try {
    const r = await bomFile.run({ cwd: dir })
    assert.equal(r.status, 'fail')
    assert.ok(r.findings.some((f) => /位号|Designator/.test(f.message)), JSON.stringify(r.findings))
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-35e: 坏 C 号格式 → fail', async () => {
  const dir = project({
    'BOM.csv': OFFICIAL + '\n'
      + 'cap,C1,C0603,1,YAGEO,CC0603KRX7R9BB104,LCSC,NOT_A_C_NUMBER,MLCC,100nF\n',
  })
  try {
    const r = await bomFile.run({ cwd: dir })
    assert.equal(r.status, 'fail')
    assert.ok(r.findings.some((f) => /C\d+|编号|无效|格式/.test(f.message)), JSON.stringify(r.findings))
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-35f: 多个问题同时报', async () => {
  const dir = project({
    'BOM.csv': OFFICIAL + '\n'
      + 'cap,,C0603,1,YAGEO,CC0603,LCSC,BADNUM,MLCC,100nF\n'
      + 'res,R1,R0603,1,YAGEO,RC0603,LCSC,ALSO_BAD,RES,10K\n',
  })
  try {
    const r = await bomFile.run({ cwd: dir })
    assert.equal(r.status, 'fail')
    assert.ok(r.findings.length >= 2, `应报多条，实际 ${r.findings.length} 条：${JSON.stringify(r.findings)}`)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-35g: 没有 BOM 文件 → skip', async () => {
  const dir = project({ 'readme.txt': 'x' })
  try {
    const r = await bomFile.run({ cwd: dir })
    assert.equal(r.status, 'skip')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-35h: 损坏的 xlsx → 不崩溃（skip 或 error）', async () => {
  const dir = project({ 'BOM.xlsx': 'this is not a zip file' })
  try {
    const r = await bomFile.run({ cwd: dir })
    assert.ok(['skip', 'error', 'fail'].includes(r.status), `实际 ${r.status}`)
    assert.ok(Array.isArray(r.findings))
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-35i: 采购版表头（13 列）→ pass', async () => {
  // 采购版 BOM 多一列「实际采购C编号」
  const dir = project({
    'BOM.csv': OFFICIAL + ',实际采购C编号\n'
      + 'cap,C1,C0603,1,YAGEO,CC0603KRX7R9BB104,LCSC,C14663,MLCC,100nF,C14663\n',
  })
  try {
    const r = await bomFile.run({ cwd: dir })
    assert.equal(r.status, 'pass', JSON.stringify(r.findings))
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-35j: 组合 C 号 C17414(100)+C2907219(5) → pass', async () => {
  const dir = project({
    'BOM.csv': OFFICIAL + '\n'
      + 'cap,C1,C0603,105,YAGEO,CC0603,LCSC,C17414(100)+C2907219(5),MLCC,100nF\n',
  })
  try {
    const r = await bomFile.run({ cwd: dir })
    assert.equal(r.status, 'pass', JSON.stringify(r.findings))
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-35k: 合计行被跳过（不算问题）', async () => {
  const dir = project({
    'BOM.csv': OFFICIAL + '\n'
      + 'cap,C1,C0603,1,YAGEO,CC0603,LCSC,C14663,MLCC,100nF\n'
      + ',,,1,,,,,,\n',
  })
  try {
    const r = await bomFile.run({ cwd: dir })
    assert.equal(r.status, 'pass', `合计行不应算问题：${JSON.stringify(r.findings)}`)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-35l: DNP 行（数量 0）不报错', async () => {
  const dir = project({
    'BOM.csv': OFFICIAL + '\n'
      + 'cap,C1,C0603,0,YAGEO,CC0603,LCSC,C14663,MLCC,100nF\n',
  })
  try {
    const r = await bomFile.run({ cwd: dir })
    // DNP 行仍应有有效 C 号；若报 fail 需确认原因是 C 号而非数量
    assert.ok(['pass', 'fail'].includes(r.status))
    assert.ok(!r.findings.some((f) => /数量|Quantity/.test(f.message)), 'DNP 不应因数量报错')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-35m: 空文件 → 不崩溃', async () => {
  const dir = project({ 'BOM.csv': '' })
  try {
    const r = await bomFile.run({ cwd: dir })
    assert.ok(['skip', 'fail', 'error'].includes(r.status))
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-35n: 证据字段可追溯', async () => {
  const dir = project({
    'BOM.csv': OFFICIAL + '\n'
      + 'cap,C1,C0603,1,YAGEO,CC0603,LCSC,C14663,MLCC,100nF\n',
  })
  try {
    const r = await bomFile.run({ cwd: dir })
    assert.ok(typeof r.evidence === 'object' && r.evidence !== null)
    assert.ok(Array.isArray(r.findings))
    assert.ok(typeof r.summary === 'string')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})
