// 完整探查 JLCEDA JSON 网表的 designRule / netClass / pinInfoMap
import { readFileSync } from 'node:fs'

const f = 'F:/GPT-goal/USB_LIGHT_SENSOR_DELIVERY/USB_LIGHT_SENSOR_Netlist.net'
const j = JSON.parse(readFileSync(f, 'utf8'))

console.log('顶层键:', Object.keys(j).join(', '))
console.log('version:', j.version)

// designRule 结构
console.log('\n=== designRule 键 ===')
console.log(Object.keys(j.designRule ?? {}).join(', '))
for (const [k, v] of Object.entries(j.designRule ?? {})) {
  const s = JSON.stringify(v)
  console.log(`\n--- ${k} (${s.length} chars) ---`)
  console.log(s.slice(0, 700))
}

// netClass
console.log('\n=== netClass ===')
console.log(JSON.stringify(j.netClass).slice(0, 500))

// 网络（从 pinInfoMap 重建）
const nets = new Map()
for (const [ck, comp] of Object.entries(j.components ?? {})) {
  const des = comp.props?.Designator ?? ck
  for (const [pinNo, pin] of Object.entries(comp.pinInfoMap ?? {})) {
    const net = pin.net ?? ''
    if (net === '') continue
    if (!nets.has(net)) nets.set(net, [])
    nets.get(net).push(`${des}-${pinNo}`)
  }
}
console.log('\n=== 从 pinInfoMap 重建的网络 ===')
console.log('网络数:', nets.size)
for (const [n, pins] of [...nets.entries()].slice(0, 12)) console.log(`  ${n}: ${pins.join(', ')}`)
const singles = [...nets.entries()].filter(([, p]) => p.length === 1)
console.log('单脚网络:', singles.length, singles.map(([n, p]) => `${n}(${p[0]})`).join(' '))
const emptyPins = []
for (const [ck, comp] of Object.entries(j.components ?? {})) {
  const des = comp.props?.Designator ?? ck
  for (const [pinNo, pin] of Object.entries(comp.pinInfoMap ?? {})) {
    if (!pin.net) emptyPins.push(`${des}-${pinNo}`)
  }
}
console.log('空网络引脚:', emptyPins.length, emptyPins.slice(0, 15).join(' '))

// components 属性样例
const first = Object.values(j.components)[0]
console.log('\n=== 组件 props 关键字段 ===')
for (const k of ['Designator', 'Name', 'Value', 'Footprint', 'Supplier Part', 'Manufacturer Part', 'Manufacturer', 'JLCPCB Part Class', 'Add into BOM', 'Type']) {
  console.log(`  ${k}: ${JSON.stringify(first.props?.[k])}`)
}
