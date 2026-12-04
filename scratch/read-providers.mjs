// 读 magpie 的 providers-state.json（cache 下），找已启用 provider 与模型 ID
import { readFileSync } from 'node:fs'

const P = 'F:/dsh-admited/data/dsh-home/our-free-model/magpie/cache/magpie/providers-state.json'
const st = JSON.parse(readFileSync(P, 'utf8'))

console.log('=== 顶层键 ===')
console.log(' ', Object.keys(st).join(', '))

const walk = (obj, path = '', depth = 0) => {
  if (depth > 3) return
  if (Array.isArray(obj)) {
    console.log(`${'  '.repeat(depth)}${path}: 数组[${obj.length}]`)
    for (const x of obj.slice(0, 3)) walk(x, path + '[i]', depth + 1)
    return
  }
  if (obj === null || typeof obj !== 'object') return
  for (const [k, v] of Object.entries(obj)) {
    if (typeof v === 'object' && v !== null) walk(v, path ? `${path}.${k}` : k, depth + 1)
    else if (/enabled|active|status|auth|connected|ok/i.test(k)) {
      console.log(`${'  '.repeat(depth)}${path ? path + '.' : ''}${k} = ${JSON.stringify(v)}`)
    }
  }
}
walk(st)

// 找所有 provider 条目
const findProviders = (obj, out = []) => {
  if (Array.isArray(obj)) { for (const x of obj) findProviders(x, out); return out }
  if (obj === null || typeof obj !== 'object') return out
  if (obj.id !== undefined && (obj.models !== undefined || obj.enabled !== undefined || obj.auth !== undefined)) out.push(obj)
  for (const v of Object.values(obj)) findProviders(v, out)
  return out
}
const provs = findProviders(st)
console.log(`\n=== 找到 ${provs.length} 个 provider 条目 ===`)
for (const p of provs.slice(0, 40)) {
  const models = p.models ?? p.modelIds ?? []
  const ms = Array.isArray(models) ? models : Object.keys(models)
  console.log(`  ${String(p.id ?? p.name).padEnd(28)} enabled=${p.enabled ?? p.active ?? '?'} auth=${p.auth?.type ?? p.auth ?? '?'} models=${ms.length}`)
  for (const m of ms.slice(0, 20)) console.log(`      ${typeof m === 'string' ? m : (m.id ?? m.name)}`)
}
