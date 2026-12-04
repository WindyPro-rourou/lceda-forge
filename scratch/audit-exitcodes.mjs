// 自查：CLI 退出码与错误处理的一致性
import { execFileSync } from 'node:child_process'

const NODE = 'F:/dsh-admited/resources/runtime/primary-runtime/dependencies/node/bin/node.exe'
const ROOT = 'F:/lceda-forge'

function run(args) {
  try {
    const out = execFileSync(NODE, ['src/cli.js', ...args], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 120000 })
    return { code: 0, out: out.trim().slice(-300) }
  } catch (e) {
    return { code: e.status ?? '?', out: ((e.stdout ?? '') + (e.stderr ?? '')).trim().slice(-300) }
  }
}

const cases = [
  { name: '无参数（应显示帮助，退出 0 或 2）', args: [] },
  { name: '未知命令（应退出 2）', args: ['nosuchcmd'] },
  { name: 'help（应退出 0）', args: ['help'] },
  { name: 'list（应退出 0）', args: ['list'] },
  { name: 'check --demo（应退出 0）', args: ['check', '--demo'] },
  { name: 'check --demo --scenario fail（应退出 1）', args: ['check', '--demo', '--scenario', 'fail'] },
  { name: 'check 不存在的目录（应退出 2）', args: ['check', '--offline', '--dir', 'F:/nonexistent-xyz'] },
  { name: 'check --only 不存在的检查器（应退出 2）', args: ['check', '--offline', '--only', 'nosuchcheck', '--dir', 'test-fixtures/drill-duplicate'] },
  { name: 'check 未知选项（应退出 2）', args: ['check', '--nosuchflag'] },
  { name: 'cost 缺 --dir（应退出 2）', args: ['cost'] },
  { name: 'diff 缺 --a/--b（应退出 2）', args: ['diff'] },
  { name: 'order --kind 非法值（应退出 2）', args: ['order', '--kind', 'nosuchkind'] },
  { name: 'generate 缺 --spec（应退出 2）', args: ['generate'] },
  { name: 'check --offline 真实包（应退出 1，因有真实缺陷）', args: ['check', '--offline', '--dir', 'F:/GPT-goal/WORDO_4L_LOWCOST_FINAL_20261122'] },
]

console.log('=== CLI 退出码审查 ===')
console.log('期望：0=成功/全通过，1=有检查失败，2=环境或用法错误\n')
let issues = 0
for (const c of cases) {
  const r = run(c.args)
  const expect = /应退出 (\d)/.exec(c.name)
  const want = expect ? Number(expect[1]) : null
  const ok = want === null || r.code === want
  if (!ok) issues += 1
  console.log(`${ok ? '✔' : '✘'} ${c.name}`)
  console.log(`    实际退出码: ${r.code}${want !== null && !ok ? `  期望: ${want}` : ''}`)
  if (!ok || r.code !== 0) console.log(`    输出尾: ${r.out.split('\n').slice(-2).join(' | ').slice(0, 160)}`)
}
console.log(`\n退出码问题数: ${issues}`)
