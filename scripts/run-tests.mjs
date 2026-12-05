// 跨平台/跨 Node 版本跑测试的启动器
//
// **CI 失败根因（2026-12-05）**：
//   `node --test "test/*.test.mjs"` 在 Node 20（CI 矩阵最低版本）**不支持 glob**，
//   Node 把带引号的 glob 当字面路径 → `Could not find '.../test/*.test.mjs'` → exit 1。
//   Node 21+ 才支持 glob，所以本机 Node 24 能跑、CI Node 20 挂了。
//
// 修法：本脚本用 fs 枚举测试文件，再把**显式文件列表**传给 `node --test`
// （显式列表在 Node 18/20/22/24 都支持），并跳过 scratch/ 等目录。
import { readdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const TEST_DIR = join(ROOT, 'test')

// 只取 test/ 下的 *.test.mjs（排除 scratch/、research/ 等）
const files = readdirSync(TEST_DIR)
  .filter((f) => f.endsWith('.test.mjs'))
  .sort()
  .map((f) => join('test', f))

if (files.length === 0) {
  console.error('✘ test/ 下没有 *.test.mjs')
  process.exit(1)
}

console.log(`跑 ${files.length} 个测试文件（Node ${process.version}）`)

const r = spawnSync(process.execPath, ['--test', ...files], {
  cwd: ROOT,
  stdio: 'inherit',
  // Windows 命令行长度上限约 32KB，47 个文件路径远低于此
  shell: false,
})

process.exit(r.status ?? 1)
