/**
 * 校验器：ERC 电气规则检查（基于网表，纯文件）
 *
 * 说明：这是**启发式**检查，不是完整 ERC（完整 ERC 需要器件模型与电气参数）。
 * 覆盖三类高价值、可确定判定的问题：
 *
 *  1. **单脚网络**：一个网络只有 1 个引脚 → 该引脚实际悬空（DRC 不一定报）
 *  2. **LED 无限流（启发式）**：某网络只有 2 个引脚，其中一个是 LEDx，另一个不是电阻
 *     → 提示「LED 可能直接接电源，缺限流电阻」（真实审计：LED1 直连 GPIO→GND 无串阻）
 *  3. **重复网络名**：同名网络段出现多次 → 网表生成/合并异常
 *
 * 单脚网络与重复网络名判 FAIL；LED 启发式判 WARN（避免误伤已内置电阻的 LED 模块）。
 */
import { readFileSync } from 'node:fs'
import { extname } from 'node:path'
import { parseNetlistAuto } from '../format/netlist.js'
import { scanFiles } from './deliverable.js'

export const ID = 'erc'
export const TITLE = 'ERC 电气规则（网表级）'
export const kind = 'file'

const POWER_NET = /^(VCC|VDD|VBUS|VIN|\+?\d+V\d*|GND|GNDA|AGND|PGND|DGND|VSS)$/i

export async function run(ctx = {}) {
  const cwd = ctx.cwd ?? process.cwd()
  const files = scanFiles(cwd).filter((f) => extname(f.name).toLowerCase() === '.net')
  if (files.length === 0) {
    return { id: ID, title: TITLE, status: 'skip', summary: '没有 .net 网表文件', findings: [], evidence: {} }
  }

  const findings = []
  let totalNets = 0
  let totalPins = 0
  const formats = []
  for (const f of files) {
    let parsed
    try { parsed = parseNetlistAuto(readFileSync(f.path, 'utf8')) } catch (error) {
      findings.push({ level: 'error', message: `${f.name}: 解析失败（${error?.message ?? error}）` })
      continue
    }
    formats.push(`${f.name}:${parsed.format}`)
    const nets = parsed.nets
    if (nets.length === 0) {
      findings.push({ level: 'warn', message: `${f.name}: 未解析出任何网络（格式 ${parsed.format}）`, detail: f.name })
      continue
    }
    totalNets += nets.length
    totalPins += nets.reduce((n, x) => n + x.pins.length, 0)

    // 空网络引脚（仅 JLCEDA JSON 能拿到）—— 真实案例：U2 第 7 脚悬空
    for (const p of parsed.emptyPins ?? []) {
      findings.push({
        level: 'warn',
        message: `空网络引脚：${p.ref}-${p.pin}（未接任何网络）`,
        detail: f.name,
      })
    }

    const seen = new Map()
    for (const n of nets) {
      seen.set(n.net, (seen.get(n.net) ?? 0) + 1)
      // 1) 单脚网络
      if (n.pins.length === 1) {
        findings.push({
          level: 'error',
          message: `单脚网络「${n.net}」：${n.pins[0].ref}-${n.pins[0].pin} 实际悬空`,
          detail: f.name,
        })
      }
      // 2) LED 无限流（启发式）
      if (n.pins.length === 2) {
        const leds = n.pins.filter((p) => /^LED/i.test(p.ref))
        const others = n.pins.filter((p) => !/^LED/i.test(p.ref))
        if (leds.length === 1 && others.length === 1 && !/^(R|RN|RP)\d+$/i.test(others[0].ref)) {
          findings.push({
            level: 'warn',
            message: `网络「${n.net}」：${leds[0].ref} 与 ${others[0].ref} 直连，LED 可能缺限流电阻`,
            detail: f.name,
          })
        }
      }
      // 3) 电源网络引脚过少
      if (POWER_NET.test(n.net) && n.pins.length > 0 && n.pins.length < 2) {
        // 已由单脚网络覆盖，避免重复
      }
    }
    for (const [name, count] of seen) {
      if (count > 1) findings.push({ level: 'error', message: `网络「${name}」重复出现 ${count} 次（网表异常）`, detail: f.name })
    }
  }

  const errors = findings.filter((x) => x.level === 'error').length
  const warns = findings.filter((x) => x.level === 'warn').length
  return {
    id: ID,
    title: TITLE,
    status: errors === 0 ? 'pass' : 'fail',
    summary: errors === 0
      ? `网表 ${totalNets} 网络 / ${totalPins} 引脚${warns > 0 ? ` · ${warns} 条提示` : ''}`
      : `${errors} 个电气问题${warns > 0 ? ` · ${warns} 条提示` : ''}`,
    findings,
    evidence: { files: files.map((f) => f.name), formats, nets: totalNets, pins: totalPins },
  }
}
