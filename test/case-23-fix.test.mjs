/**
 * 测试案例 23：自动修复（fix）
 *
 * 关键设计：永不原地破坏（写到 .lceda-forge-fixed/）、先看后做（--dry-run）、
 * 只修能确定修对的（尺寸/电气问题只给建议）。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, readFileSync, rmSync, existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { fixDrillDedup, fixBomPnp, fixVersion, runFixes, renderExcellon, ADVISORY } from '../src/fix/index.js'
import { parseExcellon, coordSet } from '../src/format/excellon.js'
import { intraDuplicates } from '../src/checks/drill-dedup.js'
import * as bomPnp from '../src/checks/bom-pnp.js'

function project(files) {
  const dir = mkdtempSync(join(tmpdir(), 'lceda-forge-case23-'))
  for (const [name, content] of Object.entries(files)) writeFileSync(join(dir, name), content, 'utf8')
  return dir
}

const DRL = (holes, tool = '01') =>
  ['M48', 'METRIC,TZ', `T${tool}C0.300`, '%', 'G90', 'G05', `T${tool}`,
    ...holes.map(([x, y]) => `X${String(Math.round(x * 10000))}Y${String(Math.round(y * 10000))}`),
    'T0', 'M30'].join('\n') + '\n'

test('case-23a: 跨文件 + 文件内重复 → 合并后零重复', () => {
  const dir = project({
    'A.DRL': DRL([[1, 1], [2, 2], [3, 3], [3, 3]]), // 文件内 1 个重复
    'B.DRL': DRL([[1, 1], [2, 2]]),                   // 跨文件 2 个重复
  })
  try {
    const r = fixDrillDedup({ dir, outDir: join(dir, 'out'), dryRun: false })
    assert.equal(r.applied, true)
    assert.equal(r.output.length, 1)
    const ex = parseExcellon(readFileSync(r.output[0], 'utf8'))
    assert.equal(ex.holes.length, coordSet(ex.holes).size, '合并后不应有重复坐标')
    assert.equal(intraDuplicates(ex.holes).length, 0)
    assert.equal(ex.holes.length, 3) // (1,1) (2,2) (3,3)
    assert.match(r.changes.join('\n'), /内部重复 1 个/)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-23b: dry-run 不落盘', () => {
  const dir = project({ 'A.DRL': DRL([[1, 1]]), 'B.DRL': DRL([[1, 1]]) })
  try {
    const r = fixDrillDedup({ dir, outDir: join(dir, 'out'), dryRun: true })
    assert.equal(r.applied, true)
    assert.equal(r.output.length, 0)
    assert.equal(existsSync(join(dir, 'out')), false)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-23c: 无重复时不动手', () => {
  const dir = project({ 'A.DRL': DRL([[1, 1]]), 'B.DRL': DRL([[5, 5]]) })
  try {
    const r = fixDrillDedup({ dir, outDir: join(dir, 'out'), dryRun: false })
    assert.equal(r.applied, false)
    assert.match(r.skipped[0], /没有发现重复/)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-23d: renderExcellon 产出的文件能被自己的解析器读回', () => {
  const ex = { tools: { '01': 0.3, '02': 0.8 }, holes: [{ x: 1.5, y: 2.25, tool: '01' }, { x: 3, y: 4, tool: '02' }] }
  const text = renderExcellon(ex)
  const back = parseExcellon(text)
  assert.equal(back.holes.length, 2)
  assert.equal(back.holes[0].x, 1.5)
  assert.equal(back.holes[1].tool, '02')
})

const BOM_CSV = 'No.,Quantity,Designator,Manufacturer Part,Supplier Part\n1,1,R1,0603WAF1001T5E,C21190\n2,1,R2,0603WAF1002T5E,C21190\n'
const PNP_CSV = 'Designator,Device,Footprint,Mid X,Mid Y\nR1,0603WAF1001T5E,R0603,1,2\nR2,0805W8F3400T5E,R0603,3,4\n'

test('case-23e: PnP Device 与 BOM 不一致 → 以 BOM 为准改写', () => {
  const dir = project({ 'BOM.csv': BOM_CSV, 'Pick_Place.csv': PNP_CSV })
  try {
    const r = fixBomPnp({ dir, outDir: join(dir, 'out'), dryRun: false })
    assert.equal(r.applied, true)
    assert.equal(r.fixCount, 1)
    assert.match(r.changes[0], /R2.*0805W8F3400T5E.*0603WAF1002T5E/)
    const fixed = readFileSync(r.output[0], 'utf8')
    assert.match(fixed, /R2,0603WAF1002T5E/)
    // 原文件不动
    assert.match(readFileSync(join(dir, 'Pick_Place.csv'), 'utf8'), /R2,0805W8F3400T5E/)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-23f: 修好的 PnP 能过检查（闭环）', async () => {
  const dir = project({ 'BOM.csv': BOM_CSV, 'Pick_Place.csv': PNP_CSV })
  try {
    const before = await bomPnp.run({ cwd: dir })
    assert.equal(before.status, 'fail')
    const r = fixBomPnp({ dir, outDir: join(dir, 'out'), dryRun: false })
    const fixedDir = join(dir, 'out')
    writeFileSync(join(fixedDir, 'BOM.csv'), BOM_CSV, 'utf8')
    const after = await bomPnp.run({ cwd: fixedDir })
    assert.equal(after.status, 'pass', JSON.stringify(after.findings))
    assert.ok(r.output.length > 0)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-23g: 一致时不动手', () => {
  const dir = project({ 'BOM.csv': BOM_CSV, 'Pick_Place.csv': 'Designator,Device\nR1,0603WAF1001T5E\nR2,0603WAF1002T5E\n' })
  try {
    const r = fixBomPnp({ dir, outDir: join(dir, 'out'), dryRun: false })
    assert.equal(r.applied, false)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-23h: 同大小源文件 → 归档重复的那份', () => {
  const a = 'A'.repeat(1000)
  const b = 'B'.repeat(1000)
  const dir = project({ 'X.epcb2': a, 'Y.epcb2': b })
  try {
    const r = fixVersion({ dir, outDir: join(dir, 'out'), dryRun: false, keep: 'newest' })
    assert.equal(r.applied, true)
    assert.equal(r.output.length, 1)
    assert.ok(existsSync(r.output[0]))
    // 原文件都还在（只复制，不删）
    assert.ok(existsSync(join(dir, 'X.epcb2')))
    assert.ok(existsSync(join(dir, 'Y.epcb2')))
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-23i: runFixes 汇总 + only 过滤', () => {
  const dir = project({ 'A.DRL': DRL([[1, 1]]), 'B.DRL': DRL([[1, 1]]) })
  try {
    const all = runFixes({ dir, outDir: join(dir, 'out'), dryRun: true })
    assert.equal(all.length, 3)
    const only = runFixes({ dir, outDir: join(dir, 'out'), dryRun: true, only: ['drill-dedup'] })
    assert.equal(only.length, 1)
    assert.equal(only[0].id, 'drill-dedup')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-23j: ADVISORY 覆盖不能自动修的项', () => {
  for (const id of ['gerber-geom', 'erc', 'courtyard', 'connectivity', 'net-pcb', 'dfm']) {
    assert.ok(typeof ADVISORY[id] === 'string' && ADVISORY[id].length > 0, `应给出 ${id} 的建议`)
  }
})
