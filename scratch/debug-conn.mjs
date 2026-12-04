// 调试测试夹具的连通性
import { parseRecord } from '../src/format/epcb2.js'
import { collectGeometry, analyzeConnectivity } from '../src/format/connectivity.js'
import { COMPONENT_SHAPE_LAYER } from '../src/format/footprint.js'

const head = (docType, uuid) => `{"type":"DOCHEAD","ticket":0}||{"docType":"${docType}","uuid":"${uuid}"}|\n`
const rec = (type, id, body, ticket = 1) => `{"type":"${type}","ticket":${ticket},"id":${JSON.stringify(id)}}||${JSON.stringify(body)}|\n`

const text = head('FOOTPRINT', 'fp1') + rec('META', 'META', { title: 'FP2' })
  + rec('PAD', 'p1', { layerId: 1, num: '1', centerX: -50, centerY: 0, defaultPad: { padType: 'RECT', width: 20, height: 20 } })
  + rec('PAD', 'p2', { layerId: 1, num: '2', centerX: 50, centerY: 0, defaultPad: { padType: 'RECT', width: 20, height: 20 } })
  + rec('POLY', 's1', { layerId: COMPONENT_SHAPE_LAYER, width: 2, path: [-60, -20, 'L', 60, -20, 60, 20, -60, 20, -60, -20] })
  + head('DEVICE', 'dev1') + rec('META', 'META', { title: 'D', attributes: { Footprint: 'fp1' } })
  + head('PCB', 'pcb1')
  + rec('COMPONENT', 'c1', { layerId: 1, x: 0, y: 0, angle: 0, attrs: { DeviceName: JSON.stringify({ name: 'D', uuid: 'dev1' }) } })
  + rec('ATTR', 'ac1', { parentId: 'c1', key: 'Designator', value: 'R1' })
  + rec('COMPONENT', 'c2', { layerId: 1, x: 300, y: 0, angle: 0, attrs: { DeviceName: JSON.stringify({ name: 'D', uuid: 'dev1' }) } })
  + rec('ATTR', 'ac2', { parentId: 'c2', key: 'Designator', value: 'R2' })
  + rec('PAD_NET', ['PAD_NET', 'c1', '1', 'e1'], { padNet: 'SIG' })
  + rec('PAD_NET', ['PAD_NET', 'c1', '2', 'e2'], { padNet: 'SIG' })
  + rec('PAD_NET', ['PAD_NET', 'c2', '1', 'e1'], { padNet: 'SIG' })
  + rec('PAD_NET', ['PAD_NET', 'c2', '2', 'e2'], { padNet: 'OTHER' })

const records = text.split('\n').map(parseRecord).filter((r) => r !== null)
const geo = collectGeometry(records)
console.log('pads:', geo.pads.length)
for (const p of geo.pads) console.log(`  ${p.ref}-${p.num} net=${p.net} layer=${p.layer} (${p.x},${p.y}) hw=${p.hw} through=${p.through}`)
console.log('lines:', geo.lines.length, 'vias:', geo.vias.length, 'pours:', geo.pours.length)
const r = analyzeConnectivity(geo)
console.log('\nnets:')
for (const n of r.nets) console.log(' ', JSON.stringify(n))
console.log('floatingPads:', JSON.stringify(r.floatingPads))
