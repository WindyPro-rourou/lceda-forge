// 探测真实 DRL 孔数/槽数 + PCBInfo 字段（用于校准 drill-count 规则）
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { parseExcellon, countSlots } from '../src/format/excellon.js'

const dirs = ['F:/lceda-forge/research/realrun/wordo4l', 'F:/lceda-forge/research/realrun/usblight']
for (const dir of dirs) {
  console.log('\n===', dir, '===')
  for (const f of readdirSync(dir).filter((n) => n.toLowerCase().endsWith('.drl'))) {
    const text = readFileSync(join(dir, f), 'utf8')
    const p = parseExcellon(text)
    console.log(`  ${f}: holes=${p.holes.length} slots=${countSlots(text)} unit=${p.unit} dec=${p.dec} tools=${Object.keys(p.tools).length}`)
  }
  const info = readdirSync(dir).find((n) => /pcb_?info/i.test(n))
  if (info) {
    const t = readFileSync(join(dir, info), 'utf8')
    const m = /板子尺寸\s*[:：]\s*([\d.]+)\s*(mil|mm)?\s*[x×]\s*([\d.]+)\s*(mil|mm)?/i.exec(t)
    console.log('  PCBInfo size match:', m ? m.slice(1, 5) : null)
    for (const key of ['层', '元件', '焊盘', '网络', '过孔', '铺铜区域', '挖槽区域']) {
      const r = new RegExp('^' + key + '\\s*[:：]\\s*(.+)$', 'm').exec(t)
      if (r) console.log(`  ${key}:`, r[1].trim().slice(0, 80))
    }
  }
}
