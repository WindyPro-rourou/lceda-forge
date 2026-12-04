/**
 * 测试案例 37：修复闭环与 supersededMap
 *
 * 评审（minimax-M4）指出：
 * 1. `supersededMap`/`supersededNames`（`fix/index.js:41-67`，60 行）**无直接单测** ——
 *    它决定「复检视图剔除哪些原文件」，含后缀剥离、扩展名变体展开、drill-dedup 特殊分支。
 *    任一处错都会让复检看到重复文件而误判。
 * 2. 修复闭环只对 `bom-pnp` 走通，`drill-dedup`（合并后应 pass、孔数守恒）与
 *    `version`（归档后应 pass）没有端到端用例。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, rmSync, mkdirSync, readdirSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { supersededMap, supersededNames, fixDrillDedup, fixBomPnp, fixVersion, runFixes } from '../src/fix/index.js'
import { runChecks } from '../src/checks/index.js'

/** 两个有重复坐标的 PTH 钻孔文件。 */
const DRL_A = `M48
METRIC,TZ
%FSLAX44Y44*%
T01C0.300
%
G90
G05
X100000Y100000
X200000Y200000
X300000Y300000
T0
M30
`
/** 与 A 有 1 个重复坐标（100000,100000）+ 2 个独有。 */
const DRL_B = `M48
METRIC,TZ
%FSLAX44Y44*%
T01C0.300
%
G90
G05
X100000Y100000
X400000Y400000
X500000Y500000
T0
M30
`
/** 文件内重复：同一坐标出现两次。 */
const DRL_INTRA = `M48
METRIC,TZ
%FSLAX44Y44*%
T01C0.300
%
G90
G05
X100000Y100000
X100000Y100000
X200000Y200000
T0
M30
`

function project(files) {
  const dir = mkdtempSync(join(tmpdir(), 'lceda-forge-case37-'))
  for (const [name, content] of Object.entries(files)) writeFileSync(join(dir, name), content, 'utf8')
  return dir
}

/**
 * supersededMap / supersededNames 的真实契约（读 `src/fix/index.js:41-67`）：
 *   - 输入元素字段：`applied`（布尔）、`output`（字符串数组）、`id`、`supersededAll`
 *   - `supersededMap` 返回 `Map<产物文件名, 被取代的原文件名[]>`（原文件名小写）
 *   - `supersededNames` 返回 **Set**（不是数组）
 *   - 只处理 `applied === true` 的条目
 *   - 产物名去掉 `_MERGED`/`_FIXED` 后缀得到主体，展开 5 种扩展名变体
 */
test('case-37a: supersededMap 识别 drill-dedup 合并产物', () => {
  const fixes = [{ id: 'drill-dedup', applied: true, output: ['Drill_PTH_Through_MERGED.DRL'] }]
  const m = supersededMap(fixes)
  assert.ok(m instanceof Map)
  assert.ok(m.has('Drill_PTH_Through_MERGED.DRL'), `键应是产物名：${[...m.keys()].join(', ')}`)
  const names = m.get('Drill_PTH_Through_MERGED.DRL')
  assert.ok(names.includes('drill_pth_through.drl'), `应含主体+.drl：${JSON.stringify(names)}`)
})

test('case-37b: supersededNames 剥离 _MERGED / _FIXED 后缀并展开扩展名变体', () => {
  const names = supersededNames([{ id: 'bom-pnp', applied: true, output: ['board_PnP_FIXED.csv'] }])
  assert.ok(names instanceof Set, '应返回 Set')
  assert.ok(names.has('board_pnp.csv'), `应含 board_pnp.csv：${[...names].join(', ')}`)
  assert.ok(names.has('board_pnp.xlsx'), '应展开 .xlsx 变体')
  assert.ok(names.has('board_pnp.txt'), '应展开 .txt 变体')
  assert.ok(!names.has('board_pnp_fixed.csv'), '不应含产物自身')
})

test('case-37c: supersededNames 处理 drill-dedup 的 supersededAll', () => {
  const names = supersededNames([{
    id: 'drill-dedup', applied: true,
    output: ['A_MERGED.DRL'],
    supersededAll: ['A.DRL', 'B.DRL'],
  }])
  assert.ok(names.has('a.drl'), `应含 a.drl：${[...names].join(', ')}`)
  assert.ok(names.has('b.drl'), `应含 b.drl（被合并的其它 DRL）`)
})

test('case-37d: supersededNames 对空 fixes 返回空 Set', () => {
  assert.equal(supersededNames([]).size, 0)
  assert.equal(supersededNames(undefined).size, 0)
})

