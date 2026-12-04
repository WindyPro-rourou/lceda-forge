// 验证 C6：bom（api）与 bom-file（离线）判定是否真正一致
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import * as api from '../src/checks/bom.js'
import * as file from '../src/checks/bom-file.js'

const H = 'No.\tQuantity\tComment\tDesignator\tFootprint\tValue\tSupplier Part\tSupplier'
const cases = [
  ['正常', '1\t2\t1kΩ\tR1\tR0603\t1kΩ\tC21190\tLCSC'],
  ['DNP+坏编号', '1\t0\t100nF\tC7\tC0603\t100nF\tBADCODE\tLCSC'],
  ['DNP+空编号', '1\t0\t100nF\tC7\tC0603\t100nF\t\tLCSC'],
  ['DNP空数量+坏编号', '1\t\t100nF\tC7\tC0603\t100nF\tBADCODE\tLCSC'],
  ['负数量', '1\t-5\t100nF\tC7\tC0603\t100nF\tC14663\tLCSC'],
  ['非数字数量', '1\tabc\t100nF\tC7\tC0603\t100nF\tC14663\tLCSC'],
  ['合计行(有Comment)', '1\t105\t合计\t\t\t\t\t'],
  ['合计行(全空)', '1\t105\t\t\t\t\t\t'],
  ['组合编号', '1\t105\t100nF\tC7\tC0603\t100nF\tC17414(100)+C2907219(5)\tLCSC'],
  ['缺位号', '1\t1\t100nF\t\tC0603\t100nF\tC14663\tLCSC'],
  ['坏编号', '1\t1\t100nF\tC7\tC0603\t100nF\tBADCODE\tLCSC'],
  ['正常+DNP混装', '1\t2\t1kΩ\tR1\tR0603\t1kΩ\tC21190\tLCSC\n2\t0\t100nF\tC7\tC0603\t100nF\tC14663\tLCSC'],
]

let diff = 0
for (const [name, row] of cases) {
  const csv = `${H}\n${row}\n`
  const dir = mkdtempSync(join(tmpdir(), 'c6-'))
  writeFileSync(join(dir, 'BOM.csv'), csv, 'utf8')
  // mock connector：返回 BOM 文本
  const conn = { invoke: async () => ({ ok: true, result: JSON.stringify({ text: csv }) }) }
  const a = await api.run(conn)
  const f = await file.run({ cwd: dir })
  const same = a.status === f.status
  if (!same) diff += 1
  console.log(`  ${same ? '✔' : '✘'} ${name.padEnd(20)} api=${a.status.padEnd(5)} file=${f.status}`)
  if (!same) {
    console.log(`     api findings: ${JSON.stringify(a.findings.map((x) => x.message))}`)
    console.log(`     file findings: ${JSON.stringify(f.findings.map((x) => x.message))}`)
  }
  rmSync(dir, { recursive: true, force: true })
}
console.log(`\n不一致: ${diff} / ${cases.length}  ${diff === 0 ? '✔ 规则真正统一' : '✘ 仍有分歧'}`)
