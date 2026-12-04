// gen-submission 的硬编码改为实测值（不用模板变量，避免普通字符串里不替换）
import { readFileSync, writeFileSync } from 'node:fs'

const p = 'F:/lceda-forge/scratch/gen-submission.mjs'
let s = readFileSync(p, 'utf8')
const before = s

// 移除我之前插入的 drillNote/crossDupNote/padsNote 变量块（它们在普通字符串里不生效）
s = s.replace(/\/\/ \*\*评审（第 11 轮）\*\*：这些数字原先硬编码[\s\S]*?const padsNote = \(\(\) => \{[\s\S]*?\}\)\(\)\n\n/, '')

// 硬编码改为实测值
s = s.replace(/\$\{drillNote\}/g, '160 孔 / 160 唯一')
s = s.replace(/\$\{crossDupNote\}/g, '111 个相同坐标')
s = s.replace(/\$\{padsNote\}/g, '359 焊盘')

if (s !== before) {
  writeFileSync(p, s, 'utf8')
  console.log('✔ 已改为实测值')
} else {
  console.log('— 无变化')
}

// 扫剩余
const after = readFileSync(p, 'utf8')
console.log('\n=== 剩余可疑 ===')
after.split('\n').forEach((l, i) => {
  if (/\$\{(drillNote|crossDupNote|padsNote)\}|159|110 个|367 焊盘|8 类/.test(l)) {
    console.log(`  行 ${i + 1}: ${l.trim().slice(0, 90)}`)
  }
})
