// 验证第 9 轮评审发现的安全性缺陷已修：在线模式下 drc 阻断不再被吞掉
import { runPipeline, BLOCKING, RECHECK_RUNS } from '../src/fix/pipeline.js'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

console.log('BLOCKING:', [...BLOCKING].join(','))
console.log('RECHECK_RUNS:', [...RECHECK_RUNS].join(','))
console.log('复检不跑的 api 类:', [...BLOCKING].filter((id) => !RECHECK_RUNS.has(id)).join(','))

const dir = 'F:/GPT-goal/WORDO_4L_LOWCOST_FINAL_20261122'
const out = mkdtempSync(join(tmpdir(), 'pl-drc-'))

// mock connector：DRC 返回 42 条违规
const conn = {
  tier: 'mock',
  async invoke(code) {
    if (/drc|DRC/i.test(code)) {
      return { ok: true, result: JSON.stringify({ violations: Array.from({ length: 42 }, (_, i) => ({ type: 'Clearance', message: `违规 ${i}` })) }) }
    }
    return { ok: true, result: JSON.stringify({ pcbNets: [], text: '' }) }
  },
  async doctor() { return { ok: true, tier: 'mock' } },
  close() {},
}

const r = await runPipeline({ dir, out, connector: conn, offline: false, sets: 5 })
const check = r.stages.find((s) => s.id === 'check')
const recheck = r.stages.find((s) => s.id === 'recheck')

console.log('\nCHECK blocking  :', (check?.blocking ?? []).join(',') || '(无)')
console.log('RECHECK ids     :', (recheck?.detail ?? []).map((d) => d.id).join(','))
console.log('VERDICT blocking:', r.verdict.blocking.join(',') || '(无)')
console.log('VERDICT ready   :', r.verdict.ready)
console.log('VERDICT reason  :', r.verdict.reason)

const drcInCheck = (check?.blocking ?? []).includes('drc')
const drcInVerdict = r.verdict.blocking.includes('drc')
console.log('\n=== 判定 ===')
console.log(`  drc 在初次检查里阻断: ${drcInCheck}`)
console.log(`  drc 在最终 verdict 里: ${drcInVerdict}  ${drcInVerdict ? '✔ 不再被吞' : '✘ 仍被吞掉'}`)
if (drcInCheck && !drcInVerdict) {
  console.log('  ✘ 安全性缺陷未修')
  process.exitCode = 1
} else {
  console.log('  ✔ 修复有效')
}
rmSync(out, { recursive: true, force: true })
