// 调试 case-30j 夹具
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import * as silkscreen from '../src/checks/silkscreen.js'
import { COMPONENT_SHAPE_LAYER } from '../src/format/footprint.js'

const head = (t, u) => `{"type":"DOCHEAD","ticket":0}||{"docType":"${t}","uuid":"${u}"}|\n`
const rec = (t, id, b, tk = 1) => `{"type":"${t}","ticket":${tk},"id":${JSON.stringify(id)}}||${JSON.stringify(b)}|\n`

const fp = head('FOOTPRINT', 'fp1') + rec('META', 'META', { title: 'FP' })
  + rec('PAD', 'p1', { layerId: 1, num: '1', centerX: -25, centerY: 0, defaultPad: { width: 20, height: 20 } })
  + rec('POLY', 's1', { layerId: COMPONENT_SHAPE_LAYER, width: 2, path: [-50, -50, 'L', 50, -50, 50, 50, -50, 50, -50, -50] })
const dev = head('DEVICE', 'dev1') + rec('META', 'META', { title: 'D', attributes: { Footprint: 'fp1' } })

let s = fp + dev + head('PCB', 'pcb1')
s += rec('COMPONENT', 'c1', { layerId: 1, x: 0, y: 0, angle: 0, attrs: { DeviceName: JSON.stringify({ name: 'D', uuid: 'dev1' }) } })
s += rec('COMPONENT', 'c2', { layerId: 1, x: 300, y: 300, angle: 0, attrs: { DeviceName: JSON.stringify({ name: 'D', uuid: 'dev1' }) } })
s += rec('ATTR', 'ac1', { parentId: 'c1', key: 'Designator', value: 'R1', layerId: 3, x: 280, y: 280, fontSize: 45, strokeWidth: 6, angle: 0, origin: 'LEFT_BOTTOM' })

const dir = mkdtempSync(join(tmpdir(), 'dbg30j-'))
writeFileSync(join(dir, 'b.epcb2'), s)
const r = await silkscreen.run({ cwd: dir })
console.log('status:', r.status)
console.log('evidence:', JSON.stringify(r.evidence))
for (const f of r.findings) console.log(' ', f.level + ':', f.message)
rmSync(dir, { recursive: true, force: true })
