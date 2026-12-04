// 调试 case-31m/o/q
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import * as island from '../src/checks/island.js'

const head = (t, u) => `{"type":"DOCHEAD","ticket":0}||{"docType":"${t}","uuid":"${u}"}|\n`
const rec = (t, id, b, tk = 1) => `{"type":"${t}","ticket":${tk},"id":${JSON.stringify(id)}}||${JSON.stringify(b)}|\n`
const rect = (x1, y1, x2, y2, id = 'f1') => ({ id, fill: true, strokeWidth: 0, path: [[x1, y1, 'L', x2, y1, x2, y2, x1, y2, x1, y1]] })

function board({ pourId = 'p1', net = 'GND', layer = 2, keepIsland = false, fills = [], omitPour = false } = {}) {
  let s = head('PCB', 'pcb1')
  if (!omitPour) s += rec('POUR', pourId, { netName: net, layerId: layer, name: `${net}_POUR`, keepIsland, pourType: { pourType: 'SOLID', fineness: 8 }, path: [[0, 0, 'L', 100, 0, 100, 100, 0, 100, 0, 0]] })
  s += rec('POURED', JSON.stringify(['POURED', pourId]), { pourFill: fills })
  return s
}
function project(text) {
  const dir = mkdtempSync(join(tmpdir(), 'dbg31-'))
  writeFileSync(join(dir, 'b.epcb2'), text, 'utf8')
  return dir
}

console.log('=== 31m: 三个孤铜 ===')
{
  const dir = project(board({ fills: [rect(0, 0, 2, 2, 'a'), rect(50, 50, 52, 52, 'b'), rect(90, 90, 92, 92, 'c')] }))
  const r = await island.run({ cwd: dir })
  console.log('  components:', r.evidence.components, '| suspects:', r.evidence.suspects)
  console.log('  suspects 详情:', JSON.stringify(r.evidence.suspects))
  for (const f of r.findings) console.log('   ', f.level + ':', f.message)
  rmSync(dir, { recursive: true, force: true })
}

console.log('\n=== 31o: 空 fills ===')
{
  const dir = project(board({ fills: [] }))
  const r = await island.run({ cwd: dir })
  console.log('  status:', r.status, '| pouredRecords:', r.evidence.pouredRecords)
  for (const f of r.findings) console.log('   ', f.level + ':', f.message)
  rmSync(dir, { recursive: true, force: true })
}

console.log('\n=== 31q: 阈值覆盖 ===')
{
  const dir = project(board({ fills: [rect(0, 0, 2, 2)] }))
  const r = await island.run({ cwd: dir, config: { expect: { suspectMm2: 0.01, tinyMm2: 0.001 } } })
  console.log('  suspects:', r.evidence.suspects)
  console.log('  limits:', JSON.stringify(r.evidence.limits))
  console.log('  面积:', r.evidence.totalAreaMm2)
  rmSync(dir, { recursive: true, force: true })
}
