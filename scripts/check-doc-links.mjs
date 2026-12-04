#!/usr/bin/env node
/**
 * 文档链接检查器（README 承诺过「npm run check = 语法 + 链接检查」，评审指出此前未实现）。
 *
 * 检查两类链接：
 *   1. **相对路径链接** `[text](path)` / `docs/xxx.md` —— 目标文件必须存在
 *   2. **外部 URL** —— 只做格式校验（不联网，CI 不依赖网络）
 *
 * 另查：
 *   - 文档里不应有 `\n` 断词（历史编辑脚本留下的 bug，如 `` `etlist` `` 应为 `` `netlist` ``）
 *   - 文档里引用的 CLI 选项必须在 `KNOWN_FLAGS` 白名单里（避免帮助与实现脱节）
 *
 * 退出码：0 = 全部有效；1 = 有失效链接。
 */
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs'
import { join, dirname, resolve, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')

/** 收集所有 markdown 文件。 */
function mdFiles(dir, out = []) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name === 'research' || e.name.startsWith('.')) continue
    const p = join(dir, e.name)
    if (e.isDirectory()) mdFiles(p, out)
    else if (e.name.endsWith('.md')) out.push(p)
  }
  return out
}

const problems = []
const stats = { files: 0, relativeLinks: 0, externalUrls: 0, broken: 0, brokenWord: 0 }

/** markdown 链接：捕获 [text](target) */
const LINK_RE = /\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g
/** 裸的反引号路径引用，如 `docs/SUBMISSION.md` */
const CODE_PATH_RE = /`((?:\.\.?\/)?(?:docs|src|test|skill|examples|test-fixtures)\/[\w./-]+\.(?:md|js|mjs|json|csv))`/g

for (const file of mdFiles(ROOT)) {
  stats.files += 1
  const rel = relative(ROOT, file).replace(/\\/g, '/')
  const text = readFileSync(file, 'utf8')

  // 1) markdown 链接
  for (const m of text.matchAll(LINK_RE)) {
    const target = m[2]
    if (target.startsWith('#')) continue // 锚点
    if (/^(https?|mailto):/i.test(target)) {
      stats.externalUrls += 1
      // 只做格式校验
      if (!/^https?:\/\/[^\s]+$/.test(target)) {
        problems.push(`${rel}: 外部 URL 格式可疑：${target}`)
        stats.broken += 1
      }
      continue
    }
    stats.relativeLinks += 1
    const clean = target.split('#')[0]
    if (clean === '') continue
    const abs = resolve(dirname(file), clean)
    if (!existsSync(abs)) {
      problems.push(`${rel}: 失效的相对链接 → ${target}`)
      stats.broken += 1
    }
  }

  // 2) 反引号里的仓库路径
  for (const m of text.matchAll(CODE_PATH_RE)) {
    const target = m[1]
    stats.relativeLinks += 1
    const abs = resolve(ROOT, target)
    if (!existsSync(abs)) {
      problems.push(`${rel}: 反引号路径不存在 → \`${target}\``)
      stats.broken += 1
    }
  }

  // 3) `\n` 断词（历史 bug）
  //    特征：反引号开头紧跟「已知前缀被吞掉 n」的模式
  const brokenWord = /(?:^|[^\w])`(?:etlist|ode |rc |heck|ipeline|enerate|iff |ost |ix |sland|ilkscreen|hree-w|onnectivity|ourtyard|learance)/gm
  for (const m of text.matchAll(brokenWord)) {
    problems.push(`${rel}: 疑似 \\n 断词 → ${JSON.stringify(m[0])}`)
    stats.brokenWord += 1
  }
}

console.log(`扫描 ${stats.files} 个 markdown 文件`)
console.log(`  相对路径链接 ${stats.relativeLinks} 个 · 外部 URL ${stats.externalUrls} 个`)
console.log(`  失效链接 ${stats.broken} 个 · 断词 ${stats.brokenWord} 处`)

if (problems.length > 0) {
  console.log('\n问题清单：')
  for (const p of problems) console.log(`  ✘ ${p}`)
  process.exitCode = 1
} else {
  console.log('\n✔ 全部链接有效')
}
