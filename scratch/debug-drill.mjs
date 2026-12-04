// 调试非标钻头检测
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import * as clearance from '../src/checks/clearance.js'

const rec = (t, id, b) => `{"type":"${t}","ticket":1,"id":${JSON.stringify(id)}}||${JSON.stringify(b)}|\n`
let s = '{"type":"DOCHEAD","ticket":0}||{"docType":"PCB","uuid":"p"}|\n'
s += rec('POLY', 'o', { layerId: 11, path: [0, 0, 'L', 1000, 0, 1000, 1000, 0, 1000, 0, 0] })
s += rec('VIA', 'v0', { netName: 'GND', centerX: 100, centerY: 100, holeDiameter: 9, viaDiameter: 20 })

const dir = mkdtempSync(join(tmpdir(), 'c29-'))
writeFileSync(join(dir, 'b.epcb2'), s)
const r = await clearance.run({ cwd: dir })
console.log('status:', r.status)
console.log('evidence.vias:', JSON.stringify(r.evidence.vias))
console.log('limits:', JSON.stringify(r.evidence.limits))
for (const f of r.findings) console.log(' ', f.level + ':', f.message)
rmSync(dir, { recursive: true, force: true })
