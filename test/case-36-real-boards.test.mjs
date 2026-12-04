/**
 * 测试案例 36：真实交付包回归
 *
 * 评审（minimax-M4）指出最严重缺口：**三套真实交付包没有回归测试**。
 * 所有检查器只在手造的理想夹具（0.0–6.1KB）上验证过，而真实事故
 * （板框差 2.55mm、孔数对不上、料号错配）都发生在真实数据上。
 *
 * ## 设计
 *
 * - 用 `existsSync` 守卫：包不在就 `skip`，**不阻塞 CI**（包不进仓库）
 * - 断言的是**结论快照**（哪些检查器 pass/fail/skip），不是具体数值
 *   → 既能抓住「检查器行为漂移」，又不会因无关紧要的数值变化而误报
 * - 真实包在 `F:\GPT-goal\`（Windows 本机）；其它平台自动 skip
 *
 * ## 快照基线（2026-12-04 核对）
 *
 * 样本 A `WORDO_4L_LOWCOST_FINAL_20261122`：
 *   3 项 FAIL（drill-dedup / version / bom-pnp）—— 全部是真实缺陷
 *   16 项 PASS（含 courtyard / connectivity / clearance / silkscreen / island / three-w / stackup-quality）
 *
 * 样本 B `USB_LIGHT_SENSOR_DELIVERY`：
 *   3 项 FAIL（drill-dedup / gerber-geom / bom-pnp）—— 全部是真实缺陷
 *
 * 样本 D `WORDO_最终交付_5套_20261204`：
 *   1 项 FAIL（drill-dedup）
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { runChecks } from '../src/checks/index.js'

const PKGS = [
  {
    label: 'A', name: 'WORDO_4L_LOWCOST_FINAL_20261122',
    // connectivity 从「全部连通」变成 fail —— **评审 CRITICAL-2 修复后暴露的真实断网**：
    // 9 个 GND 焊盘（C1-1/C2-1/C3-1/D1-3/D2-3/R8-1/R9-1/U8-1/U12-5）
    // 不在任何**实际铜皮**（POURED.pourFill）内。旧实现用 POUR 设计区域判定 → 假 PASS。
    failIds: ['drill-dedup', 'bom-pnp', 'connectivity'],
    // 评审指出：MUST_PASS 里的 `skip → continue` 会让「检查器退化成永远 skip」测不出来。
    // 所以 skip 项也做精确快照断言。
    skipIds: ['bom', 'drc', 'net-pcb', 'netlist', 'preflight'],
  },
  {
    label: 'B', name: 'USB_LIGHT_SENSOR_DELIVERY',
    failIds: ['drill-dedup', 'gerber-geom', 'bom-pnp'],
    skipIds: ['bom', 'drc', 'net-pcb', 'netlist', 'preflight'],
  },
  {
    label: 'D', name: 'WORDO_最终交付_5套_20261204',
    failIds: ['drill-dedup'],
    skipIds: ['bom', 'connectivity', 'courtyard', 'design-rule', 'drc', 'format', 'island', 'net-pcb', 'netlist', 'preflight', 'silkscreen', 'stackup', 'stackup-quality', 'three-w', 'via-dfm'],
  },
]

/**
 * 检查器在真实板上的结论快照：必须 PASS 的（几何/规则类零误报证据）。
 *
 * 注：connectivity 不在此列 —— 第 5 轮评审修掉「结构性漏报」后，
 * 样本 A 暴露了真实的 GND 断网（9 个焊盘不在实际铜皮内）。
 * 旧实现用 POUR 设计区域判定 → 假 PASS。所以它是**真阳性**不是误报。
 */
const MUST_PASS = [
  'courtyard', 'clearance', 'silkscreen', 'island', 'three-w', 'stackup-quality',
  'stackup', 'format', 'dfm', 'via-dfm', 'erc', 'drill-count', 'deliverable', 'bom-file',
  'design-rule', // 已修：从 .epcb2 的 RULE 记录读线宽规则（deepseek 4.1）
  // 注：connectivity 不在 MUST_PASS —— 评审 CRITICAL-2 修复后，样本 A 暴露了
  // 真实的 GND 断网（9 个焊盘不在实际铜皮内）。旧实现用 POUR 设计区域判定 → 假 PASS。
]

for (const pkg of PKGS) {
  const dir = `F:/GPT-goal/${pkg.name}`

  test(`case-36-${pkg.label}: ${pkg.name} 回归`, async (t) => {
    if (!existsSync(dir)) {
      t.skip(`真实包不存在：${dir}`)
      return
    }
    const results = await runChecks({ cwd: dir, connector: undefined })
    assert.ok(Array.isArray(results) && results.length > 0)

    const byId = new Map(results.map((r) => [r.id, r]))
    const failed = results.filter((r) => r.status === 'fail').map((r) => r.id).sort()
    const errored = results.filter((r) => r.status === 'error').map((r) => r.id)
    const skipped = results.filter((r) => r.status === 'skip').map((r) => r.id).sort()

    // 1) 不能有 error（真实板不该让检查器崩）
    assert.deepEqual(errored, [], `${pkg.label}: 不应有 error：${errored.join(', ')}`)

    // 2) 失败项必须正好是已知真实缺陷（多了=误报，少了=漏报）
    assert.deepEqual(failed, [...pkg.failIds].sort(),
      `${pkg.label}: 失败项漂移\n  实际: ${failed.join(', ')}\n  期望: ${pkg.failIds.join(', ')}\n  跳过: ${skipped.join(', ')}`)

    // 3) skip 项也做精确快照（防止「检查器退化成永远 skip」—— 评审指出的漏网）
    assert.deepEqual(skipped, [...pkg.skipIds].sort(),
      `${pkg.label}: 跳过项漂移（检查器可能退化成永远 skip）\n  实际: ${skipped.join(', ')}\n  期望: ${pkg.skipIds.join(', ')}`)

    // 4) 关键检查器必须 PASS（几何/规则类零误报）
    for (const id of MUST_PASS) {
      const r = byId.get(id)
      if (r === undefined) continue // 该包没有这个检查器
      // 只有在快照里明确记为 skip 的才放过；否则必须 pass
      if (pkg.skipIds.includes(id)) continue
      assert.equal(r.status, 'pass',
        `${pkg.label}/${id} 应 PASS，实际 ${r.status}：${r.summary}\n  ${JSON.stringify(r.findings?.slice(0, 3) ?? [])}`)
    }
  })
}

test('case-36x: 真实板回归基线说明', () => {
  // 这个测试本身不跑检查，只记录基线意图，防止有人误删上面三个测试
  assert.equal(PKGS.length, 3)
  assert.equal(MUST_PASS.length, 15)
  for (const p of PKGS) assert.ok(p.failIds.length > 0, '每套包都应有已知真实缺陷')
})
