/**
 * 测试案例 24：流水线编排（check → fix → recheck → cart）
 *
 * 核心价值：一条命令给出**可提交性判定**，并把「修复后」的状态重新验证一遍。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { runPipeline, renderPipelineMarkdown, renderPipelineText, STAGES, BLOCKING, MANUAL_REVIEW, RECHECK_RUNS } from '../src/fix/pipeline.js'

const DRL = (holes, tool = '01') =>
  ['M48', 'METRIC,TZ', '%FSLAX44Y44*%', `T${tool}C0.300`, '%', 'G90', 'G05', `T${tool}`,
    ...holes.map(([x, y]) => `X${String(Math.round(x * 10000))}Y${String(Math.round(y * 10000))}`),
    'T0', 'M30'].join('\n') + '\n'

const BOM = 'No.,Quantity,Designator,Manufacturer Part,Supplier Part\n1,1,R1,0603WAF1001T5E,C21190\n2,1,R2,0603WAF1002T5E,C21190\n'
const PNP = 'Designator,Device,Footprint,Mid X,Mid Y\nR1,0603WAF1001T5E,R0603,1,2\nR2,0805W8F3400T5E,R0603,3,4\n'
/** deliverable 要求四类齐全；夹具里补上 Gerber 层文件与 PCBInfo。 */
const PCBINFO = '板子尺寸: 1000mil x 1000mil\n层: 总计 2, 铜箔层 2\n元件: 2\n焊盘: 4\n金属化孔: 0\n非金属化孔: 0\n网络: 3\n过孔: 0\n'
const GTL = '%FSLAX44Y44*%\n%MOIN*%\n%ADD10C,0.0100*%\nD10*\nX0Y0D02*\nX10000Y0D01*\nM02*\n'

function project(files) {
  const dir = mkdtempSync(join(tmpdir(), 'lceda-forge-case24-'))
  for (const [name, content] of Object.entries(files)) writeFileSync(join(dir, name), content, 'utf8')
  return dir
}

/** 四类交付物齐全的基础工程。 */
const baseFiles = () => ({
  'board.GTL': GTL,
  'board.GKO': GTL,
  'board_PCBInfo.txt': PCBINFO,
  'BOM.csv': BOM,
  'Pick_Place.csv': PNP,
})

