// 统一 8 个检查器：只分析主 .epcb2（评审 deepseek 3.3：多份时统计量翻倍）
import { readFileSync, writeFileSync } from 'node:fs'

const ROOT = 'F:/lceda-forge'
const log = []

const OLD = `const files = scanFiles(cwd).filter((f) => extname(f.name).toLowerCase() === '.epcb2')`
const NEW = `// **评审 deepseek 3.3**：目录里有多份 .epcb2 时若全部遍历，统计量会翻倍
  // （实测 WORDO 报 144 网络/718 焊盘/2386 线段，真值 72/359/1193）。
  // 统一用 locatePcb 只分析主文件（标准工程布局优先，其次取最大文件）。
  const files = (() => {
    const all = scanFiles(cwd)
    const main = locatePcb(cwd, config?.pcbFile, all)
    if (main === null) return []
    return [main]
  })()`

for (const file of ['clearance', 'connectivity', 'courtyard', 'island', 'silkscreen', 'stackup-quality', 'three-w', 'via-dfm']) {
  const P = `${ROOT}/src/checks/${file}.js`
  let s = readFileSync(P, 'utf8')
  const before = s

  // 1) 替换文件列表取法
  if (s.includes(OLD)) s = s.replace(OLD, NEW)
  else log.push(`⚠ ${file}: 未找到标准模式`)

  // 2) 加 import
  if (!s.includes("from './locate-pcb.js'")) {
    const m = /import \{ scanFiles \} from '\.\/deliverable\.js'/.exec(s)
    if (m) {
      s = s.slice(0, m.index + m[0].length) + "\nimport { locatePcb } from './locate-pcb.js'" + s.slice(m.index + m[0].length)
    } else {
      const last = [...s.matchAll(/^import .*$/gm)].pop()
      if (last) {
        const pos = last.index + last[0].length
        s = s.slice(0, pos) + "\nimport { locatePcb } from './locate-pcb.js'" + s.slice(pos)
      } else log.push(`⚠ ${file}: 找不到 import 位置`)
    }
  }

  if (s !== before) { writeFileSync(P, s, 'utf8'); log.push(`✔ ${file}`) }
  else log.push(`— ${file}: 无变化`)
}

console.log(log.join('\n'))
