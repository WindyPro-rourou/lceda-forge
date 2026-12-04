// 修 case-32：evidence.violations 是数组（明细），统计数字在 stats.violations
import { readFileSync, writeFileSync } from 'node:fs'

const P = 'F:/lceda-forge/test/case-32-three-w.test.mjs'
let s = readFileSync(P, 'utf8')

// r.evidence.violations 是明细数组；统计数字是 r.evidence.violations.length
// 但 stats 里也有 violations（数字）—— spread 时 stats 先、violations 数组后覆盖了它
// 所以数字取 evidence.violations.length
s = s.split('r.evidence.violations, 0').join('r.evidence.violations.length, 0')
s = s.split('r.evidence.violations, 1').join('r.evidence.violations.length, 1')
s = s.split("assert.equal(r.evidence.violations, 0, '差分对不适用 3W')").join("assert.equal(r.evidence.violations.length, 0, '差分对不适用 3W')")
s = s.split("assert.equal(r.evidence.violations, 0, '普通信号只需 2W，不报 3W')").join("assert.equal(r.evidence.violations.length, 0, '普通信号只需 2W，不报 3W')")
s = s.split("assert.equal(r.evidence.violations, 0, '15mil 中心距正好满足 3W')").join("assert.equal(r.evidence.violations.length, 0, '15mil 中心距正好满足 3W')")

writeFileSync(P, s, 'utf8')
console.log('✔ 已修 case-32 断言')
console.log('  剩余 r.evidence.violations, 数字 断言:', (s.match(/r\.evidence\.violations, \d/g) ?? []).length)
