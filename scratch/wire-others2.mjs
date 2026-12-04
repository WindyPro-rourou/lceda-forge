// 把 otherPcbFiles 加到各检查器的主 evidence（不只是 skip 分支）
import { readFileSync, writeFileSync } from 'node:fs'

const ROOT = 'F:/lceda-forge'
const log = []

for (const file of ['clearance', 'connectivity', 'courtyard', 'island', 'silkscreen', 'stackup-quality', 'three-w', 'via-dfm']) {
  const P = `${ROOT}/src/checks/${file}.js`
  let s = readFileSync(P, 'utf8')
  const before = s

  // 主 evidence 通常含 `files:` 字段 —— 在它后面加 otherPcbFiles
  const patterns = [
    /files: files\.map\(\(f\) => f\.name\)/g,
    /files: files\.map\(\(f\) => f\.name\),/g,
    /files: \[files\[0\]\.name\]/g,
  ]
  for (const re of patterns) {
    s = s.replace(re, (m) => (m.endsWith(',') ? `${m} otherPcbFiles,` : `${m}, otherPcbFiles`))
  }
  // 兜底：evidence 里任何 `files:` 字段
  if (s === before) {
    s = s.replace(/(\bevidence: \{[^}]*?)\bfiles: ([^,}]+)/, '$1files: $2, otherPcbFiles')
  }

  if (s !== before) { writeFileSync(P, s, 'utf8'); log.push(`✔ ${file}`) }
  else log.push(`— ${file}: 无变化`)
}
console.log(log.join('\n'))
