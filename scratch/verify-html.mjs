// 校验生成的 HTML 报告
import { readFileSync } from 'node:fs'

const t = readFileSync('F:/lceda-forge/research/report.html', 'utf8')
console.log('含 DOCTYPE:', t.startsWith('<!doctype html>'))
console.log('无外链资源:', !/https?:\/\//.test(t))
console.log('无 <script>:', !/<script/i.test(t))
console.log('含结论块:', /class="verdict/.test(t))
console.log('含明细表:', /<tbody>/.test(t))
console.log('检查项行数:', (t.match(/<tr class=/g) ?? []).length)
console.log('内联 CSS:', /<style>/.test(t))
console.log('响应式:', /viewport/.test(t))
console.log('打印友好:', /@media print/.test(t))
console.log('大小:', t.length, '字符')
const m = /<div class="verdict[^"]*">([\s\S]*?)<\/div>/.exec(t)
console.log('结论:', m ? m[1].trim().slice(0, 100) : '未找到')
const cards = [...t.matchAll(/<div class="n">(\d+)<\/div><div class="l">([^<]+)<\/div>/g)]
console.log('统计卡:', cards.map((c) => `${c[2]}=${c[1]}`).join(' · '))
