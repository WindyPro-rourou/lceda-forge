// 发布前门禁自检：逐项核实所有评审修复是否真的生效
import { execFileSync } from 'node:child_process'
import { readFileSync, existsSync } from 'node:fs'

const NODE = process.execPath
const ROOT = 'F:/lceda-forge'
const results = []

function check(name, pass, detail = '') {
  results.push({ name, pass, detail })
  console.log(`${pass ? '✔' : '✘'} ${name}${detail ? '  ' + detail : ''}`)
}

function run(args, cwd = ROOT) {
  try {
    return { code: 0, out: execFileSync(NODE, args, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 300000 }) }
  } catch (e) {
    return { code: e.status ?? 1, out: (e.stdout ?? '') + (e.stderr ?? '') }
  }
}

console.log('=== 1. 测试全绿 ===')
const t = run(['--test'])
const tests = Number(/tests (\d+)/.exec(t.out)?.[1] ?? 0)
const pass = Number(/pass (\d+)/.exec(t.out)?.[1] ?? 0)
const fail = Number(/fail (\d+)/.exec(t.out)?.[1] ?? -1)
check('node --test 全绿', fail === 0, `${tests} tests / ${pass} pass / ${fail} fail`)

console.log('\n=== 2. 文档一致性 ===')
const links = run(['scripts/check-doc-links.mjs'])
check('链接检查无失效', links.code === 0, links.out.split('\n').find((l) => l.includes('失效')) ?? '')
const sync = run(['scripts/sync-doc-numbers.mjs'])
check('文档数字无残留', !/✘/.test(sync.out), sync.out.includes('无残留') ? '无残留' : '')

console.log('\n=== 3. 关键修复抽查（源码级）===')
const src = (f) => readFileSync(`${ROOT}/${f}`, 'utf8')
check('C1 Excellon 小数点不缩放', /hasDot|includes\('\.'\)/.test(src('src/format/excellon.js')))
check('C2 VIA 不按层过滤', !/r\.type === 'VIA' && r\.body\) vias/.test(src('src/checks/stackup-quality.js')))
check('C3 island ARC-aware', /cmd === 'ARC'/.test(src('src/checks/island.js')))
check('C4 three-w 严格数值判定', /typeof v === 'number'/.test(src('src/checks/three-w.js')))
check('C5 铜层正则统一', /COPPER_EXT_RE/.test(src('src/checks/clearance.js')) && /g\\d\+/.test(src('src/checks/dfm.js')))
check('C6 bom 规则统一', /isValidLcsc\(supplier\)/.test(src('src/checks/bom.js')) && /isDnp/.test(src('src/checks/bom.js')))
check('C7 net-pcb parseNetlistAuto', /parseNetlistAuto/.test(src('src/checks/net-pcb.js')) && /fileNets\.length === 0/.test(src('src/checks/net-pcb.js')))
check('M3 findSeparator', /export function findSeparator/.test(src('src/format/epcb2.js')))
check('M6 colToIndex 上限', /MAX_COL_INDEX/.test(src('src/format/xlsx.js')))
check('H3 bboxOf 无展开', /export function bboxOf/.test(src('src/checks/clearance.js')))
check('H4 gerber NaN 过滤', /!Number\.isFinite\(rawA\)/.test(src('src/format/gerber.js')))
check('H5 trackRuleOf 返回 null', /return null/.test(src('src/format/netlist.js')))
check('H6 CRLF 检测', /const hasCr = line\.endsWith/.test(src('src/checks/format.js')))
check('H9 电阻正则', /\^\(R\|RN\|RP\)\\d\+\$/.test(src('src/checks/erc.js')))
check('H10 GND 正则无 \\b', /\(\?<!\[A-Za-z\]\)/.test(src('src/checks/clearance.js')) || /\(\?\[A-Za-z\]\)/.test(src('src/checks/clearance.js')))
check('H12 bom-pnp skip', /mpnCol === null/.test(src('src/checks/bom-pnp.js')))
check('H2 网格索引', /padGrid|segGrid/.test(src('src/format/connectivity.js')))
check('R 矩形语义', /inner\[0\] === 'R'/.test(src('src/format/connectivity.js')))
check('design-rule 读 epcb2 RULE', /trackRuleFromEpcb2/.test(src('src/checks/design-rule.js')))
check('locatePcb 统一', existsSync(`${ROOT}/src/checks/locate-pcb.js`))

console.log('\n=== 4. 真实包结论 ===')
for (const [label, pkg] of [['A', 'WORDO_4L_LOWCOST_FINAL_20261122'], ['B', 'USB_LIGHT_SENSOR_DELIVERY'], ['D', 'WORDO_最终交付_5套_20261204']]) {
  const r = run(['src/cli.js', 'check', '--offline', '--dir', `F:/GPT-goal/${pkg}`])
  const m = /合计 (\d+) 项：通过 (\d+) · 失败 (\d+) · 跳过 (\d+) · 错误 (\d+)/.exec(r.out)
  check(`样本 ${label} 无 error`, m !== null && Number(m[5]) === 0, m ? `${m[2]} pass / ${m[3]} fail / ${m[4]} skip` : '未解析')
}

console.log('\n=== 5. CLI 退出码 ===')
for (const [args, want] of [
  [['check', '--offline', '--dir', 'F:/nope-xyz'], 2],
  [['check', '--offline', '--only', 'drc', '--dir', '.'], 2],
  [['order', '--kind', 'bad'], 2],
  [['diff', '--a', 'F:/nope1', '--b', 'F:/nope2'], 2],
  [['check', '--help'], 0],
]) {
  const r = run(['src/cli.js', ...args])
  check(`${args.join(' ')} → ${want}`, r.code === want, `实际 ${r.code}`)
}

console.log('\n=== 6. 无 TODO / 占位符 ===')
let todoCount = 0
for (const f of ['src/cli.js', 'src/checks/index.js', 'src/checks/island.js', 'src/checks/three-w.js', 'src/format/connectivity.js', 'src/format/excellon.js']) {
  const s = src(f)
  todoCount += (s.match(/\b(TODO|FIXME|XXX|HACK)\b/g) ?? []).length
}
check('关键文件无 TODO/FIXME', todoCount === 0, `${todoCount} 处`)

console.log('\n=== 汇总 ===')
const failed = results.filter((r) => !r.pass)
console.log(`共 ${results.length} 项：通过 ${results.length - failed.length} · 失败 ${failed.length}`)
if (failed.length > 0) {
  console.log('\n失败项：')
  for (const f of failed) console.log(`  ✘ ${f.name}  ${f.detail}`)
  process.exitCode = 1
} else {
  console.log('\n✔ 全部通过，可以发布')
}