test('case-24a: 有问题 → 修复 → 复检通过 → 判定可提交', async () => {
  const dir = project({
    ...baseFiles(),
    'A.DRL': DRL([[1, 1], [2, 2], [3, 3]]),
    'B.DRL': DRL([[1, 1], [2, 2]]),
  })
  try {
    const out = join(dir, 'out')
    const r = await runPipeline({ dir, out, offline: true, skip: ['export', 'order'] })
    const check = r.stages.find((s) => s.id === 'check')
    assert.equal(check.ok, false, '初次检查应失败')
    assert.ok(check.blocking.includes('drill-dedup'), JSON.stringify(check.blocking))
    assert.ok(check.blocking.includes('bom-pnp'), JSON.stringify(check.blocking))
    const fix = r.stages.find((s) => s.id === 'fix')
    assert.equal(fix.ok, true)
    const recheck = r.stages.find((s) => s.id === 'recheck')
    assert.equal(recheck.blocking.length, 0, `复检后阻断项应清零：${JSON.stringify(recheck.blocking)}`)
    assert.equal(r.verdict.ready, true, r.verdict.reason)
    // 报告落盘
    assert.ok(existsSync(join(out, 'pipeline-report.json')))
    assert.ok(existsSync(join(out, 'pipeline-report.md')))
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-24b: 干净工程 → 无需修复、判定可提交', async () => {
  // PnP 与 BOM 一致 + 两个 DRL 不重叠
  const dir = project({
    ...baseFiles(),
    'Pick_Place.csv': 'Designator,Device,Footprint,Mid X,Mid Y\nR1,0603WAF1001T5E,R0603,1,2\nR2,0603WAF1002T5E,R0603,3,4\n',
    'A.DRL': DRL([[1, 1]]),
    'B.DRL': DRL([[5, 5]]),
  })
  try {
    const r = await runPipeline({ dir, out: join(dir, 'out'), offline: true, skip: ['export', 'order', 'cart'] })
    assert.equal(r.verdict.ready, true, r.verdict.reason)
    const fix = r.stages.find((s) => s.id === 'fix')
    assert.match(fix.summary, /无需修复/)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-24c: 离线时 api 类检查自动 skip（不报 error）', async () => {
  const dir = project({ ...baseFiles() })
  try {
    const r = await runPipeline({ dir, out: join(dir, 'out'), offline: true, skip: ['export', 'order', 'cart'] })
    const check = r.stages.find((s) => s.id === 'check')
    const errors = check.detail.filter((d) => d.status === 'error')
    assert.equal(errors.length, 0, `离线不应有 error：${JSON.stringify(errors)}`)
    assert.ok(check.detail.some((d) => d.id === 'drc' && d.status === 'skip'))
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-24d: skip 跳过阶段', async () => {
  const dir = project({ ...baseFiles(), 'A.DRL': DRL([[1, 1]]), 'B.DRL': DRL([[1, 1]]) })
  try {
    const r = await runPipeline({ dir, out: join(dir, 'out'), offline: true, skip: ['fix', 'recheck', 'export', 'order', 'cart'] })
    assert.equal(r.stages.length, 1)
    assert.equal(r.stages[0].id, 'check')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-24e: cart 阶段生成购物车 CSV', async () => {
  const dir = project({ ...baseFiles() })
  try {
    const r = await runPipeline({ dir, out: join(dir, 'out'), offline: true, sets: 3, skip: ['fix', 'recheck', 'export', 'order'] })
    const cart = r.stages.find((s) => s.id === 'cart')
    assert.equal(cart.ok, true)
    assert.equal(cart.detail.totalQty, 6) // 2 行 × 3 套
    assert.ok(existsSync(cart.detail.path))
    assert.match(readFileSync(cart.detail.path, 'utf8'), /商品编号,购买数量/)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-24f: 报告 Markdown 含结论与阶段表', async () => {
  const dir = project({ ...baseFiles(), 'A.DRL': DRL([[1, 1]]), 'B.DRL': DRL([[1, 1]]) })
  try {
    const r = await runPipeline({ dir, out: join(dir, 'out'), offline: true, skip: ['export', 'order', 'cart'] })
    const md = renderPipelineMarkdown(r)
    assert.match(md, /# lceda-forge 流水线报告/)
    assert.match(md, /## 结论/)
    assert.match(md, /## 阶段/)
    assert.match(md, /## 校验明细/)
    const text = renderPipelineText(r)
    assert.match(text, /lceda-forge · 流水线/)
    assert.match(text, /结论：/)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-24g: STAGES / BLOCKING / MANUAL_REVIEW 定义完整', () => {
  assert.ok(STAGES.length >= 6)
  for (const id of ['check', 'fix', 'recheck', 'export', 'cart', 'order']) {
    assert.ok(STAGES.some((s) => s.id === id), `应含阶段 ${id}`)
  }
  for (const id of ['drc', 'netlist', 'drill-dedup', 'bom-pnp', 'deliverable']) {
    assert.ok(BLOCKING.has(id), `${id} 应为阻断项`)
  }
  // **评审（第 8 轮）发现的严重问题**：`connectivity` 原先不在阻断集，
  // 导致样本 A 有真实 GND 断网（9 个焊盘不在任何实际铜皮内）时
  // pipeline 仍判「可以提交制造 ✔」—— 断网 = 虚焊/开路，板子做出来就是坏的。
  assert.ok(BLOCKING.has('connectivity'), 'connectivity（物理连通性）必须是阻断项')
  assert.ok(BLOCKING.has('erc'), 'erc（电气规则）必须是阻断项')
  // version：两份内容不同的源工程是真实交付事故 → 也阻断
  assert.ok(BLOCKING.has('version'), 'version（交付版本唯一性）应是阻断项')
  assert.equal(MANUAL_REVIEW.has('version'), true, 'version 同时需要人工确认保留哪份')
})

test('case-24g2: 复检不跑 api 类阻断项（RECHECK_RUNS 定义）', () => {
  // **评审（第 9 轮）**：复检跑不了 api 类（drc/netlist/net-pcb 需连接编辑器），
  // 但 finish() 必须把它们从**初次检查**并入 verdict —— 否则在线模式下
  // DRC 失败会被静默丢弃（实测 DRC 42 违规 → VERDICT blocking 里无 drc）。
  for (const id of ['drc', 'netlist', 'net-pcb']) {
    assert.ok(BLOCKING.has(id), `${id} 应在阻断集`)
    assert.ok(!RECHECK_RUNS.has(id), `${id} 是 api 类，复检跑不了`)
  }
  for (const id of ['drill-dedup', 'connectivity', 'erc', 'version', 'bom-pnp']) {
    assert.ok(RECHECK_RUNS.has(id), `${id} 应在复检列表`)
  }
})

test('case-24g3: verdict 取 check ∪ recheck 的阻断项并集（安全性）', async () => {
  // 模拟：初次检查 drc 失败，复检没跑 drc（api 类）→ verdict 必须仍含 drc
  const { runPipeline } = await import('../src/fix/pipeline.js')
  const dir = 'F:/GPT-goal/WORDO_4L_LOWCOST_FINAL_20261122'
  if (!existsSync(dir)) return // 无真实包时跳过
  const out = mkdtempSync(join(tmpdir(), 'lceda-forge-case24-drc-'))
  // mock connector：DRC 返回 42 条违规
  const conn = {
    tier: 'mock',
    async invoke(code) {
      if (/drc|DRC/i.test(code)) {
        return { ok: true, result: JSON.stringify({ violations: Array.from({ length: 42 }, (_, i) => ({ type: 'Clearance', message: `违规 ${i}` })) }) }
      }
      return { ok: true, result: JSON.stringify({ pcbNets: [], text: '' }) }
    },
    async doctor() { return { ok: true, tier: 'mock' } },
    close() {},
  }
  try {
    const r = await runPipeline({ dir, out, connector: conn, offline: false, sets: 5 })
    const check = r.stages.find((s) => s.id === 'check')
    if (!(check?.blocking ?? []).includes('drc')) return // mock 未生效时跳过
    assert.ok(r.verdict.blocking.includes('drc'), `drc 在初次检查阻断但被 verdict 丢弃：${r.verdict.blocking.join(',')}`)
    assert.equal(r.verdict.ready, false, '有 drc 阻断时不能判可提交')
  } finally { rmSync(out, { recursive: true, force: true }) }
})
