// 探测 magpie gateway 可用模型（不打印密钥）
import { readFileSync } from 'node:fs'

const raw = readFileSync('F:/dsh-admited/data/dsh-home/.credentials.yaml', 'utf8')
const m = /MAGPIE_GATEWAY_KEY:\s*(\S+)/.exec(raw)
const key = m ? m[1].replace(/["']/g, '') : null
console.log('key 长度:', key ? key.length : 'none')
if (!key) process.exit(1)

const bases = [
  'https://api.magpie.ai/v1',
  'https://gateway.magpie.ai/v1',
  'https://api.usemagpie.ai/v1',
  'https://magpie.ai/api/v1',
  'https://api.magpie.com/v1',
]

for (const b of bases) {
  try {
    const r = await fetch(`${b}/models`, {
      headers: { Authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(15000),
    })
    const t = await r.text()
    console.log(`${r.ok ? '✔' : '✘'} ${b} → ${r.status}`)
    if (r.ok) {
      const j = JSON.parse(t)
      const list = j.data ?? []
      console.log('  模型数:', list.length)
      for (const x of list.slice(0, 60)) console.log('    ' + x.id)
      break
    }
    console.log('  ' + t.slice(0, 150))
  } catch (e) {
    console.log(`✘ ${b} : ${String(e.message).slice(0, 90)}`)
  }
}
