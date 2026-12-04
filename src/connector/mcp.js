/**
 * MCP 档位：桌面客户端内置的 MCP HTTP 常驻服务（`lceda-pro --mcp http --port N`）。
 *
 * 为什么首选：MCP 服务是**常驻进程**，一次启动后每次调用 55–92ms；
 * 而 CLI 每次都要冷启动 Electron（2.9–5s），差 40 倍以上。
 *
 * 协议（官方 4.1.7x 实测）：
 *   POST /mcp  JSON-RPC 2.0
 *   initialize → { result: { serverInfo: { name, version } } }
 *   tools/call { name: 'lceda-pro.call', arguments: { path, input } }
 *     path: 'session.list' | 'open' | 'invoke' | 'doctor' …
 *   invoke 的 input: { session, extUuid: 'eda', code, timeout }
 */
import { spawn } from 'node:child_process'
import { parseJsonLoose } from '../util/run.js'

export const MCP_PORTS = [49630, 49631, 49632, 49633, 49634]
const MCP_PROTOCOL = '2025-06-18'

export class McpConnector {
  constructor({ exe, ports = MCP_PORTS, startTimeoutMs = 25000, env, cwd } = {}) {
    this.exe = exe
    this.ports = ports
    this.startTimeoutMs = startTimeoutMs
    this.env = env
    this.cwd = cwd
    this.child = null
    this.port = null
    this.ready = false
    this.starting = null
    this.seq = 1
    this.serverVersion = ''
    this.sessionId = null
    this.sessionAt = 0
  }

  get tier() { return 'mcp' }

  async start() {
    if (this.ready) return { ok: true, port: this.port }
    if (this.starting !== null) return this.starting
    this.starting = (async () => {
      try {
        for (const port of this.ports) {
          if (await this.#spawnOn(port)) {
            this.port = port
            this.ready = true
            return { ok: true, port }
          }
        }
        return { ok: false, error: 'MCP 服务启动失败（lceda-pro --mcp http）' }
      } finally {
        this.starting = null
      }
    })()
    return this.starting
  }

