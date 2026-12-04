/**
 * 校验器注册表 + 执行器。
 *
 * 每个校验返回统一结构：
 *   { id, title, status: 'pass'|'fail'|'skip'|'error', summary, findings[], evidence }
 */
import * as drc from './drc.js'
import * as netlist from './netlist.js'
import * as bom from './bom.js'
import * as stackup from './stackup.js'
import * as drillDedup from './drill-dedup.js'
import * as deliverable from './deliverable.js'
import * as gerberGeom from './gerber-geom.js'
import * as dfm from './dfm.js'
import * as formatCheck from './format.js'
import * as drillCount from './drill-count.js'
import * as bomPnp from './bom-pnp.js'
import * as bomFile from './bom-file.js'
import * as erc from './erc.js'
import * as designRule from './design-rule.js'
import * as viaDfm from './via-dfm.js'
import * as version from './version.js'
import * as courtyard from './courtyard.js'
import * as connectivity from './connectivity.js'
import * as clearance from './clearance.js'
import * as silkscreen from './silkscreen.js'
import * as island from './island.js'
import * as threeW from './three-w.js'
import * as stackupQuality from './stackup-quality.js'
import * as preflight from './preflight.js'
import * as netPcb from './net-pcb.js'

export const CHECKS = [preflight, drc, netlist, netPcb, bom, bomFile, stackup, drillDedup, drillCount, deliverable, version, gerberGeom, dfm, formatCheck, bomPnp, erc, designRule, viaDfm, courtyard, connectivity, clearance, silkscreen, island, threeW, stackupQuality]

/** 需要同时拿到 connector 与 cwd 的 api 类检查（其余 api 类只吃 connector）。 */
const NEEDS_CONTEXT = new Set(['net-pcb'])

export function listChecks() {
  return CHECKS.map((c) => ({ id: c.ID, title: c.TITLE, kind: c.kind ?? 'api' }))
}

/**
 * 依次运行校验。
 * @param {object} opts
 * @param {object} opts.connector 连接器（api 类校验需要）
 * @param {string} [opts.cwd] 工程目录（file 类校验需要）
 * @param {object} [opts.config]
 * @param {string[]} [opts.only] 只跑指定 id
 * @returns {Promise<Array>}
 */
export async function runChecks({ connector, cwd = process.cwd(), config = {}, only } = {}) {
  const selected = Array.isArray(only) && only.length > 0
    ? CHECKS.filter((c) => only.includes(c.ID))
    : CHECKS
  const results = []
  for (const check of selected) {
    // api 类检查需要连接器；没有连接器（离线）时直接 skip，不报 error
    const needsConnector = check.kind !== 'file'
    if (needsConnector && (connector === undefined || connector === null || typeof connector.invoke !== 'function')) {
      results.push({
        id: check.ID,
        title: check.TITLE,
        status: 'skip',
        summary: '需要连接编辑器（离线模式跳过）',
        findings: [],
        evidence: {},
      })
      continue
    }
    try {
      const needsCtx = check.kind === 'file' || NEEDS_CONTEXT.has(check.ID)
      const result = needsCtx
        ? await check.run({ cwd, config, connector })
        : await check.run(connector)
      results.push(result)
    } catch (error) {
      results.push({
        id: check.ID,
        title: check.TITLE,
        status: 'error',
        summary: `校验异常：${error?.message ?? error}`,
        findings: [],
        evidence: {},
      })
    }
  }
  return results
}

/** 汇总：任一 fail/error → 不通过。 */
export function summarize(results) {
  const counts = { pass: 0, fail: 0, skip: 0, error: 0 }
  for (const r of results) counts[r.status] = (counts[r.status] ?? 0) + 1
  return {
    ...counts,
    total: results.length,
    ok: counts.fail === 0 && counts.error === 0,
  }
}
