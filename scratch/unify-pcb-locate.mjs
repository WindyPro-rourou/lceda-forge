// 统一 8 个检查器：只分析主 .epcb2（评审 deepseek 3.3：多份时统计量翻倍）
import { readFileSync, writeFileSync } from 'node:fs'

const ROOT = 'F:/lceda-forge'
const log = []

/**
 * 把 `for (const f of files.filter(...epcb2...))` 的模式改成「只取主文件」。
 *
 * 注意：各检查器的循环体结构不同，这里只改**文件列表的取法**，
 * 让循环跑一次而不是多次（语义等价，但统计量不再翻倍）。
 */
function patchChecker(file, opts) {
  const P = `${ROOT}/src/checks/${file}`
  let s = readFileSync(P, 'utf8')
  const before = s

  // 1) 加 import
  if (!s.includes('locatePcb')) {
    s = s.replace(
      /(import \{ scanFiles \} from '\.\/deliverable\.js')/,
      `$1\nimport { locatePcb } from './locate-pcb.js'`,
    )
    if (!s.includes("from './locate-pcb.js'")) {
      // 兜底：加在最后一个 import 后
      const lastImport = [...s.matchAll(/^import .*$/gm)].pop()
      if (lastImport) {
        const pos = lastImport.index + lastImport[0].length
        s = s.slice(0, pos) + "\nimport { locatePcb } from './locate-pcb.js'" + s.slice(pos)
      }
    }
  }

  // 2) 替换文件列表取法
  for (const [a, b] of opts.replacements) {
    if (s.includes(a)) s = s.split(a).join(b)
    else log.push(`⚠ ${file}: 未找到 ${JSON.stringify(a.slice(0, 60))}`)
  }

  if (s !== before) { writeFileSync(P, s, 'utf8'); log.push(`✔ ${file}`) }
  else log.push(`— ${file}: 无变化`)
}

// 各检查器的 epcb2 列表取法（从 grep 结果看都是同一个模式）
const STD = `files.filter((f) => extname(f.name).toLowerCase() === '.epcb2')`
const NEW = `(() => { const p = locatePcb(cwd, config?.pcbFile, files); return p === null ? [] : [p]; })()`

patchChecker('clearance.js', { replacements: [[STD, NEW]] })
patchChecker('connectivity.js', { replacements: [[STD, NEW]] })
patchChecker('courtyard.js', { replacements: [[STD, NEW]] })
patchChecker('island.js', { replacements: [[STD, NEW]] })
patchChecker('silkscreen.js', { replacements: [[STD, NEW]] })
patchChecker('stackup-quality.js', { replacements: [[STD, NEW]] })
patchChecker('three-w.js', { replacements: [[STD, NEW]] })
patchChecker('via-dfm.js', { replacements: [[STD, NEW]] })

console.log(log.join('\n'))