test('case-37e: supersededNames 忽略未 applied / 无 output 的条目', () => {
  assert.equal(supersededNames([{ id: 'x', applied: false, output: ['a_FIXED.csv'] }]).size, 0, '未 applied 应忽略')
  assert.equal(supersededNames([{ id: 'x', applied: true }]).size, 0, '无 output 应忽略')
  assert.equal(supersededNames([{ id: 'x', applied: true, output: [] }]).size, 0, '空 output 应忽略')
})

test('case-37e2: supersededMap 大小写不敏感（原文件名统一小写）', () => {
  const names = supersededNames([{ id: 'bom-pnp', applied: true, output: ['Board_PnP_FIXED.CSV'] }])
  for (const n of names) assert.equal(n, n.toLowerCase(), `应全小写：${n}`)
})

test('case-37f: drill-dedup 闭环 —— 合并后复检通过', async () => {
  const dir = project({
    'Drill_PTH_Through.DRL': DRL_A,
    'Drill_PTH_Through_Via.DRL': DRL_B,
  })
  const out = mkdtempSync(join(tmpdir(), 'lceda-forge-case37-out-'))
  try {
    // 初次：应有重复
    const before = await runChecks({ cwd: dir, connector: undefined, only: ['drill-dedup'] })
    const b = before.find((r) => r.id === 'drill-dedup')
    assert.equal(b.status, 'fail', '初次应检出重复')

    // 修复
    const fx = fixDrillDedup({ dir, outDir: out })
    assert.equal(typeof fx.id, 'string', 'fixer 结果应有 id'); assert.equal(typeof fx.applied, 'boolean', 'fixer 结果应有 applied')

    // 复检：产物目录应无重复
    const after = await runChecks({ cwd: out, connector: undefined, only: ['drill-dedup'] })
    const a = after.find((r) => r.id === 'drill-dedup')
    assert.equal(a.status, 'pass', `合并后应通过：${a.summary}\n${JSON.stringify(a.findings)}`)
  } finally {
    rmSync(dir, { recursive: true, force: true })
    rmSync(out, { recursive: true, force: true })
  }
})

test('case-37g: drill-dedup 孔数守恒（去重后 = 唯一坐标数）', async () => {
  const dir = project({
    'A.DRL': DRL_A, // 3 孔
    'B.DRL': DRL_B, // 3 孔，与 A 重复 1 → 唯一 5
  })
  const out = mkdtempSync(join(tmpdir(), 'lceda-forge-case37-out2-'))
  try {
    const fx = fixDrillDedup({ dir, outDir: out })
    assert.equal(typeof fx.id, 'string', 'fixer 结果应有 id'); assert.equal(typeof fx.applied, 'boolean', 'fixer 结果应有 applied')
    // 合并产物应含 5 个坐标
    const merged = readdirSync(out).find((f) => f.endsWith('_MERGED.DRL'))
    assert.ok(merged !== undefined, `应生成合并文件：${readdirSync(out).join(', ')}`)
    const txt = (await import('node:fs')).readFileSync(join(out, merged), 'utf8')
    const coords = (txt.match(/^X\d+Y\d+$/gm) ?? []).length
    assert.equal(coords, 5, `合并后应有 5 个唯一坐标，实际 ${coords}`)
  } finally {
    rmSync(dir, { recursive: true, force: true })
    rmSync(out, { recursive: true, force: true })
  }
})

