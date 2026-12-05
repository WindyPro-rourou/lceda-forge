// 生成演示视频的镜头配置（真实命令 + 字幕），供 scripts/gen-demo-video.py 渲染
//
// **换机可跑**（评审 P6）：ROOT 用 import.meta.dirname 推导，REAL 用环境变量或降级到夹具。
import { writeFileSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
// 真实交付包：优先用环境变量 LCEDA_REAL_PKG，否则用仓库内夹具（评委可复现）
const REAL = process.env.LCEDA_REAL_PKG
  ?? (existsSync('F:/GPT-goal/WORDO_4L_LOWCOST_FINAL_20261122') ? 'F:/GPT-goal/WORDO_4L_LOWCOST_FINAL_20261122' : null)
const FIXTURE = join(ROOT, 'test-fixtures/drill-duplicate')

const shots = [
  {
    title: '① 痛点：画完了不知道能不能打样',
    desc: '面向硬件工程师 · 打样前自检 · DRC 全绿 ≠ 能打样',
    cmd: 'node src/cli.js check --demo --scenario fail',
    args: ['src/cli.js', 'check', '--demo', '--scenario', 'fail'],
    subtitle: 'DRC 2 条违规 · 网表缺 1 个网络 · BOM 缺立创编号 —— 任何一条，板厂都会退单',
    duration: 10,
  },
  {
    title: '② 是什么：25 项自动校验，一条命令',
    desc: '纯 Node.js · 零运行时依赖 · 可进 CI',
    cmd: 'node src/cli.js check --demo',
    args: ['src/cli.js', 'check', '--demo'],
    subtitle: '25 项校验 · 不装 EDA 也能跑 · git clone 即可复现',
    duration: 8,
  },
  {
    title: '③ 官方 DRC 查不出来的那一类',
    desc: '焊盘级物理连通性 · 元件本体重叠 · 重复钻孔',
    cmd: REAL
      ? 'node src/cli.js check --offline --only connectivity,courtyard,drill-dedup --dir <真实交付包>'
      : 'node src/cli.js check --offline --only drill-dedup --dir test-fixtures/drill-duplicate',
    args: REAL
      ? ['src/cli.js', 'check', '--offline', '--only', 'connectivity,courtyard,drill-dedup', '--dir', REAL]
      : ['src/cli.js', 'check', '--offline', '--only', 'drill-dedup', '--dir', FIXTURE],
    subtitle: 'DRC 的 Connection 只比对网表，不查焊盘有没有真连上铜',
    duration: 12,
  },
  {
    title: '④ 从「发现问题」到「解决问题」',
    desc: 'check → fix → recheck → export → cart → order',
    cmd: REAL
      ? 'node src/cli.js pipeline --offline --dir <真实交付包> --out ./out --sets 5'
      : 'node src/cli.js pipeline --offline --dir test-fixtures/drill-duplicate --out ./out --sets 5',
    args: REAL
      ? ['src/cli.js', 'pipeline', '--offline', '--dir', REAL, '--out', './out', '--sets', '5']
      : ['src/cli.js', 'pipeline', '--offline', '--dir', FIXTURE, '--out', './out', '--sets', '5'],
    subtitle: '阻断项未清零 → 判「暂不可提交 ×」并列出具体阻断项 —— 工具不会放行有问题的板子',
    duration: 12,
  },
  {
    title: '⑤ 电路生成：不让模型直接吐坐标',
    desc: '电路描述 → 自动布局 → 官方 API 代码',
    cmd: 'node src/cli.js generate --spec examples/led.json --out ./generated',
    args: ['src/cli.js', 'generate', '--spec', 'examples/led.json', '--out', './generated'],
    subtitle: '带碰撞检测与 ERC 预警，产物是官方 eda.* API 代码',
    duration: 9,
  },
  {
    title: '⑥ 质量保证与现有限制',
    desc: '547 个断言 · 15 轮交叉评审 · 46+ 个真实缺陷',
    cmd: 'npm run release:gate   # test + check + sync:docs',
    // **CI 教训**：Node 20 不支持 glob → 走 run-tests.mjs
    args: ['scripts/run-tests.mjs'],
    tail: 8,
    subtitle: '现有限制：离线模式跳过 export/下单；drc/netlist/bom 需连 EDA；真实交付包因含客户数据未公开',
    duration: 10,
  },
]

// 写到仓库内非忽略目录（**评审 P6**：scratch/ 被 gitignore，clone 出来的仓库没有 shots.json）
writeFileSync(join(ROOT, 'docs/video-shots.json'), JSON.stringify(shots, null, 2), 'utf8')
console.log(`✔ 生成 ${shots.length} 个镜头配置 → docs/video-shots.json`)
console.log(`  真实交付包: ${REAL ?? '（未找到，用 test-fixtures 夹具 —— 评委可复现）'}`)
for (const [i, s] of shots.entries()) console.log(`  ${i + 1}. ${s.title}`)
