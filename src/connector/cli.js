/**
 * CLI 档位：桌面客户端内置命令行（`lceda-pro invoke --session <id> --ext-uuid eda --code …`）。
 *
 * 用于 MCP 端口被占用/无法启动时的降级；每次调用冷启动 Electron，约 2.9–5s。
 * 官方返回值信封：{ ok, value, logs, durationMs } | { ok:false, error:{code,message} }
 */
import { run, findClientExe, parseJsonLoose } from '../util/run.js'

export class CliConnector {
  constructor({ exe, env, cwd, timeoutMs = 120000 } = {}) {
    this.exe = exe ?? findClientExe({ env })
    this.env = env
    this.cwd = cwd
    this.timeoutMs = timeoutMs
    this.sessionId = null
  }

  get tier() { return 'cli' }

  available() { return typeof this.exe === 'string' && this.exe !== '' }

  async #run(args, timeoutMs = 30000) {
    if (!this.available()) return { code: -1, stdout: '', stderr: '未找到 lceda-pro / easyeda-pro', timedOut: false }
    return run(this.exe, args, { timeoutMs, env: this.env, cwd: this.cwd })
  }

  async doctor() {
    if (!this.available()) return { ok: false, tier: 'cli', error: '未找到 lceda-pro / easyeda-pro' }
    const r = await this.#run(['doctor'], 30000)
    const env = parseJsonLoose(r.stdout)
    if (env === null) return { ok: false, tier: 'cli', clientUp: false, error: (r.stderr || 'doctor 无输出').slice(0, 200) }
    const value = env.value ?? {}
    return {
      ok: value.connected === true,
      tier: 'cli',
      clientUp: env.ok === true, // 客户端可执行文件能应答 → 没窗口时可 open
      exe: this.exe,
      version: value.bridgeVersion ?? '',
      error: value.connected === true ? '' : '客户端端点未连接（请打开编辑器窗口）',
    }
  }

  async listSessions() {
    const r = await this.#run(['session', 'list'], 20000)
    const env = parseJsonLoose(r.stdout)
    return Array.isArray(env?.value) ? env.value : []
  }

  async ensureSession() {
    const list = await this.listSessions()
    const alive = list.filter((s) => s?.status === 'alive')
    if (this.sessionId !== null && alive.some((s) => s.sessionId === this.sessionId)) return this.sessionId
    if (alive[0]?.sessionId) {
      this.sessionId = String(alive[0].sessionId)
      return this.sessionId
    }
    const o = await this.#run(['open'], 90000)
    const env = parseJsonLoose(o.stdout)
    const sid = env?.value?.sessionId
    if (typeof sid !== 'string') return null
    this.sessionId = sid
    return sid
  }

  async invoke(code, timeoutMs = this.timeoutMs) {
    if (!this.available()) return { ok: false, error: '未找到 lceda-pro / easyeda-pro', tier: 'cli' }
    const sid = await this.ensureSession()
    if (sid === null) return { ok: false, error: '没有可用的编辑器会话', tier: 'cli' }
    const budget = Math.max(1000, Math.min(1800000, Math.round(timeoutMs)))
    const r = await this.#run([
      'invoke', '--session', sid, '--ext-uuid', 'eda',
      '--code', code, '--timeout', String(budget),
    ], budget + 15000)
    if (r.timedOut) return { ok: false, error: `invoke 超时（>${budget}ms）`, tier: 'cli' }
    const env = parseJsonLoose(r.stdout)
    if (env === null) return { ok: false, error: (r.stderr || r.stdout || 'invoke 无输出').slice(0, 300), tier: 'cli' }
    if (env.ok !== true) return { ok: false, error: String(env.error?.message ?? env.error ?? 'invoke 失败'), tier: 'cli' }
    const val = env.value
    return { ok: true, result: typeof val === 'string' ? val : JSON.stringify(val ?? null), tier: 'cli', durationMs: env.durationMs ?? null }
  }

  close() { this.sessionId = null }
}
