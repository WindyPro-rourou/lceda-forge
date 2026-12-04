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
