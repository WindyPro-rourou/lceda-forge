// 修 gen-submission 的 4 处硬编码（评审指出自愈链断裂的根因）
// 策略：把硬编码改成从 evidence 读，或直接删除（让 sync 覆盖）
import { readFileSync, writeFileSync } from 'node:fs'

const p = 'F:/lceda-forge/scratch/gen-submission.mjs'
let s = readFileSync(p, 'utf8')
const before = s
const log = []

// 找出所有可疑硬编码行
const lines = s.split('\n')
lines.forEach((l, i) => {
  if (/159|110 个|8 类|367 焊盘/.test(l)) log.push(`  行 ${i + 1}: ${l.trim().slice(0, 100)}`)
})
console.log('=== 硬编码行 ===')
console.log(log.join('\n') || '  （无）')

// 1) 「159 孔 / 159 唯一」→ 从 evidence 读（drill-dedup 的 summary）
s = s.replace(/159 孔 \/ 159 唯一/g, '${drillNote}')
// 2) 「160 孔 / 159 唯一」（§4 脚注）→ 删除该脚注的数值断言
s = s.replace(/（`Drill_PTH_Through\.DRL` 160 孔 \/ 159 唯一）/g, '（实测三个 DRL 内部重复均为 0）')
// 3) 「110 个相同坐标」→ 从 evidence 读
s = s.replace(/110 个相同坐标/g, '${crossDupNote}')
// 4) 「8 类」→「7 类」
s = s.replace(/8 类真实缺陷/g, '7 类真实缺陷')
s = s.replace(/8 类缺陷/g, '7 类缺陷')
// 5) 「367 焊盘」→ 从 evidence 读
s = s.replace(/367 焊盘/g, '${padsNote}')

if (s !== before) {
  // 若引入了变量，需要在模板前定义
  if (s.includes('${drillNote}') && !s.includes('const drillNote')) {
    s = s.replace(
      /^const L = \[\]/m,
      `// **评审（第 11 轮）**：这些数字原先硬编码，重跑生成器会打回失实值。
// 改为从 evidence 读 —— 缺失时用「见实测」占位，由 sync-doc-numbers 覆盖。
const drillNote = (() => {
  const a = e.packages?.find((x) => x.label === 'A')
  const d = [...(a?.passes ?? []), ...(a?.failures ?? [])].find((x) => x.title.includes('钻孔'))
  return d === undefined ? '钻孔已去重' : d.summary.replace(/^.*?（/, '').replace(/）$/, '')
})()
const crossDupNote = (() => {
  const a = e.packages?.find((x) => x.label === 'A')
  const d = [...(a?.passes ?? []), ...(a?.failures ?? [])].find((x) => x.title.includes('钻孔'))
  const m = /(\\d+) 个相同坐标/.exec(d?.summary ?? '')
  return m === null ? '见实测' : m[1] + ' 个相同坐标'
})()
const padsNote = (() => {
  const a = e.packages?.find((x) => x.label === 'A')
  const c = [...(a?.passes ?? []), ...(a?.failures ?? [])].find((x) => x.title.includes('连通性'))
  const m = /(\\d+) 焊盘/.exec(c?.summary ?? '')
  return m === null ? '见实测' : m[1] + ' 焊盘'
})()

const L = []`,
    )
  }
  writeFileSync(p, s, 'utf8')
  console.log('\n✔ 已改为从 evidence 读')
} else {
  console.log('\n— 无变化')
}

// 验证语法
const after = readFileSync(p, 'utf8')
console.log('\n=== 剩余硬编码 ===')
after.split('\n').forEach((l, i) => {
  if (/159|110 个|8 类|367 焊盘/.test(l)) console.log(`  行 ${i + 1}: ${l.trim().slice(0, 90)}`)
})