  async #spawnOn(port) {
    let child
    try {
      child = spawn(this.exe, ['--mcp', 'http', '--port', String(port)], {
        windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: this.env, cwd: this.cwd,
      })
    } catch { return false }
    const prevPort = this.port
    this.port = port // rpc() 需要
    const deadline = Date.now() + this.startTimeoutMs
    while (Date.now() < deadline) {
      await sleep(400)
      const res = await this.rpc('initialize', {
        protocolVersion: MCP_PROTOCOL,
        capabilities: {},
        clientInfo: { name: 'lceda-forge', version: '0.1.0' },
      }, 4000).catch(() => null)
      const info = res?.result?.serverInfo
      if (info !== undefined) {
        this.child = child
        this.serverVersion = String(info.version ?? '')
        child.on('exit', () => { if (this.port === port) { this.ready = false; this.child = null } })
        return true
      }
    }
    try { child.kill() } catch { /* gone */ }
    this.port = prevPort
    return false
  }

  async rpc(method, params, timeoutMs = 60000) {
    if (this.port === null) return { error: { message: 'MCP 服务未启动' } }
    const res = await fetch(`http://127.0.0.1:${this.port}/mcp`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
      body: JSON.stringify({ jsonrpc: '2.0', id: this.seq++, method, params }),
      signal: AbortSignal.timeout(Math.max(2000, timeoutMs)),
    })
    const text = await res.text()
    const direct = parseJsonLoose(text)
    if (direct !== null) return direct
    // SSE: 每行 `data: {...}`
    for (const line of text.split(/\r?\n/)) {
      const t = line.trim()
      if (!t.startsWith('data:')) continue
      const parsed = parseJsonLoose(t.slice(5).trim())
      if (parsed !== null) return parsed
    }
    return { error: { message: `MCP 响应无法解析：${text.slice(0, 160)}` } }
  }

  /** `lceda-pro.call` 的官方参数形态：{ path, input }（平铺参数会被 schema 丢掉）。 */
  async call(path, input, timeoutMs = 60000) {
    const s = await this.start()
    if (!s.ok) return { ok: false, error: s.error }
    const res = await this.rpc('tools/call', {
      name: 'lceda-pro.call',
      arguments: { path, input: input ?? {} },
    }, timeoutMs)
    if (res?.error) return { ok: false, error: String(res.error.message ?? res.error) }
    const content = res?.result?.content
    const text = Array.isArray(content) ? content.map((x) => x?.text ?? '').join('') : ''
    const env = parseJsonLoose(text)
    if (env === null) return { ok: false, error: `MCP 结果解析失败：${text.slice(0, 200)}` }
    if (env.ok !== true) {
      return { ok: false, error: String(env.error?.message ?? env.error ?? 'MCP 调用失败'), code: env.error?.code ?? '' }
    }
    return { ok: true, data: env.data, durationMs: env.durationMs ?? null }
  }

  async listSessions({ force = false } = {}) {
    if (!force && this._sessions && Date.now() - this._sessionsAt < 1500) return this._sessions
    const r = await this.call('session.list')
    const list = r.ok && Array.isArray(r.data) ? r.data : []
    this._sessions = list
    this._sessionsAt = Date.now()
    return list
  }

  async ensureSession({ open = true } = {}) {
    if (this.sessionId !== null && Date.now() - this.sessionAt < 90000) {
      return { ok: true, sessionId: this.sessionId, cached: true }
    }
    const list = await this.listSessions({ force: true })
    const alive = list.filter((x) => x?.status === 'alive')
    if (this.sessionId !== null && alive.some((x) => x.sessionId === this.sessionId)) {
      this.sessionAt = Date.now()
      return { ok: true, sessionId: this.sessionId }
    }
    const pick = alive[0]
    if (pick?.sessionId) {
      this.sessionId = String(pick.sessionId)
      this.sessionAt = Date.now()
      return { ok: true, sessionId: this.sessionId }
    }
    if (!open) return { ok: false, error: '没有可用的编辑器会话' }
    const o = await this.call('open', {}, 90000)
    const sid = o.ok ? o.data?.sessionId : undefined
    if (typeof sid !== 'string') return { ok: false, error: String(o.error ?? 'open 失败') }
    this.sessionId = sid
    this.sessionAt = Date.now()
    return { ok: true, sessionId: sid, opened: true }
  }

  async doctor() {
    const s = await this.start()
    if (!s.ok) return { ok: false, tier: 'mcp', serverUp: false, error: s.error }
    const list = await this.listSessions({ force: true })
    const alive = list.filter((x) => x?.status === 'alive')
    return {
      ok: alive.length > 0,
      tier: 'mcp',
      serverUp: true, // MCP 服务在跑 → 没窗口时可自动 open
      port: this.port,
      version: this.serverVersion,
      sessions: alive.length,
      sessionId: alive[0]?.sessionId ?? '',
      error: alive.length === 0 ? 'MCP 服务已启动，但没有打开的编辑器窗口' : '',
    }
  }

  async invoke(code, timeoutMs = 120000) {
    const sess = await this.ensureSession({ open: true })
    if (!sess.ok) return { ok: false, error: sess.error, tier: 'mcp' }
    const r = await this.call('invoke', {
      session: sess.sessionId, extUuid: 'eda', code, timeout: timeoutMs,
    }, timeoutMs + 10000)
    if (!r.ok) return { ok: false, error: r.error, tier: 'mcp' }
    const val = r.data
    return { ok: true, result: typeof val === 'string' ? val : JSON.stringify(val ?? null), tier: 'mcp', durationMs: r.durationMs }
  }

  close() {
    try { this.child?.kill() } catch { /* gone */ }
    this.child = null
    this.ready = false
    this.port = null
    this.sessionId = null
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
