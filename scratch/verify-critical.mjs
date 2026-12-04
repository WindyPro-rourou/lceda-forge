// 验证 CRITICAL-1（大焊盘漏判）与 CRITICAL-2（POUR 设计区域仍参与 union）
import { analyzeConnectivity } from '../src/format/connectivity.js'

console.log('=== CRITICAL-1：大焊盘（≥164mil）是否漏判 ===')
for (const hw of [70, 100, 162, 164, 200, 300]) {
  // 一个大焊盘 + 一条端点压在焊盘内的走线 → 应连通（1 组）
  const geo = {
    pads: [{ key: 'P1', ref: 'U1', num: '1', net: 'GND', layer: 1, through: true, x: 0, y: 0, hw, hh: hw }],
    lines: [{ net: 'GND', layer: 1, x1: hw - 1, y1: 0, x2: 500, y2: 0 }],
    vias: [],
    pours: [],
    nets: ['GND'],
  }
  const r = analyzeConnectivity(geo, { tolMil: 1 })
  const groups = r.nets[0].groups
  const ok = groups === 1
  console.log(`  焊盘半宽 ${String(hw).padStart(4)}mil → groups=${groups}  ${ok ? '✔ 连通' : '✘ 漏判（假未连通）'}`)
}

console.log('\n=== CRITICAL-2：两块物理分离的铜皮 ===')
{
  // 两个 GND 焊盘各在一块分离的 POURED 铜皮上，无走线无过孔
  const geo = {
    pads: [
      { key: 'P1', ref: 'C1', num: '1', net: 'GND', layer: 1, through: true, x: 10, y: 10, hw: 5, hh: 5 },
      { key: 'P2', ref: 'C2', num: '1', net: 'GND', layer: 1, through: true, x: 500, y: 10, hw: 5, hh: 5 },
    ],
    lines: [],
    vias: [],
    pours: [
      // 实际铜皮：两块分离
      { net: 'GND', layer: 1, name: 'A', actual: true, poly: [[0, 0], [50, 0], [50, 50], [0, 50]] },
      { net: 'GND', layer: 1, name: 'B', actual: true, poly: [[450, 0], [550, 0], [550, 50], [450, 50]] },
      // 设计区域：覆盖整板（会错误地连通两者）
      { net: 'GND', layer: 1, name: 'DESIGN', actual: false, poly: [[0, 0], [600, 0], [600, 100], [0, 100]] },
    ],
    nets: ['GND'],
  }
  const r = analyzeConnectivity(geo, { tolMil: 1 })
  const g = r.nets[0]
  console.log(`  groups=${g.groups}  ${g.groups === 2 ? '✔ 正确识别为 2 组（分离）' : '✘ 假连通（设计区域仍参与 union）'}`)
  console.log(`  悬空列表: ${JSON.stringify(g.floating)}`)
}

console.log('\n=== 对照：只有实际铜皮时 ===')
{
  const geo = {
    pads: [
      { key: 'P1', ref: 'C1', num: '1', net: 'GND', layer: 1, through: true, x: 10, y: 10, hw: 5, hh: 5 },
      { key: 'P2', ref: 'C2', num: '1', net: 'GND', layer: 1, through: true, x: 500, y: 10, hw: 5, hh: 5 },
    ],
    lines: [],
    vias: [],
    pours: [
      { net: 'GND', layer: 1, name: 'A', actual: true, poly: [[0, 0], [50, 0], [50, 50], [0, 50]] },
      { net: 'GND', layer: 1, name: 'B', actual: true, poly: [[450, 0], [550, 0], [550, 50], [450, 50]] },
    ],
    nets: ['GND'],
  }
  const r = analyzeConnectivity(geo, { tolMil: 1 })
  const g = r.nets[0]
  console.log(`  groups=${g.groups}  悬空: ${JSON.stringify(g.floating)}`)
}
