// 修 docs 里 PowerShell 污染留下的 `n 残留
import { readFileSync, writeFileSync } from 'node:fs'

const BT = String.fromCharCode(96) // 反引号
const PATTERN = BT + 'n'

for (const f of ['docs/VIDEO-SCRIPT.md', 'docs/COMPATIBILITY.md']) {
  const p = 'F:/lceda-forge/' + f
  let s = readFileSync(p, 'utf8')
  const before = s.split(PATTERN).length - 1
  if (before === 0) { console.log(f + ': 无需修'); continue }

  // 「…| `n| …」这类表格行：反引号 n 应该是换行
  s = s.split(PATTERN + '|').join('\n|')
  s = s.split(PATTERN).join('\n')
  writeFileSync(p, s, 'utf8')
  const after = s.split(PATTERN).length - 1
  console.log(f + ': 修掉 ' + (before - after) + ' 处，剩余 ' + after)
}
