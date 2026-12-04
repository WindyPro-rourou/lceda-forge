// 发布 GitHub Release（tag + notes）
import { readFileSync } from 'node:fs'

const REPO = 'WindyPro-rourou/lceda-forge'
const TAG = 'v1.0.0'
const TOKEN = process.env.GITHUB_TOKEN ?? process.env.GH_TOKEN
if (!TOKEN) { console.error('✘ 缺 GITHUB_TOKEN'); process.exit(1) }

async function api(method, path, body) {
  const res = await fetch(`https://api.github.com${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'Content-Type': 'application/json',
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const text = await res.text()
  let json = null
  try { json = JSON.parse(text) } catch { /* 非 JSON */ }
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status}: ${text.slice(0, 300)}`)
  return json
}

const notes = readFileSync('F:/lceda-forge/scratch/release-notes.md', 'utf8')

// 1) 检查是否已有同名 tag
let exists = false
try { await api('GET', `/repos/${REPO}/git/ref/tags/${TAG}`); exists = true } catch { exists = false }

if (exists) {
  console.log(`⚠ tag ${TAG} 已存在，更新 release notes`)
  const rel = await api('GET', `/repos/${REPO}/releases/tags/${TAG}`)
  await api('PATCH', `/repos/${REPO}/releases/${rel.id}`, { body: notes, name: `lceda-forge ${TAG}` })
  console.log(`✔ 已更新 release: ${rel.html_url}`)
} else {
  const rel = await api('POST', `/repos/${REPO}/releases`, {
    tag_name: TAG,
    name: `lceda-forge ${TAG}`,
    body: notes,
    draft: false,
    prerelease: false,
  })
  console.log(`✔ 已发布 release: ${rel.html_url}`)
}
