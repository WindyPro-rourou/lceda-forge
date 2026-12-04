// 直接跑 case-29g 的夹具逻辑，看到底发生了什么
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import * as clearance from '../src/checks/clearance.js'

const head = (docType, uuid) => `{"type":"DOCHEAD","ticket":0}||{"docType":"${docType}","uuid":"${uuid}"}|\n`
const rec = (type, id, body, ticket = 1) => `{"type":"${type}","ticket":${ticket},"id":${JSON.stringify(id)}}||${JSON.stringify(body)}|\n`

function board({ size = 1000, pour = null, vias = [] } = {}) {
  let s = head('PCB', 'pcb1')
  s += rec('POLY', 'outline', { layerId: 11, path: [0, 0, 'L', size, 0, size, size, 0, size, 0, 0] })
  for (const [i, v] of vias.entries()) {
    s += rec('VIA', `v${i}`, { netName: v.net ?? 'GND', centerX: 100 + i * 50, centerY: 100, holeDiameter: v.hole, viaDiameter: v.dia })
  }
  if (pour !== null) {
    const a = pour.inset
    const b = size - pour.inset
    s += rec('POUR', 'pour1', { netName: pour.net ?? 'GND', layerId: pour.layer ?? 1, name: pour.name ?? 'P', path: [[a, a, 'L', b, a, b, b, a, b, a, a]] })
  }
  return s
}

const dir = mkdtempSync(join(tmpdir(), 'dbg29g-'))
const text = board({ vias: [{ hole: 9, dia: 20 }] })
writeFileSync(join(dir, 'b.epcb2'), text)
console.log('--- 夹具内容 ---')
console.log(text)
const r = await clearance.run({ cwd: dir })
console.log('--- 结果 ---')
console.log('status:', r.status)
console.log('vias:', JSON.stringify(r.evidence.vias))
for (const f of r.findings) console.log(' ', f.level + ':', f.message)
rmSync(dir, { recursive: true, force: true })
