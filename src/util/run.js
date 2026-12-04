/**
 * 子进程执行工具（零依赖）。
 *
 * 设计要点：
 *  - 永远不抛异常，统一返回 { code, stdout, stderr, timedOut }，让上层决定如何降级；
 *  - 超时会强制 kill，避免 CI 卡死；
 *  - Windows 下 .cmd/.bat 需要 cmd.exe 包装，跨平台判断集中在这里。
 */
import { spawn } from 'node:child_process'
import { delimiter, join } from 'node:path'
import { existsSync } from 'node:fs'

export function run(cmd, args, { timeoutMs = 60000, env, cwd, input } = {}) {
  return new Promise((resolve) => {
    let child
    try {
      child = spawn(cmd, args, {
        windowsHide: true,
        env,
        cwd,
        stdio: [input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'],
      })
    } catch (error) {
      resolve({ code: -1, stdout: '', stderr: String(error?.message ?? error), timedOut: false })
      return
    }
    let stdout = ''
    let stderr = ''
    let timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      try { child.kill() } catch { /* gone */ }
    }, Math.max(1000, timeoutMs))
    if (input !== undefined && child.stdin) {
      try { child.stdin.end(input) } catch { /* ignore */ }
    }
    child.stdout?.on('data', (d) => { stdout += String(d) })
    child.stderr?.on('data', (d) => { stderr += String(d) })
    child.on('error', (error) => {
      clearTimeout(timer)
      resolve({ code: -1, stdout, stderr: stderr + String(error?.message ?? error), timedOut })
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      resolve({ code: code ?? -1, stdout, stderr, timedOut })
    })
  })
}

/**
 * 在 PATH 里找可执行文件（Windows 补 .exe/.cmd/.bat）。
 * @param {string[]} names 候选名（不含扩展名）
 * @param {object} opts { env }
 * @returns {string|null}
 */
export function findOnPath(names, { env = process.env } = {}) {
  const dirs = String(env.PATH ?? '').split(delimiter).filter((d) => d !== '')
  const exts = process.platform === 'win32' ? ['', '.exe', '.cmd', '.bat'] : ['']
  for (const dir of dirs) {
    for (const name of names) {
      for (const ext of exts) {
        const p = join(dir, name + ext)
        try { if (existsSync(p)) return p } catch { /* ignore */ }
      }
    }
  }
  return null
}

/** 官方客户端常见安装布局（Windows 逐盘符扫描；非 Windows 交给 PATH）。 */
const CLI_LAYOUTS = [
  'lceda-pro',
  'LCEDA-Pro',
  'EasyEDA-Pro',
  'easyeda-pro',
  'lichuang_eda/lceda-pro',
  'Program Files/lceda-pro',
  'Program Files/EasyEDA-Pro',
  'Program Files (x86)/lceda-pro',
]

/**
 * 定位官方客户端可执行文件（lceda-pro / easyeda-pro）。
 * 顺序：显式环境变量 → PATH → Windows 逐盘符常见布局 → 注册表 Uninstall。
 * @param {object} opts { env, names }
 * @returns {string|null}
 */
export function findClientExe({ env = process.env, names = ['lceda-pro', 'easyeda-pro'] } = {}) {
  for (const key of ['LCEDA_FORGE_CLI', 'LCEDA_PRO_BIN', 'EASYEDA_PRO_BIN']) {
    const v = env[key]
    if (typeof v === 'string' && v !== '' && existsSync(v)) return v
  }
  const onPath = findOnPath(names, { env })
  if (onPath !== null) return onPath
  if (process.platform !== 'win32') return null

  const candidates = []
  for (let c = 65; c <= 90; c++) {
    const drive = `${String.fromCharCode(c)}:\\`
    try { if (!existsSync(drive)) continue } catch { continue }
    for (const rel of CLI_LAYOUTS) {
      for (const name of names) {
        candidates.push(join(drive, rel.replace(/\//g, '\\'), `${name}.exe`))
        candidates.push(join(drive, rel.replace(/\//g, '\\'), name, `${name}.exe`))
      }
    }
  }
  for (const p of candidates) {
    try { if (existsSync(p)) return p } catch { /* ignore */ }
  }

  // 注册表：Uninstall 项里的 InstallLocation
  try {
    const { execFileSync } = require('node:child_process')
    for (const key of [
      'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall',
      'HKLM\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall',
    ]) {
      const text = execFileSync('reg', ['query', key, '/s', '/f', 'EDA', '/d'], { encoding: 'utf8', timeout: 8000 })
      for (const m of text.matchAll(/InstallLocation\s+REG_SZ\s+(.+)/g)) {
        const loc = m[1].trim().replace(/\\+$/, '')
        for (const name of names) {
          const p = join(loc, `${name}.exe`)
          if (existsSync(p)) return p
        }
      }
    }
  } catch { /* reg 不可用或无匹配 */ }

  return null
}

/** 从混杂输出里抠出第一个完整 JSON 对象（CLI 可能先打日志）。 */
export function parseJsonLoose(text) {
  const t = String(text ?? '').trim()
  if (t === '') return null
  try { return JSON.parse(t) } catch { /* keep trying */ }
  const first = t.indexOf('{')
  const last = t.lastIndexOf('}')
  if (first >= 0 && last > first) {
    try { return JSON.parse(t.slice(first, last + 1)) } catch { /* give up */ }
  }
  return null
}
