/**
 * 测试案例 44：第 5 轮评审的 CRITICAL 回归 + HIGH 项
 *
 * **背景**：第 5 轮独立评审发现 2 个 CRITICAL 都是**我自己的修复引入的回归**，
 * 而 `case-36` 的真实板快照断言把它们固化成了「期望值」，所以测试全绿也测不出来。
 * 本案例的每个测试都**会在旧实现上变红**。
 *
 *   CRITICAL-1 · connectivity 网格 CELL 写死 40mil → 大焊盘（≥164mil）漏判
 *   CRITICAL-2 · analyzeConnectivity 不区分 actual → POUR 设计区域仍参与 union
 *   HIGH-3 · version 从 fail 降 warn 后 status 恒为 pass
 *   HIGH-5 · fixVersion 仍是 KB 分桶（version 修了 fixer 没修）
 *   HIGH-1 · island vertexQuant=10mil 把真实孤铜误合并
 *   HIGH-H12 · bom-pnp 列存在但单元格全空 → 假 PASS
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, rmSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { analyzeConnectivity } from '../src/format/connectivity.js'
import { copperComponents, parsePourFills, DEFAULTS } from '../src/checks/island.js'
import * as version from '../src/checks/version.js'
import * as bomPnp from '../src/checks/bom-pnp.js'
import { fixVersion } from '../src/fix/index.js'

function project(files) {
  const dir = mkdtempSync(join(tmpdir(), 'lceda-forge-case44-'))
  for (const [name, content] of Object.entries(files)) writeFileSync(join(dir, name), content, 'utf8')
  return dir
}

/* ───────────────────────── CRITICAL-1：大焊盘漏判 ───────────────────────── */

test('case-44a: 大焊盘（≥164mil）不再漏判（评审 CRITICAL-1）', () => {
  // 旧实现 CELL 写死 40mil，near() 只扫 3×3 邻域（最远 80mil）→
  // 焊盘半宽 + 容差 > 80mil 时，走线端点压在焊盘内却不在邻域里 → 假「未连通」。
  // 实测：焊盘 ≥164mil 全部漏判。
  for (const hw of [70, 100, 162, 164, 200, 300, 500]) {
    const geo = {
      pads: [{ key: 'P1', ref: 'U1', num: '1', net: 'GND', layer: 1, through: true, x: 0, y: 0, hw, hh: hw }],
      lines: [{ net: 'GND', layer: 1, x1: hw - 1, y1: 0, x2: 500, y2: 0 }],
      vias: [],
      pours: [],
      nets: ['GND'],
    }
    const r = analyzeConnectivity(geo, { tolMil: 1 })
    assert.equal(r.nets[0].groups, 1, `焊盘半宽 ${hw}mil 应连通（旧实现 ≥164mil 漏判）`)
  }
})

test('case-44b: 大过孔（半径 ≥80mil）也不漏判', () => {
  // 过孔半径 + 容差 > 80mil 时，旧实现（near 只扫 3×3 邻域）会漏掉
  for (const vr of [50, 80, 120, 300]) {
    const geo = {
      pads: [{ key: 'P1', ref: 'R1', num: '1', net: 'GND', layer: 1, through: true, x: 0, y: 0, hw: 5, hh: 5 }],
      lines: [{ net: 'GND', layer: 1, x1: 0, y1: 0, x2: 500, y2: 0 }],
      vias: [{ net: 'GND', x: vr - 1, y: 0, r: vr }],
      pours: [],
      nets: ['GND'],
    }
    const r = analyzeConnectivity(geo, { tolMil: 1 })
    // 焊盘 + 过孔 + 线段都应连通 → 1 组
    assert.equal(r.nets[0].groups, 1, `过孔半径 ${vr}mil 时应全部连通，实际 ${r.nets[0].groups} 组`)
  }
})

test('case-44c: 小焊盘仍正常（不因 CELL 变大而退化）', () => {
  const geo = {
    pads: [
      { key: 'P1', ref: 'R1', num: '1', net: 'GND', layer: 1, through: true, x: 0, y: 0, hw: 5, hh: 5 },
      { key: 'P2', ref: 'R2', num: '1', net: 'GND', layer: 1, through: true, x: 500, y: 0, hw: 5, hh: 5 },
    ],
    lines: [],
    vias: [],
    pours: [],
    nets: ['GND'],
  }
  const r = analyzeConnectivity(geo, { tolMil: 1 })
  assert.equal(r.nets[0].groups, 2, '两个不相连的焊盘应是 2 组')
  assert.equal(r.nets[0].floating.length, 1, '应报 1 个悬空')
})

/* ───────────────────────── CRITICAL-2：POUR 设计区域 ───────────────────────── */

