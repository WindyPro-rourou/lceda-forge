/**
 * 统一连接层：三档自动择优 + 失败转移。
 *
 *   1. mcp     桌面客户端内置 MCP HTTP 常驻服务（≈65ms/次）—— 首选
 *   2. cli     桌面客户端内置 CLI（≈3s/次）
 *   3. bridge  网页/在线版 + Run API Gateway（≈300ms/次）
 *
 * 规则：
 *  - `prefer: 'auto'` 时按 1→2→3 探测，**谁真的连着就用谁**；
 *  - 执行遇到「没连上 / 没有会话 / 未找到 CLI」这类**连接性**错误 → 换下一档重试一次；
 *  - 业务错误（代码已执行但抛错）**绝不重试**，避免重复落图元。
 */
import { McpConnector } from './mcp.js'
import { CliConnector } from './cli.js'
import { BridgeConnector } from './bridge.js'
import { findClientExe } from '../util/run.js'

const CONNECTIVITY_RE = /未连接|没有可用|没有编辑器连接|没有打开的编辑器窗口|未找到|MCP 服务未启动|MCP 服务已启动，但没有|session.*not found|not connected/i

export function isConnectivityError(message) {
  return CONNECTIVITY_RE.test(String(message ?? ''))
}

export class ForgeConnector {
  constructor({
    prefer = process.env.LCEDA_FORGE_BACKEND ?? 'auto',
    exe,
    env = process.env,
    cwd,
    mcpPorts,
    bridgePorts,
    startTimeoutMs,
  } = {}) {
    const resolvedExe = exe ?? findClientExe({ env })
    this.prefer = prefer
    this.exe = resolvedExe
    this.mcp = new McpConnector({ exe: resolvedExe, ports: mcpPorts, startTimeoutMs, env, cwd })
    this.cli = new CliConnector({ exe: resolvedExe, env, cwd })
    this.bridge = new BridgeConnector({ ports: bridgePorts })
    this.tier = null
    this.lastError = ''
  }

  /** 可选档位（按优先级）。 */
  order() {
    const list = []
    if (this.exe) list.push('mcp', 'cli')
    list.push('bridge')
    return list
  }

  one(name) {
    if (name === 'mcp') return this.mcp
    if (name === 'cli') return this.cli
    return this.bridge
  }

  /**
   * 探测并选定档位。返回 { ok, tier, ...facts }。
   *
   * `ok:false` 时会带 `recoverable`：
   *   true  = 客户端在跑，只是没有编辑器窗口 → 可以用 openSession() 自动开一个
   *   false = 客户端根本没运行 / 端口不可达 → 只能提示用户
   */
  async doctor() {
    const order = this.prefer === 'auto' ? this.order() : [this.prefer]
    const reports = []
    let recoverable = false
    for (const name of order) {
      let r
      try { r = await this.one(name).doctor() } catch (error) { r = { ok: false, tier: name, error: String(error?.message ?? error) } }
      reports.push(r)
      if (r.ok === true) {
        this.tier = name
        return { ...r, reports, recoverable: false }
      }
      // MCP 服务起来了但没窗口 / CLI 端点在但没窗口 → 可自动开会话
      if (r.serverUp === true || r.clientUp === true) recoverable = true
    }
    this.tier = null
    this.lastError = reports.map((r) => `${r.tier}: ${r.error}`).join(' | ')
    return { ok: false, tier: null, error: this.lastError, reports, recoverable }
  }

  /**
   * 没有编辑器窗口时自动开一个（bare editor），返回新的 doctor 结果。
   * 只在 doctor().recoverable === true 时有意义。
   */
  async openSession() {
    const order = this.prefer === 'auto' ? this.order() : [this.prefer]
    for (const name of order) {
      const tier = this.one(name)
      if (typeof tier.ensureSession !== 'function') continue
      try {
        const r = await tier.ensureSession({ open: true })
        if (r?.ok === true) {
          this.tier = name
          return { ok: true, tier: name, sessionId: r.sessionId ?? '', opened: true, error: '' }
        }
      } catch (error) { /* 试下一档 */ }
    }
    return { ok: false, tier: null, error: '无法打开编辑器会话', opened: false }
  }

  /** 执行官方 eda.* 代码，带失败转移。 */
  async invoke(code, timeoutMs = 120000) {
    const order = this.prefer === 'auto' ? this.order() : [this.prefer]
    // 已选定的档位优先尝试
    const attempts = this.tier !== null && order.includes(this.tier)
      ? [this.tier, ...order.filter((t) => t !== this.tier)]
      : order
    let last = null
    for (const name of attempts) {
      let r
      try { r = await this.one(name).invoke(code, timeoutMs) } catch (error) { r = { ok: false, error: String(error?.message ?? error), tier: name } }
      last = r
      if (r.ok === true) { this.tier = name; this.lastError = ''; return r }
      if (!isConnectivityError(r.error)) return r // 业务错误：不重试
      this.lastError = r.error
    }
    return last ?? { ok: false, error: '没有可用的 EDA 后端' }
  }

  close() {
    try { this.mcp.close() } catch { /* ignore */ }
    try { this.cli.close() } catch { /* ignore */ }
    try { this.bridge.close() } catch { /* ignore */ }
  }
}

export function createConnector(opts) {
  return new ForgeConnector(opts)
}
