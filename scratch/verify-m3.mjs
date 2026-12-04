// 验证 M3：id 里含 }|| 时记录不再被静默丢弃
import { parseRecord, findSeparator } from '../src/format/epcb2.js'

// id 里含 }||
const line1 = '{"type":"ATTR","ticket":1,"id":"a}||b"}||{"value":"X"}|'
const r1 = parseRecord(line1)
console.log('场景1（id 含 }||）:', r1 === null ? '✘ 记录被静默丢弃' : `✔ type=${r1.type} id=${r1.id} body=${JSON.stringify(r1.body)}`)

// body 字符串值里含 }||
const line2 = '{"type":"ATTR","ticket":2,"id":"x"}||{"value":"a}||b"}|'
const r2 = parseRecord(line2)
console.log('场景2（body 含 }||）:', r2 === null ? '✘ 丢失' : `✔ id=${r2.id} body=${JSON.stringify(r2.body)}`)

// 转义引号
const line3 = '{"type":"ATTR","ticket":3,"id":"a\\"}||b"}||{"v":1}|'
const r3 = parseRecord(line3)
console.log('场景3（转义引号）:', r3 === null ? '✘ 丢失' : `✔ id=${r3.id}`)

// 正常记录不回归
const line4 = '{"type":"LINE","ticket":4,"id":"l1"}||{"netName":"GND","layerId":1}|'
const r4 = parseRecord(line4)
console.log('场景4（正常）:', r4 === null ? '✘ 回归' : `✔ type=${r4.type} net=${r4.body?.netName}`)

// 墓碑
const line5 = '{"type":"LINE","ticket":5,"id":"l2"}||'
const r5 = parseRecord(line5)
console.log('场景5（墓碑）:', r5 === null ? '✘' : `✔ tombstone=${r5.tombstone}`)

// 无分隔符
console.log('场景6（无分隔符）:', parseRecord('garbage') === null ? '✔ 返回 null' : '✘')

console.log('\nfindSeparator:')
for (const [t, want] of [
  ['{"a":1}||{"b":2}', 7],
  ['{"id":"a}||b"}||{}', 15],
  ['no sep here', -1],
  ['{"a":"x"}', -1],
]) {
  const got = findSeparator(t)
  console.log(`  ${JSON.stringify(t).padEnd(26)} → ${String(got).padEnd(4)} 期望 ${want}  ${got === want ? '✔' : '✘'}`)
}
