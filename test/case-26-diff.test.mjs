/**
 * 测试案例 26：交付包对比（diff）
 *
 * 真实场景：改板后重新交付，需要回答「这次改了什么、会不会影响制造」。
 * 真实数据：11-22 包 → 12-04 五套包，Gerber/网表/板信息完全相同，
 * 只有 BOM 换了立创编号（MPN 未变）。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { diffFiles, diffDrill, diffPcbInfo, diffNetlist, diffBom, diffPackages, renderDiffText } from '../src/diff/index.js'

const DRL = (holes) =>
  ['M48', 'METRIC,TZ', '%FSLAX44Y44*%', 'T01C0.300', '%', 'G90', 'G05', 'T01',
    ...holes.map(([x, y]) => `X${String(Math.round(x * 10000))}Y${String(Math.round(y * 10000))}`),
    'T0', 'M30'].join('\n') + '\n'

const BOM = (rows) =>
  'No.,Quantity,Designator,Manufacturer Part,Supplier Part\n'
  + rows.map((r, i) => `${i + 1},1,${r.ref},${r.mpn},${r.lcsc}`).join('\n') + '\n'

const NET = (nets) => nets.map(([n, pins]) => `(\n${n}\n${pins.map((p) => `${p} X-1 Passive`).join('\n')}\n)`).join('\n') + '\n'

const PCBINFO = (w, layers) => `板子尺寸: ${w}mil x ${w}mil\n层: 总计 ${layers}, 铜箔层 ${layers}\n元件: 2\n焊盘: 4\n金属化孔: 0\n非金属化孔: 0\n网络: 3\n过孔: 0\n`

function project(files) {
  const dir = mkdtempSync(join(tmpdir(), 'lceda-forge-case26-'))
  for (const [name, content] of Object.entries(files)) writeFileSync(join(dir, name), content, 'utf8')
  return dir
}

const v1 = () => project({
  'A.DRL': DRL([[1, 1], [2, 2]]),
  'board_PCBInfo.txt': PCBINFO(1000, 2),
  'board.net': NET([['GND', ['R1-1', 'C1-1']], ['VCC', ['R1-2']]]),
  'BOM.csv': BOM([{ ref: 'R1', mpn: '0603WAF1001T5E', lcsc: 'C21190' }, { ref: 'C1', mpn: 'CC0603', lcsc: 'C14663' }]),
  'same.txt': 'unchanged',
})

const v2 = () => project({
  'A.DRL': DRL([[1, 1], [2, 2], [3, 3]]),
  'board_PCBInfo.txt': PCBINFO(1200, 4),
  'board.net': NET([['GND', ['R1-1', 'C1-1']], ['VCC', ['R1-2']], ['NEW', ['C1-2']]]),
  'BOM.csv': BOM([{ ref: 'R1', mpn: '0603WAF1001T5E', lcsc: 'C21190' }, { ref: 'C1', mpn: 'CC0603NEW', lcsc: 'C14663' }, { ref: 'D1', mpn: 'LED', lcsc: 'C2286' }]),
  'same.txt': 'unchanged',
  'added.txt': 'new file',
})

test('case-26a: diffFiles 分出相同/变化/独有', () => {
  const a = v1(); const b = v2()
  try {
    const d = diffFiles(a, b)
    assert.ok(d.same.includes('same.txt'))
    assert.ok(d.changed.some((f) => f.name === 'A.DRL'))
    assert.ok(d.onlyB.some((f) => f.name === 'added.txt'))
  } finally { rmSync(a, { recursive: true, force: true }); rmSync(b, { recursive: true, force: true }) }
})

test('case-26b: diffDrill 报出新增孔', () => {
  const a = v1(); const b = v2()
  try {
    const d = diffDrill(a, b)
    assert.equal(d.holesA, 2)
    assert.equal(d.holesB, 3)
    assert.equal(d.added, 1)
    assert.equal(d.removed, 0)
  } finally { rmSync(a, { recursive: true, force: true }); rmSync(b, { recursive: true, force: true }) }
})

test('case-26c: diffPcbInfo 报出尺寸与层数变化', () => {
  const a = v1(); const b = v2()
  try {
    const d = diffPcbInfo(a, b)
    assert.equal(d.available, true)
    // parsePcbInfo 的字段是 widthMm / totalLayers / copperLayers
    assert.equal(d.fields.widthMm.changed, true, JSON.stringify(d.fields.widthMm))
    assert.equal(d.fields.copperLayers.changed, true, JSON.stringify(d.fields.copperLayers))
  } finally { rmSync(a, { recursive: true, force: true }); rmSync(b, { recursive: true, force: true }) }
})

test('case-26d: diffNetlist 报出新增网络', () => {
  const a = v1(); const b = v2()
  try {
    const d = diffNetlist(a, b)
    assert.equal(d.available, true)
    assert.deepEqual(d.addedNets, ['NEW'])
    assert.equal(d.removedNets.length, 0)
  } finally { rmSync(a, { recursive: true, force: true }); rmSync(b, { recursive: true, force: true }) }
})

test('case-26e: diffBom 区分「换料」与「仅换立创编号」', () => {
  const a = v1()
  const b = project({
    'BOM.csv': BOM([
      { ref: 'R1', mpn: '0603WAF1001T5E', lcsc: 'C9999999' }, // MPN 未变，只换 C 号
      { ref: 'C1', mpn: 'CC0603NEW', lcsc: 'C14663' },       // MPN 变了 = 换料
    ]),
  })
  try {
    const d = diffBom(a, b)
    assert.equal(d.available, true)
    assert.deepEqual(d.changed.map((c) => c.ref), ['C1'])
    assert.deepEqual(d.lcscOnly.map((c) => c.ref), ['R1'])
  } finally { rmSync(a, { recursive: true, force: true }); rmSync(b, { recursive: true, force: true }) }
})

test('case-26f: diffPackages 给出风险评估', () => {
  const a = v1(); const b = v2()
  try {
    const d = diffPackages(a, b)
    assert.ok(d.risks.length > 0)
    const levels = d.risks.map((r) => r.level)
    assert.ok(levels.includes('high'), '尺寸/层数/网表变化应为高风险')
    assert.ok(d.risks.some((r) => /板框尺寸/.test(r.message)))
    assert.ok(d.risks.some((r) => /铜箔层数/.test(r.message)))
    assert.ok(d.risks.some((r) => /网表变化/.test(r.message)))
  } finally { rmSync(a, { recursive: true, force: true }); rmSync(b, { recursive: true, force: true }) }
})

test('case-26g: 完全相同的两个目录 → 无风险', () => {
  const a = v1(); const b = v1()
  try {
    const d = diffPackages(a, b)
    assert.equal(d.risks.length, 0, JSON.stringify(d.risks))
    assert.equal(d.files.changed.length, 0)
  } finally { rmSync(a, { recursive: true, force: true }); rmSync(b, { recursive: true, force: true }) }
})

test('case-26h: renderDiffText 输出可读', () => {
  const a = v1(); const b = v2()
  try {
    const text = renderDiffText(diffPackages(a, b), 'v1', 'v2')
    assert.match(text, /lceda-forge · 交付对比/)
    assert.match(text, /文件：/)
    assert.match(text, /钻孔：/)
    assert.match(text, /风险/)
  } finally { rmSync(a, { recursive: true, force: true }); rmSync(b, { recursive: true, force: true }) }
})

test('case-26i: 缺 PCBInfo/网表/BOM 时优雅降级', () => {
  const a = project({ 'x.txt': 'a' }); const b = project({ 'x.txt': 'b' })
  try {
    const d = diffPackages(a, b)
    assert.equal(d.pcbInfo.available, false)
    assert.equal(d.netlist.available, false)
    assert.equal(d.bom.available, false)
    assert.ok(d.files.changed.length > 0)
  } finally { rmSync(a, { recursive: true, force: true }); rmSync(b, { recursive: true, force: true }) }
})
