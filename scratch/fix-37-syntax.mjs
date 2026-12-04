// 修 case-37 里被 PowerShell 破坏的断言（模板字面量被吃掉）
import { readFileSync, writeFileSync } from 'node:fs'

const P = 'F:/lceda-forge/test/case-37-fix-closedloop.test.mjs'
let s = readFileSync(P, 'utf8')

// 找出所有被破坏的行（含「ixer 结果应有」但缺反引号/模板）
const badLine = /assert\.equal\(typeof fx\.id, 'string', ixer 结果应有 id：\); assert\.equal\(typeof fx\.applied, 'boolean', ixer 结果应有 applied：\)/g
const good = "assert.equal(typeof fx.id, 'string', 'fixer 结果应有 id'); assert.equal(typeof fx.applied, 'boolean', 'fixer 结果应有 applied')"
const before = (s.match(badLine) ?? []).length
s = s.replace(badLine, good)

// 还有一种：fx.ok !== false 被替换但留下残缺
const bad2 = /assert\.equal\(typeof fx\.id, 'string', [^)]*\); assert\.equal\(typeof fx\.applied, 'boolean', [^)]*\)/g
const before2 = (s.match(bad2) ?? []).length
s = s.replace(bad2, good)

writeFileSync(P, s, 'utf8')
console.log(`修了 ${before + before2} 处`)
console.log('剩余 fx.ok 断言:', (s.match(/fx\.ok/g) ?? []).length)
