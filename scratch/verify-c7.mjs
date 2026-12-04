// 验证 C7：JSON / Protel2 网表都能被 parseNetlistAuto 解析
import { parseNetlistAuto } from '../src/format/netlist.js'

// 真实 JLCEDA JSON 格式：网络在 components.*.pinInfoMap.*.net 里
const json = JSON.stringify({
  components: {
    R1: {
      props: { Designator: 'R1', Name: 'RES', Value: '10K', Footprint: 'R0603' },
      pinInfoMap: {
        1: { number: '1', net: 'GND' },
        2: { number: '2', net: 'VCC' },
      },
    },
    C1: {
      props: { Designator: 'C1', Name: 'CAP', Value: '100nF', Footprint: 'C0603' },
      pinInfoMap: { 1: { number: '1', net: 'GND' } },
    },
  },
})

const a1 = parseNetlistAuto(json)
console.log('JSON 网表 → format=' + a1.format)
console.log('  nets:', JSON.stringify(a1.nets).slice(0, 200))

// 真实 Protel2 格式（`(` 单独一行）
const protel = `(
GND
R1-1
C1-1
)
(
VCC
R1-2
)
`
const a2 = parseNetlistAuto(protel)
console.log('Protel2 → format=' + a2.format)
console.log('  nets:', JSON.stringify(a2.nets))

// 空/垃圾输入
const a3 = parseNetlistAuto('garbage')
console.log('垃圾输入 → format=' + a3.format + ' nets=' + JSON.stringify(a3.nets))
