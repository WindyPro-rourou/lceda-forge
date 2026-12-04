// 列出 magpie 所有 preset（= 截图里的 Routing Group），看哪些模型可用
import { readFileSync } from 'node:fs'

const P = 'F:/dsh-admited/data/dsh-home/our-free-model/magpie/cache/magpie/providers-state.json'
const st = JSON.parse(readFileSync(P, 'utf8'))
const presets = st.providers?.presets ?? []

console.log(`=== ${presets.length} 个 preset（Routing Group）===`)
for (const p of presets) {
  const id = p.id ?? p.name ?? '?'
  const models = p.models ?? p.modelIds ?? []
  const ms = Array.isArray(models) ? models : Object.keys(models)
  const enabled = p.enabled ?? p.active
  console.log(`\n${String(id).padEnd(30)} enabled=${enabled} models=${ms.length}`)
  if (ms.length > 0) console.log('   ' + ms.slice(0, 12).map((m) => (typeof m === 'string' ? m : (m.id ?? m.name))).join(', '))
}

// 找所有含 GLM/Qwen/Kimi/V4 的 preset
console.log('\n=== 目标模型所在 preset ===')
const want = /glm|qwen|kimi|k3|v4|deepseek|claude|gpt|gemini/i
for (const p of presets) {
  const id = String(p.id ?? p.name ?? '')
  const models = p.models ?? p.modelIds ?? []
  const ms = (Array.isArray(models) ? models : Object.keys(models)).map((m) => (typeof m === 'string' ? m : (m.id ?? m.name)))
  const hit = ms.filter((m) => want.test(String(m)))
  if (hit.length > 0 || want.test(id)) {
    console.log(`  ${id.padEnd(30)} → ${hit.slice(0, 8).join(', ') || '(preset 名匹配)'}`)
  }
}
