// 验证 silkscreen 的「遮挡」判定是否误报
import { readFileSync } from 'node:fs'
import { parseRecord, pcbRecords } from '../src/format/epcb2.js'
import { deviceFootprints, footprintBodies, toBoard } from '../src/format/footprint.js'
import { textBox } from '../src/checks/silkscreen.js'

const recs = []
for (const line of readFileSync('F:/GPT-goal/WORDO_4L_LOWCOST_FINAL_20261122/source/PCB_WORDO_4L_LOWCOST_FINAL.epcb2', 'utf8').split('\n')) {
  const r = parseRecord(line)
  if (r) recs.push(r)
}
const pcb = pcbRecords(recs)
const devToFp = deviceFootprints(recs)
const bodies = footprintBodies(recs)

const comps = pcb.filter((r) => r.type === 'COMPONENT' && r.body)
const des = new Map()
for (const r of pcb) {
  if (r.type === 'ATTR' && r.body && r.body.key === 'Designator') des.set(String(r.body.parentId), r.body)
}

// 目标：C4
for (const target of ['C4', 'C2', 'U2']) {
  const d = [...des.entries()].find(([, v]) => v.value === target)
  if (!d) { console.log(target, '未找到'); continue }
  const [compId, attr] = d
  const box = textBox(attr)
  console.log(`\n=== ${target} ===`)
  console.log('  位号 layer', attr.layerId, 'pos', attr.x.toFixed(0), attr.y.toFixed(0), 'font', attr.fontSize, 'origin', attr.origin, 'angle', attr.angle)
  console.log('  文字盒:', JSON.stringify(Object.fromEntries(Object.entries(box).map(([k, v]) => [k, Math.round(v)]))))
  console.log('  文字面积:', Math.round((box.maxX - box.minX) * (box.maxY - box.minY)), 'mil²')

  // 找所有可能压住它的元件
  for (const c of comps) {
    if (String(c.id) === compId) continue
    let dev = ''
    try { dev = String(JSON.parse(c.body.attrs?.DeviceName ?? '{}').uuid ?? '') } catch { /* ignore */ }
    const fp = devToFp.get(dev)
    const body = bodies.get(fp)
    if (!body) continue
    const placement = { x: Number(c.body.x), y: Number(c.body.y), angle: Number(c.body.angle ?? 0), layer: Number(c.body.layerId) }
    const bb = body.bbox
    const corners = [[bb.minX, bb.minY], [bb.maxX, bb.minY], [bb.maxX, bb.maxY], [bb.minX, bb.maxY]].map((p) => toBoard(p, placement))
    const cb = {
      minX: Math.min(...corners.map((p) => p[0])), maxX: Math.max(...corners.map((p) => p[0])),
      minY: Math.min(...corners.map((p) => p[1])), maxY: Math.max(...corners.map((p) => p[1])),
    }
    const ox = Math.min(box.maxX, cb.maxX) - Math.max(box.minX, cb.minX)
    const oy = Math.min(box.maxY, cb.maxY) - Math.max(box.minY, cb.minY)
    if (ox > 0 && oy > 0) {
      const area = ox * oy
      const textArea = (box.maxX - box.minX) * (box.maxY - box.minY)
      const ownDes = des.get(String(c.id))
      console.log(`  被 ${ownDes?.value ?? c.id} 压：元件层 ${c.body.layerId} 本体盒 [${Math.round(cb.minX)},${Math.round(cb.minY)}]~[${Math.round(cb.maxX)},${Math.round(cb.maxY)}] 覆盖 ${Math.round(area / textArea * 100)}%`)
      console.log(`      该元件位号层 ${ownDes?.layerId} · 位号丝印层 ${attr.layerId} · 同层? ${ownDes?.layerId === attr.layerId}`)
    }
  }
}
