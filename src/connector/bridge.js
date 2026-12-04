/**
 * Bridge 档位：网页/在线版 + 官方扩展 Run API Gateway + 官方 Bridge Server。
 *
 * 语义要点（真机踩过）：`/health` 里
 *   service: 'easyeda-bridge'  → **桥服务本身**在跑
 *   edaConnected: true         → **编辑器已连上来**
 * 只有后者才代表能执行；服务在跑但编辑器没连时是 idle，执行必失败。
 */
export const BRIDGE_PORTS = Array.from({ length: 10 }, (_, i) => 49620 + i)

export class BridgeConnector {
  constructor({ ports = BRIDGE_PORTS, probeTimeoutMs = 1200 } = {}) {
    this.ports = ports
    this.probeTimeoutMs = probeTimeoutMs
    this.port = null
    this.health = null
  }

  get tier() { return 'bridge' }

  async #http(method, url, body, timeoutMs) {
    const res = await fetch(url, {
      method,
      headers: { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    })
    const text = await res.text()
    let json = null
    try { json = JSON.parse(text) } catch { /* not json */ }
    return { status: res.status, ok: res.ok, text, json }
  }

  async probe() {
    for (const port of this.port !== null ? [this.port] : this.ports) {
      try {
        const r = await this.#http('GET', `http://127.0.0.1:${port}/health`, undefined, this.probeTimeoutMs)
        if (r.ok && /easyeda-bridge/.test(r.text)) {
          this.port = port
          this.health = r.json ?? null
          return {
            ok: this.health?.edaConnected === true,
            tier: 'bridge',
            port,
            version: this.health?.version ?? '',
            edaConnected: this.health?.edaConnected === true,
            error: this.health?.edaConnected === true ? '' : '桥已启动但没有编辑器连接（请在网页版打开工程并确认 Run API Gateway 已允许外部交互）',
          }
        }
      } catch { /* port closed */ }
    }
    this.port = null
    this.health = null
    return { ok: false, tier: 'bridge', port: null, error: '未发现 easyeda-bridge（49620-49629）' }
  }

  async doctor() { return this.probe() }

  async invoke(code, timeoutMs = 60000) {
    if (this.port === null) {
      const p = await this.probe()
      if (!p.ok) return { ok: false, error: p.error, tier: 'bridge' }
    }
    try {
      const r = await this.#http('POST', `http://127.0.0.1:${this.port}/execute`, { code }, timeoutMs)
      if (r.ok) {
        const val = r.json?.result !== undefined ? r.json.result : r.text
        return { ok: true, result: typeof val === 'string' ? val : JSON.stringify(val), tier: 'bridge' }
      }
      if (r.json?.taskId) {
        return { ok: false, error: `执行超过 ${Math.round(timeoutMs / 1000)}s（任务未取消，taskId=${r.json.taskId}）`, tier: 'bridge' }
      }
      return { ok: false, error: `execute 失败（HTTP ${r.status}）：${r.text.slice(0, 300)}`, tier: 'bridge' }
    } catch (error) {
      return { ok: false, error: String(error?.message ?? error), tier: 'bridge' }
    }
  }

  close() { this.port = null; this.health = null }
}