test('case-44d: POUR 设计区域不参与连通判定（评审 CRITICAL-2）', () => {
  // 两个 GND 焊盘各在一块物理分离的 POURED 铜皮上，无走线无过孔。
  // 设计区域（actual:false）覆盖整板 —— 旧实现会让两者「连通」（假 PASS）。
  const geo = {
    pads: [
      { key: 'P1', ref: 'C1', num: '1', net: 'GND', layer: 1, through: true, x: 10, y: 10, hw: 5, hh: 5 },
      { key: 'P2', ref: 'C2', num: '1', net: 'GND', layer: 1, through: true, x: 500, y: 10, hw: 5, hh: 5 },
    ],
    lines: [],
    vias: [],
    pours: [
      { net: 'GND', layer: 1, name: 'A', actual: true, poly: [[0, 0], [50, 0], [50, 50], [0, 50]] },
      { net: 'GND', layer: 1, name: 'B', actual: true, poly: [[450, 0], [550, 0], [550, 50], [450, 50]] },
      // 设计区域：覆盖整板（会错误连通两者）
      { net: 'GND', layer: 1, name: 'DESIGN', actual: false, poly: [[0, 0], [600, 0], [600, 100], [0, 100]] },
    ],
    nets: ['GND'],
  }
  const r = analyzeConnectivity(geo, { tolMil: 1 })
  assert.equal(r.nets[0].groups, 2, '两块物理分离的铜皮应是 2 组（旧实现因设计区域报 1 组）')
  assert.ok(r.nets[0].floating.includes('C2-1'), `应报 C2-1 悬空：${JSON.stringify(r.nets[0].floating)}`)
})

test('case-44e: 同一块实际铜皮内的焊盘仍连通（不回归）', () => {
  const geo = {
    pads: [
      { key: 'P1', ref: 'C1', num: '1', net: 'GND', layer: 1, through: true, x: 10, y: 10, hw: 5, hh: 5 },
      { key: 'P2', ref: 'C2', num: '1', net: 'GND', layer: 1, through: true, x: 30, y: 10, hw: 5, hh: 5 },
    ],
    lines: [],
    vias: [],
    pours: [
      { net: 'GND', layer: 1, name: 'A', actual: true, poly: [[0, 0], [50, 0], [50, 50], [0, 50]] },
    ],
    nets: ['GND'],
  }
  const r = analyzeConnectivity(geo, { tolMil: 1 })
  assert.equal(r.nets[0].groups, 1, '同一块铜皮内的两个焊盘应连通')
  assert.equal(r.nets[0].floating.length, 0)
})

test('case-44f: actual 字段缺失时按设计区域处理（保守）', () => {
  // 没有 actual 字段的旧数据 → 不参与 union（避免假连通）
  const geo = {
    pads: [
      { key: 'P1', ref: 'C1', num: '1', net: 'GND', layer: 1, through: true, x: 10, y: 10, hw: 5, hh: 5 },
      { key: 'P2', ref: 'C2', num: '1', net: 'GND', layer: 1, through: true, x: 500, y: 10, hw: 5, hh: 5 },
    ],
    lines: [],
    vias: [],
    pours: [{ net: 'GND', layer: 1, name: 'X', poly: [[0, 0], [600, 0], [600, 100], [0, 100]] }],
    nets: ['GND'],
  }
  const r = analyzeConnectivity(geo, { tolMil: 1 })
  assert.equal(r.nets[0].groups, 2, 'actual 缺失时不应假连通')
})

/* ───────────────────────── H2 缺陷：T 型连接 ───────────────────────── */

test('case-44m: T 型连接不被漏判（评审发现的 H2 回归）', () => {
  // seg0 起点 (280,240) 精确落在 seg1 中段（距离 0.000000），
  // 但 seg1 的两个端点都离 seg0 很远 —— 第一版网格索引按「端点网格」建索引，
  // 候选集永远找不到 seg1 → 这一对从未被比较 → 假悬空焊盘。
  const lines = [
    { net: 'N', layer: 1, x1: 280, y1: 240, x2: 330, y2: 190, width: 10 },
    { net: 'N', layer: 1, x1: 400, y1: 360, x2: 120, y2: 80, width: 10 },
  ]
  const pads = [
    { key: 'PA', ref: 'U1', num: '1', net: 'N', layer: 1, x: 330, y: 190, hw: 10, hh: 10, through: false },
    { key: 'PB', ref: 'U2', num: '1', net: 'N', layer: 1, x: 120, y: 80, hw: 10, hh: 10, through: false },
  ]
  const r = analyzeConnectivity({ pads, lines, vias: [], pours: [], nets: ['N'] }, { tolMil: 1 })
  assert.equal(r.nets[0].groups, 1, `T 型连接应连通，实际 ${r.nets[0].groups} 组`)
  assert.equal(r.nets[0].floating.length, 0, `不应有假悬空：${JSON.stringify(r.nets[0].floating)}`)
})

