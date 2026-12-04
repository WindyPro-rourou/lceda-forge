// 让 8 个检查器把 locatePcb 的 others 写进 evidence（评审 HIGH-4：others 是死代码）
import { readFileSync, writeFileSync } from 'node:fs'

const ROOT = 'F:/lceda-forge'
const log = []

/**
 * 各检查器都在 evidence 里记录了 files（主文件名）。
 * 在那之后追加 others 字段。
 */
for (const file of ['clearance', 'connectivity', 'courtyard', 'island', 'silkscreen', 'stackup-quality', 'three-w', 'via-dfm']) {
  const P = `${ROOT}/src/checks/${file}.js`
  let s = readFileSync(P, 'utf8')
  const before = s

  // 找到 `const files = (() => { ... })()` 块，在其后加 others 提取
  const marker = /const files = \(\(\) => \{[\s\S]*?\}\)\(\)/
  const m = marker.exec(s)
  if (m === null) { log.push(`⚠ ${file}: 找不到 files 块`); continue }

  const addition = `
  // **评审 HIGH-4**：locatePcb 的 others（未被分析的其它 .epcb2）此前是死代码，
  // 用户看不到「还有另一份没分析」。这里真正写进 evidence。
  const otherPcbFiles = (() => {
    const all = scanFiles(cwd)
    const main = locatePcb(cwd, config?.pcbFile, all)
    return main?.others ?? []
  })()`

  s = s.slice(0, m.index + m[0].length) + addition + s.slice(m.index + m[0].length)

  // 在 evidence 里加 otherPcbFiles
  // 匹配 evidence: { ... } 里的第一个字段
  const ev = /evidence: \{/
  const em = ev.exec(s.slice(m.index + m[0].length))
  if (em !== null) {
    const pos = m.index + m[0].length + em.index + em[0].length
    s = s.slice(0, pos) + ' otherPcbFiles,' + s.slice(pos)
  } else {
    log.push(`⚠ ${file}: 找不到 evidence`)
  }

  if (s !== before) { writeFileSync(P, s, 'utf8'); log.push(`✔ ${file}`) }
  else log.push(`— ${file}: 无变化`)
}

console.log(log.join('\n'))
