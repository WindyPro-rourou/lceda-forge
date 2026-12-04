// 验证 C3（xlsx 自闭合吞格）+ M6（colToIndex 内存耗尽）
import { parseSheet, colToIndex } from '../src/format/xlsx.js'

const shared = []
const q = String.fromCharCode(34) // "

// 场景 1：自闭合在中间，后面有值 —— 旧实现会把 999 错位到 B 列
const xml1 = `<row r=${q}1${q}><c r=${q}A1${q}><v>R1</v></c><c r=${q}B1${q}/><c r=${q}C1${q}><v>999</v></c></row>`
const r1 = parseSheet(xml1, shared)[0]
console.log('场景1（自闭合在中间）:', JSON.stringify(r1))
console.log('  期望: ["R1","","999"]', r1.length === 3 && r1[2] === '999' ? '✔' : '✘')

// 场景 2：立创编号列丢失
const xml2 = `<row r=${q}2${q}><c r=${q}A2${q}><v>C1</v></c><c r=${q}B2${q}/><c r=${q}C2${q}><v>C1525</v></c></row>`
const r2 = parseSheet(xml2, shared)[0]
console.log('场景2（立创编号列）:', JSON.stringify(r2))
console.log('  期望: ["C1","","C1525"]', r2.length === 3 && r2[2] === 'C1525' ? '✔' : '✘')

// 场景 3：M6 超限列 —— 旧实现会分配 1.4 亿个空字符串
const xml3 = `<row r=${q}3${q}><c r=${q}A3${q}><v>x</v></c><c r=${q}ZZZZZZZZZZ3${q}><v>y</v></c></row>`
const t0 = Date.now()
const r3 = parseSheet(xml3, shared)[0]
console.log('场景3（超限列）:', JSON.stringify(r3), `耗时 ${Date.now() - t0}ms`)
console.log('  期望不耗内存', r3.length === 1 ? '✔' : '✘')

// 场景 4：正常有内容的单元格
const xml4 = `<row r=${q}4${q}><c r=${q}A4${q}><v>1</v></c><c r=${q}B4${q}></c><c r=${q}C4${q}><v>3</v></c></row>`
const r4 = parseSheet(xml4, shared)[0]
console.log('场景4（空但非自闭合）:', JSON.stringify(r4))
console.log('  期望: ["1","","3"]', r4.length === 3 && r4[2] === '3' ? '✔' : '✘')

console.log('\ncolToIndex:')
for (const [input, want] of [['A', 0], ['B', 1], ['Z', 25], ['AA', 26], ['XFD', 16383], ['ZZZZZZZZZZ', -1], ['', -1], ['1', -1]]) {
  const got = colToIndex(input)
  console.log(`  ${JSON.stringify(input).padEnd(14)} = ${String(got).padEnd(8)} 期望 ${want}  ${got === want ? '✔' : '✘'}`)
}