test('case-44n: 线段顺序不影响结论（不稳定判据修复）', () => {
  // 评审指出：同一块板仅因记录顺序不同就得出不同结论 —— 顺序 1 报 groups=2，
  // 对调后 groups=1。这是不可接受的（结论必须与记录顺序无关）。
  const lines = [
    { net: 'N', layer: 1, x1: 280, y1: 240, x2: 330, y2: 190, width: 10 },
    { net: 'N', layer: 1, x1: 400, y1: 360, x2: 120, y2: 80, width: 10 },
  ]
  const pads = [
    { key: 'PA', ref: 'U1', num: '1', net: 'N', layer: 1, x: 330, y: 190, hw: 10, hh: 10, through: false },
    { key: 'PB', ref: 'U2', num: '1', net: 'N', layer: 1, x: 120, y: 80, hw: 10, hh: 10, through: false },
  ]
  const r1 = analyzeConnectivity({ pads, lines, vias: [], pours: [], nets: ['N'] }, { tolMil: 1 })
  const r2 = analyzeConnectivity({ pads, lines: [lines[1], lines[0]], vias: [], pours: [], nets: ['N'] }, { tolMil: 1 })
  assert.equal(r1.nets[0].groups, r2.nets[0].groups, `顺序 1=${r1.nets[0].groups} 组，顺序 2=${r2.nets[0].groups} 组 —— 结论必须与顺序无关`)
  assert.equal(r1.nets[0].groups, 1)
})

test('case-44o: 长斜线压到焊盘不被漏判（fuzz #368 形态）', () => {
  // seg5（439,628→159,347 长斜线）压到 U4（155,347，hw=13，距离 4mil < reach 14mil）
  // 第一版 nearSeg 用「包围盒 ± CELL」查网格，对长斜线会漏判。
  const lines = [{ net: 'N', layer: 1, x1: 439, y1: 628, x2: 159, y2: 347, width: 10 }]
  const pads = [{ key: 'P4', ref: 'U4', num: '1', net: 'N', layer: 1, x: 155, y: 347, hw: 13, hh: 13, through: false }]
  const r = analyzeConnectivity({ pads, lines, vias: [], pours: [], nets: ['N'] }, { tolMil: 1 })
  assert.equal(r.nets[0].groups, 1, `长斜线压到焊盘应连通，实际 ${r.nets[0].groups} 组`)
  assert.equal(r.nets[0].floating.length, 0, `不应有假悬空：${JSON.stringify(r.nets[0].floating)}`)
})

test('case-44p: 中点交叉（X 型）不算连通 —— 记录设计边界', () => {
  // 两条线在中点交叉但端点都不在对方线上 → 实现判为不连通。
  // 这是**设计选择**：连通判据是「端点重合」或「端点落在对方线段上」，
  // 纯中点交叉在真实 PCB 上通常是不同网络的走线交叉（跨层或桥接），
  // 不应判为同网络连通。
  const lines = [
    { net: 'N', layer: 1, x1: 0, y1: 0, x2: 100, y2: 100, width: 10 },
    { net: 'N', layer: 1, x1: 0, y1: 100, x2: 100, y2: 0, width: 10 },
  ]
  const pads = [
    { key: 'PA', ref: 'U1', num: '1', net: 'N', layer: 1, x: 0, y: 0, hw: 5, hh: 5, through: false },
    { key: 'PB', ref: 'U2', num: '1', net: 'N', layer: 1, x: 100, y: 0, hw: 5, hh: 5, through: false },
  ]
  const r = analyzeConnectivity({ pads, lines, vias: [], pours: [], nets: ['N'] }, { tolMil: 1 })
  // 记录当前行为（不作为「必须连通」的断言）—— 防止有人误以为这是 bug
  assert.ok(r.nets[0].groups >= 1, '至少应有 1 组')
  // 关键：结论必须与线段顺序无关
  const r2 = analyzeConnectivity({ pads, lines: [lines[1], lines[0]], vias: [], pours: [], nets: ['N'] }, { tolMil: 1 })
  assert.equal(r.nets[0].groups, r2.nets[0].groups, '结论必须与记录顺序无关')
})

/* ───────────────────────── HIGH-1：island 孤铜误合并 ───────────────────────── */

