// 验证 H6：CRLF 是否被检出（旧实现是死代码）
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import * as format from '../src/checks/format.js'

const dir = mkdtempSync(join(tmpdir(), 'crlf-verify-'))
const good = '{"type":"DOCHEAD","ticket":0}||{"docType":"PCB","uuid":"p"}|\n'
  + '{"type":"META","ticket":1,"id":"META"}||{"title":"T"}|\n'
writeFileSync(join(dir, 'lf.epcb2'), good, 'utf8')
writeFileSync(join(dir, 'crlf.epcb2'), good.replace(/\n/g, '\r\n'), 'utf8')

for (const f of ['lf.epcb2', 'crlf.epcb2']) {
  const r = await format.run({ cwd: dir, only: f })
  const crlf = (r.findings ?? []).filter((x) => /CRLF/.test(x.message ?? ''))
  console.log(`  ${f.padEnd(12)} → ${r.status} | ${r.summary}`)
  console.log(`    CRLF findings: ${crlf.length}${crlf.length > 0 ? ' → ' + crlf[0].message : ''}`)
}
rmSync(dir, { recursive: true, force: true })