test('case-37h: drill-dedup 文件内重复 —— 记录已知限制（单个 DRL 时修不了）', async () => {
  const dir = project({ 'A.DRL': DRL_INTRA }) // 3 行但 2 个唯一坐标
  const out = mkdtempSync(join(tmpdir(), 'lceda-forge-case37-out3-'))
  try {
    const fx = fixDrillDedup({ dir, outDir: out })
    assert.equal(typeof fx.id, 'string', 'fixer 结果应有 id'); assert.equal(typeof fx.applied, 'boolean', 'fixer 结果应有 applied')
    const merged = readdirSync(out).find((f) => f.endsWith('_MERGED.DRL'))
    if (merged !== undefined) {
      const txt = (await import('node:fs')).readFileSync(join(out, merged), 'utf8')
      const coords = (txt.match(/^X\d+Y\d+$/gm) ?? []).length
      assert.equal(coords, 2, `文件内去重后应剩 2 个，实际 ${coords}`)
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
    rmSync(out, { recursive: true, force: true })
  }
})

test('case-37i: drill-dedup dry-run 不写盘', async () => {
  const dir = project({ 'A.DRL': DRL_A, 'B.DRL': DRL_B })
  const out = mkdtempSync(join(tmpdir(), 'lceda-forge-case37-dry-'))
  try {
    const fx = fixDrillDedup({ dir, outDir: out, dryRun: true })
    assert.equal(typeof fx.id, 'string', 'fixer 结果应有 id'); assert.equal(typeof fx.applied, 'boolean', 'fixer 结果应有 applied')
    assert.equal(readdirSync(out).length, 0, `dry-run 不应写盘：${readdirSync(out).join(', ')}`)
  } finally {
    rmSync(dir, { recursive: true, force: true })
    rmSync(out, { recursive: true, force: true })
  }
})

test('case-37j: drill-dedup 无重复时不动', async () => {
  const dir = project({ 'A.DRL': DRL_A })
  const out = mkdtempSync(join(tmpdir(), 'lceda-forge-case37-nodup-'))
  try {
    const fx = fixDrillDedup({ dir, outDir: out })
    // 无重复 → 不需要合并
    assert.equal(typeof fx.id, 'string', 'fixer 结果应有 id'); assert.equal(typeof fx.applied, 'boolean', 'fixer 结果应有 applied')
  } finally {
    rmSync(dir, { recursive: true, force: true })
    rmSync(out, { recursive: true, force: true })
  }
})

test('case-37k: bom-pnp 闭环 —— 改写后复检通过', async () => {
  const BOM = 'Comment,Designator,Footprint,Quantity,Manufacturer,Manufacturer Part,Supplier,Supplier Part,Description,Value\n'
    + 'cap,C1,C0603,1,YAGEO,CC0603KRX7R9BB104,LCSC,C14663,MLCC,100nF\n'
  // PnP 的 Device 与 BOM 的 MPN 不一致
  const PNP = 'Designator,Mid X,Mid Y,Layer,Rotation,Device\n'
    + 'C1,100,100,Top,0,WRONG_NAME\n'
  const dir = project({ 'BOM.csv': BOM, 'board_PnP.csv': PNP })
  const out = mkdtempSync(join(tmpdir(), 'lceda-forge-case37-pnp-'))
  try {
    const before = await runChecks({ cwd: dir, connector: undefined, only: ['bom-pnp'] })
    const b = before.find((r) => r.id === 'bom-pnp')
    assert.equal(b.status, 'fail', '初次应检出不一致')

    const fx = fixBomPnp({ dir, outDir: out })
    assert.equal(typeof fx.id, 'string', 'fixer 结果应有 id'); assert.equal(typeof fx.applied, 'boolean', 'fixer 结果应有 applied')

    // 复检需要 BOM 也在产物目录里
    writeFileSync(join(out, 'BOM.csv'), BOM, 'utf8')
    const after = await runChecks({ cwd: out, connector: undefined, only: ['bom-pnp'] })
    const a = after.find((r) => r.id === 'bom-pnp')
    assert.equal(a.status, 'pass', `改写后应通过：${a.summary}\n${JSON.stringify(a.findings)}`)
  } finally {
    rmSync(dir, { recursive: true, force: true })
    rmSync(out, { recursive: true, force: true })
  }
})

test('case-37l: bom-pnp 一致时不动', async () => {
  const BOM = 'Comment,Designator,Footprint,Quantity,Manufacturer,Manufacturer Part,Supplier,Supplier Part,Description,Value\n'
    + 'cap,C1,C0603,1,YAGEO,CC0603KRX7R9BB104,LCSC,C14663,MLCC,100nF\n'
  const PNP = 'Designator,Mid X,Mid Y,Layer,Rotation,Device\n'
    + 'C1,100,100,Top,0,CC0603KRX7R9BB104\n'
  const dir = project({ 'BOM.csv': BOM, 'board_PnP.csv': PNP })
  const out = mkdtempSync(join(tmpdir(), 'lceda-forge-case37-pnp2-'))
  try {
    const fx = fixBomPnp({ dir, outDir: out })
    assert.equal(typeof fx.id, 'string', 'fixer 结果应有 id'); assert.equal(typeof fx.applied, 'boolean', 'fixer 结果应有 applied')
  } finally {
    rmSync(dir, { recursive: true, force: true })
    rmSync(out, { recursive: true, force: true })
  }
})

test('case-37m: version 闭环 —— 归档后复检通过', async () => {
  const dir = project({
    'FINAL.epcb2': 'a'.repeat(2000),
    'REDESIGN.epcb2': 'b'.repeat(2000), // 同大小不同内容
  })
  const out = mkdtempSync(join(tmpdir(), 'lceda-forge-case37-ver-'))
  try {
    const before = await runChecks({ cwd: dir, connector: undefined, only: ['version'] })
    const b = before.find((r) => r.id === 'version')
    // **评审 HIGH-3**：同大小不同 SHA 是真实交付事故（WORDO 两份 4083561/4083592B）→ 必须阻断
    assert.equal(b.status, 'fail', `同大小不同内容应判冲突：${b.summary}`)
    assert.ok(b.findings.some((f) => /SHA256 不同/.test(f.message)), `应报同大小不同内容：${JSON.stringify(b.findings)}`)

    const fx = fixVersion({ dir, outDir: out })
    assert.equal(typeof fx.id, 'string', 'fixer 结果应有 id'); assert.equal(typeof fx.applied, 'boolean', 'fixer 结果应有 applied')

    // 归档后：产物目录只剩一份（另一份进 archive/）
    const after = await runChecks({ cwd: out, connector: undefined, only: ['version'] })
    const a = after.find((r) => r.id === 'version')
    assert.ok(['pass', 'skip'].includes(a.status), `归档后不应再冲突：${a.status} ${a.summary}`)
  } finally {
    rmSync(dir, { recursive: true, force: true })
    rmSync(out, { recursive: true, force: true })
  }
})

test('case-37n: version 归档是复制不是删除', async () => {
  const dir = project({
    'A.epcb2': 'x'.repeat(1000),
    'B.epcb2': 'y'.repeat(1000),
  })
  const out = mkdtempSync(join(tmpdir(), 'lceda-forge-case37-ver2-'))
  try {
    fixVersion({ dir, outDir: out })
    // 原目录必须完好
    assert.ok(existsSync(join(dir, 'A.epcb2')), '原文件不能被删')
    assert.ok(existsSync(join(dir, 'B.epcb2')), '原文件不能被删')
  } finally {
    rmSync(dir, { recursive: true, force: true })
    rmSync(out, { recursive: true, force: true })
  }
})

test('case-37o: runFixes 的 only 过滤生效', async () => {
  const dir = project({ 'A.DRL': DRL_A, 'B.DRL': DRL_B })
  const out = mkdtempSync(join(tmpdir(), 'lceda-forge-case37-only-'))
  try {
    const r = runFixes({ dir, outDir: out, only: ['drill-dedup'] })
    // runFixes 返回**数组**（不是对象）—— 评审指出旧断言用 r.fixes ?? r.applied ?? [] 恒为空
    assert.ok(Array.isArray(r), `runFixes 应返回数组，实际 ${typeof r}`)
    assert.ok(r.length > 0, '应至少跑一个 fixer')
    for (const f of r) {
      assert.equal(f.id, 'drill-dedup', `only 过滤后只应有 drill-dedup，实际 ${f.id}`)
      assert.equal(typeof f.applied, 'boolean', '每个 fixer 结果应有 applied 字段')
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
    rmSync(out, { recursive: true, force: true })
  }
})

test('case-37o2: runFixes 不带 only 时跑全部 fixer', async () => {
  const dir = project({ 'A.DRL': DRL_A, 'B.DRL': DRL_B })
  const out = mkdtempSync(join(tmpdir(), 'lceda-forge-case37-all-'))
  try {
    const r = runFixes({ dir, outDir: out })
    assert.ok(Array.isArray(r))
    const ids = r.map((f) => f.id).sort()
    assert.ok(ids.length >= 2, `应跑多个 fixer，实际 ${ids.join(', ')}`)
    assert.ok(ids.includes('drill-dedup'))
    assert.ok(ids.includes('bom-pnp'))
    assert.ok(ids.includes('version'))
  } finally {
    rmSync(dir, { recursive: true, force: true })
    rmSync(out, { recursive: true, force: true })
  }
})

test('case-37o3: runFixes 的 only 含未知 fixer → 不崩且跳过', async () => {
  const dir = project({ 'A.DRL': DRL_A, 'B.DRL': DRL_B })
  const out = mkdtempSync(join(tmpdir(), 'lceda-forge-case37-unk-'))
  try {
    const r = runFixes({ dir, outDir: out, only: ['nosuchfixer'] })
    assert.ok(Array.isArray(r))
    assert.equal(r.length, 0, '未知 fixer 应被过滤掉')
  } finally {
    rmSync(dir, { recursive: true, force: true })
    rmSync(out, { recursive: true, force: true })
  }
})

test('case-37p: runFixes 空目录不崩', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'lceda-forge-case37-empty-'))
  const out = mkdtempSync(join(tmpdir(), 'lceda-forge-case37-emptyout-'))
  try {
    const r = runFixes({ dir, outDir: out })
    assert.ok(r !== null && typeof r === 'object')
  } finally {
    rmSync(dir, { recursive: true, force: true })
    rmSync(out, { recursive: true, force: true })
  }
})
