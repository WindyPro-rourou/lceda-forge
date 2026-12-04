// 从 magpie 本地配置找出所有可用模型 ID（不打印密钥）
import { readFileSync } from 'node:fs'

const BASE = 'F:/dsh-admited/data/dsh-home/our-free-model/magpie'

// 1) providers-state.json：哪些 provider 已启用
try {
  const st = JSON.parse(readFileSync(`${BASE}/config/magpie/providers-state.json`, 'utf8'))
  console.log('=== providers-state 顶层键 ===')
  console.log(' ', Object.keys(st).slice(0, 20).join(', '))
  const entries = st.providers ?? st.state ?? st
  if (Array.isArray(entries)) {
    for (const p of entries.slice(0, 40)) {
      console.log(`  ${p.id ?? p.name ?? '?'}  enabled=${p.enabled ?? p.active ?? '?'}  models=${Array.isArray(p.models) ? p.models.length : '?'}`)
    }
  } else if (typeof entries === 'object') {
    for (const [k, v] of Object.entries(entries).slice(0, 40)) {
      const en = v?.enabled ?? v?.active ?? v?.status
      const n = Array.isArray(v?.models) ? v.models.length : (v?.models ? Object.keys(v.models).length : '?')
      console.log(`  ${k}  enabled=${en}  models=${n}`)
    }
  }
} catch (e) { console.log('providers-state 读取失败:', e.message) }

// 2) plugin-providers.json：插件提供的 provider
try {
  const pp = JSON.parse(readFileSync(`${BASE}/config/magpie/plugin-providers.json`, 'utf8'))
  console.log('\n=== plugin-providers ===')
  const list = Array.isArray(pp) ? pp : (pp.providers ?? Object.entries(pp).map(([id, v]) => ({ id, ...v })))
  for (const p of list.slice(0, 40)) {
    const models = p.models ?? p.modelIds ?? []
    console.log(`  ${p.id ?? p.name}  models=${Array.isArray(models) ? models.length : '?'}`)
    if (Array.isArray(models)) for (const m of models.slice(0, 25)) console.log(`      ${typeof m === 'string' ? m : (m.id ?? m.name)}`)
  }
} catch (e) { console.log('plugin-providers 读取失败:', e.message) }

// 3) models.json 缓存：找 Routing Group 相关模型
try {
  const mj = JSON.parse(readFileSync(`${BASE}/cache/magpie/models.json`, 'utf8'))
  const arr = Array.isArray(mj) ? mj : (mj.data ?? mj.models ?? [])
  console.log(`\n=== models.json 共 ${arr.length} 条 ===`)
  const groups = arr.filter((m) => /routing|group/i.test(String(m.id ?? m.name ?? '')))
  console.log('Routing Group 模型:', groups.length)
  for (const m of groups.slice(0, 40)) console.log(`  ${m.id ?? m.name}  provider=${m.provider ?? m.owned_by ?? '?'}`)
  // 找 GLM / Qwen / K3 / V4 等
  const interesting = arr.filter((m) => /glm|qwen|kimi|k3|v4|minimax|deepseek/i.test(String(m.id ?? m.name ?? '')))
  console.log('\n相关模型（前 40）:')
  for (const m of interesting.slice(0, 40)) console.log(`  ${m.id ?? m.name}  provider=${m.provider ?? m.owned_by ?? '?'}`)
} catch (e) { console.log('models.json 读取失败:', e.message) }
