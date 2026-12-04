// 调试 courtyard 解析链路
import { parseRecord, splitSections } from '../src/format/epcb2.js'
import { footprintBodies, deviceFootprints, componentPlacements, placedBBox, overlapOf } from '../src/format/footprint.js'

const head = (t, u) => `{"type":"DOCHEAD","ticket":0}||{"docType":"${t}","uuid":"${u}"}|\n`
const rec = (t, id, b, tk = 1) => `{"type":"${t}","ticket":${tk},"id":${JSON.stringify(id)}}||${JSON.stringify(b)}|\n`

const text = head('FOOTPRINT', 'fp1')
  + rec('META', 'META', { title: 'T' })
  + rec('POLY', 's1', { layerId: 48, width: 2, path: [-50, -50, 'L', 50, -50, 50, 50, -50, 50, -50, -50] })
  + head('DEVICE', 'dev1')
  + rec('META', 'META', { title: 'D', attributes: { Footprint: 'fp1' } })
  + head('PCB', 'pcb1')
  + rec('COMPONENT', 'c1', { layerId: 1, x: 0, y: 0, angle: 0, attrs: { Designator: 'R1', DeviceName: JSON.stringify({ name: 'D', uuid: 'dev1' }) } })
  + rec('COMPONENT', 'c2', { layerId: 1, x: 40, y: 40, angle: 0, attrs: { Designator: 'R2', DeviceName: JSON.stringify({ name: 'D', uuid: 'dev1' }) } })

const records = text.split('\n').map(parseRecord).filter((r) => r !== null)
console.log('records:', records.length)
console.log('sections:', splitSections(records).map((s) => `${s.docType}:${s.records.length}`).join(' '))
const bodies = footprintBodies(records)
console.log('bodies:', [...bodies.entries()].map(([k, v]) => `${k}=${v.source} ${JSON.stringify(v.bbox)}`).join(' | '))
console.log('devToFp:', JSON.stringify([...deviceFootprints(records).entries()]))
const comps = componentPlacements(records)
console.log('comps:', JSON.stringify(comps))
const b = bodies.get('fp1')
if (b) {
  const boxes = comps.map((c) => placedBBox(b.bbox, c))
  console.log('boxes:', JSON.stringify(boxes))
  console.log('overlap:', JSON.stringify(overlapOf(boxes[0], boxes[1])))
}