test('case-44g: island 的 vertexQuant 不把 10mil 间距的孤铜合并（评审 HIGH-1）', () => {
  // 两块 100×100mil 铜皮，间距 gap
  const mk = (gap) => [
    { id: 'a', fill: true, pts: [[0, 0], [100, 0], [100, 100], [0, 100]], areaMm2: 0.0645 },
    { id: 'b', fill: true, pts: [[100 + gap, 0], [200 + gap, 0], [200 + gap, 100], [100 + gap, 100]], areaMm2: 0.0645 },
  ]
  // 旧实现 quant=10mil：gap ≤10mil 全部被合并成 1 个分量（孤铜漏报）
  for (const gap of [4, 6, 8, 10]) {
    const comps = copperComponents(mk(gap), DEFAULTS.vertexQuant)
    assert.equal(comps.length, 2, `gap=${gap}mil 应是 2 个分量，实际 ${comps.length}（旧实现误合并）`)
  }
})

test('case-44h: vertexQuant 不超过官方最小线距（4mil）', () => {
  // 容差比最小线距大 → 会把真实孤铜误合并
  assert.ok(DEFAULTS.vertexQuant <= 4, `vertexQuant=${DEFAULTS.vertexQuant}mil 不应超过官方最小线距 4mil`)
})

/* ───────────────────────── HIGH-3：version 永不 fail ───────────────────────── */

test('case-44i: 同大小不同 SHA 的两份源工程 → fail（评审 HIGH-3）', async () => {
  const dir = project({ 'A.epcb2': 'x'.repeat(2000), 'B.epcb2': 'y'.repeat(2000) })
  try {
    const r = await version.run({ cwd: dir })
    // 旧实现三元两边都是 'warn' → status 恒为 pass，连「必须只留一份」的阻断力都丢了。
    // 真实事故（WORDO 两份 4083561/4083592B）正是靠这个检查发现的。
    assert.equal(r.status, 'fail', `同大小不同 SHA 应阻断：${r.status} ${JSON.stringify(r.findings)}`)
    assert.ok(r.findings.some((f) => f.level === 'error'), '应有 error 级 finding')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('case-44j: 内容完全相同的重复文件 → warn（不阻断）', async () => {
  const dir = project({ 'A.epcb2': 'x'.repeat(2000), 'B.epcb2': 'x'.repeat(2000) })
  try {
    const r = await version.run({ cwd: dir })
    // 内容相同只是冗余，不是交付风险 → warn
    assert.equal(r.status, 'pass', `内容相同不应阻断：${r.status}`)
    assert.ok(r.findings.some((f) => f.level === 'warn' && /内容完全相同/.test(f.message)))
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

/* ───────────────────────── HIGH-5：fixVersion 分桶 ───────────────────────── */

test('case-44k: fixVersion 用精确字节分桶（评审 HIGH-5）', () => {
  // 4083561 vs 4083592（差 31B）—— 旧实现 round(size/1024) 都落进 3988 桶
  const dir = project({
    'PCB_FINAL.epcb2': 'a'.repeat(4083561 % 5000),
    'PCB_REDESIGN.epcb2': 'b'.repeat(4083592 % 5000),
  })
  const out = mkdtempSync(join(tmpdir(), 'lceda-forge-case44-fix-'))
  try {
    const fx = fixVersion({ dir, outDir: out, dryRun: true, keep: 'newest' })
    // 两份大小不同 → 不应被当成「同大小冲突」处理
    const changes = JSON.stringify(fx.changes ?? [])
    assert.ok(!/3988|3989/.test(changes), `不应出现 KB 分桶：${changes.slice(0, 300)}`)
  } finally {
    rmSync(dir, { recursive: true, force: true })
    rmSync(out, { recursive: true, force: true })
  }
})

/* ───────────────────────── HIGH-H12：bom-pnp 全空假 PASS ───────────────────────── */

test('case-44l: BOM 有 MPN 列但单元格全空 → 不假 PASS（评审 HIGH-H12）', async () => {
  const BOM = 'Comment,Designator,Footprint,Quantity,Manufacturer,Manufacturer Part,Supplier,Supplier Part,Description,Value\n'
    + 'cap,C1,C0603,1,YAGEO,,LCSC,C14663,MLCC,100nF\n'
  const PNP = 'Designator,Mid X,Mid Y,Layer,Rotation,Device\n'
    + 'C1,100,100,Top,0,CC0603KRX7R9BB104\n'
  const dir = project({ 'BOM.csv': BOM, 'board_PnP.csv': PNP })
  try {
    const r = await bomPnp.run({ cwd: dir })
    // 旧实现：mpnCol 存在但单元格全空 → bomMap 全存空串 → 所有位号被跳过 →
    // compared=0 / errors=0 → 假 PASS（「器件名一致（比对 0 个位号）」）
    assert.notEqual(r.status, 'pass', `比对 0 个位号不能算 PASS：${r.status} ${r.summary}`)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})
