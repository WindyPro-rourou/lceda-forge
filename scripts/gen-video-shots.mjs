// 生成演示视频的镜头配置（真实命令 + 字幕），供 scripts/gen-demo-video.py 渲染
import { writeFileSync } from 'node:fs'

const ROOT = 'F:/lceda-forge'
const REAL = 'F:/GPT-goal/WORDO_4L_LOWCOST_FINAL_20261122'

const shots = [
  {
    title: '① 痛点：画完了不知道能不能打样',
    desc: 'DRC 全绿 ≠ 能打样',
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
    cmd: 'node src/cli.js check --offline --only connectivity,courtyard,drill-dedup --dir <真实交付包>',
    args: ['src/cli.js', 'check', '--offline', '--only', 'connectivity,courtyard,drill-dedup', '--dir', REAL],
    subtitle: 'DRC 的 Connection 只比对网表，不查焊盘有没有真连上铜 —— 这里查出 9 个 GND 焊盘悬空',
    duration: 12,
  },
  {
    title: '④ 从「发现问题」到「解决问题」',
    desc: 'check → fix → recheck → export → cart → order',
    cmd: 'node src/cli.js pipeline --offline --dir <真实交付包> --out ./out --sets 5',
    args: ['src/cli.js', 'pipeline', '--offline', '--dir', REAL, '--out', 'F:/lceda-forge/research/video-pl', '--sets', '5'],
    subtitle: '阻断项未清零 → 判「暂不可提交 ✘」并列出 connectivity —— 工具不会对有断网的板子放行',
    duration: 12,
  },
  {
    title: '⑤ 电路生成：不让模型直接吐坐标',
    desc: '电路描述 → 自动布局 → 官方 API 代码',
    cmd: 'node src/cli.js generate --spec examples/led.json --out ./generated',
    args: ['src/cli.js', 'generate', '--spec', 'examples/led.json', '--out', 'F:/lceda-forge/research/video-gen'],
    subtitle: '带碰撞检测与 ERC 预警，产物是官方 eda.* API 代码',
    duration: 9,
  },
  {
    title: '⑥ 质量保证：547 个断言',
    desc: '15 轮交叉评审 · 46+ 个真实缺陷',
    cmd: 'npm run release:gate   # test + check + sync:docs',
    args: ['--test', 'test/*.test.mjs'],
    // node --test 输出 555 行（逐个断言），只保留末尾汇总（结论在最后）
    tail: 8,
    subtitle: '全部开源 · MIT 许可 · 欢迎复现',
    duration: 9,
  },
]

writeFileSync(`${ROOT}/scratch/video-shots.json`, JSON.stringify(shots, null, 2), 'utf8')
console.log(`✔ 生成 ${shots.length} 个镜头配置 → scratch/video-shots.json`)
for (const [i, s] of shots.entries()) console.log(`  ${i + 1}. ${s.title}`)
