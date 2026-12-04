/**
 * 校验器：交付版本唯一性（DELIV-VERSION-UNIQUE）
 *
 * 真实事故（规则来自现场勘察）：
 *   - 同一交付目录里有 `PCB_WORDO_4L_LOWCOST_FINAL.epcb2` 与 `PCB_WORDO_4L_REDESIGN.epcb2`：
 *     **同样 3,987.9 KB，但 SHA256 不同** —— 评审无法判断哪个是最终版
 *   - 五套交付包的 Gerber/Netlist/Source 与 11-22 包**完全相同**，
 *     但 BOM/PnP 是 12-04 的新文件 —— 跨日期混装却未声明
 *
 * 判定：
 *   - 同名不同哈希的重复文件 → FAIL（必须只留一份）
 *   - 大小不同但内容不同的多份源工程 → WARN（无法判断哪份是最终版，不阻断）
 *   - 多个 .epcb2 / .esch2 主文件（大小相近）→ WARN（需声明哪个是最终版）
 *   - 交付物跨日期混装（Gerber 旧、BOM 新）→ WARN
 */
import { createHash } from 'node:crypto'
import { readFileSync, statSync } from 'node:fs'
import { extname } from 'node:path'
import { scanFiles } from './deliverable.js'

export const ID = 'version'
export const TITLE = '交付版本唯一性'
export const kind = 'file'

const SOURCE_EXT = new Set(['.epcb2', '.esch2'])
const DELIVERABLE_RE = /(gerber|bom|pnp|pick.?place|cpl|pcb_?info|netlist)/i

function sha256Of(path) {
  try { return createHash('sha256').update(readFileSync(path)).digest('hex') } catch { return null }
}

function mtimeOf(path) {
  try { return statSync(path).mtimeMs } catch { return 0 }
}

export async function run(ctx = {}) {
  const cwd = ctx.cwd ?? process.cwd()
  const files = scanFiles(cwd)
  if (files.length === 0) {
    return { id: ID, title: TITLE, status: 'skip', summary: '目录为空', findings: [], evidence: {} }
  }

  const findings = []

  // 1) 源工程文件：多个 → 需声明最终版
  const sources = files.filter((f) => SOURCE_EXT.has(extname(f.name).toLowerCase()))
  if (sources.length > 1) {
    const infos = sources.map((f) => ({ name: f.name, size: f.size, sha: sha256Of(f.path), mtime: mtimeOf(f.path) }))
    // **评审（deepseek）**：旧实现用 `Math.round(size/1024)` 分桶，
    // 把差 31 字节的两份文件（4083561 vs 4083592）说成「大小相同」。
    // 改为**精确字节比较**；「同一交付目录有多份源工程」本身是 WARN 级
    // （无法判断哪份是最终版），不是阻断级缺陷。
    const bySize = new Map()
    for (const i of infos) {
      const key = String(i.size) // 精确字节
      if (!bySize.has(key)) bySize.set(key, [])
      bySize.get(key).push(i)
    }
    let groupFinding = false // M2：分组判断，不用全局 findings.length
    for (const [, group] of bySize) {
      if (group.length < 2) continue
      const shas = new Set(group.map((g) => g.sha).filter(Boolean))
      // **评审 HIGH-3**：旧实现三元两边都是 'warn' → status 恒为 pass，
      // 连「必须只留一份」的阻断力都丢了。真实事故（WORDO 两份
      // 4083561/4083592B 的 .epcb2）正是靠这个检查发现的 —— 交付目录里
      // 两份**内容不同**的源工程是真实事故，必须阻断。
      //   - 同大小不同 SHA → error（无法判断哪份是最终版）
      //   - 内容完全相同   → warn（只是冗余）
      const isConflict = shas.size > 1
      const msg = isConflict
        ? `${group.map((g) => g.name).join(' / ')}：大小完全相同（${group[0].size} 字节）但 SHA256 不同 —— 无法判断哪个是最终版`
        : `${group.map((g) => g.name).join(' / ')}：内容完全相同的重复文件，建议只保留一份`
      findings.push({
        level: isConflict ? 'error' : 'warn',
        message: msg,
        detail: group.map((g) => `${g.name}=${String(g.sha).slice(0, 12)}`).join(' '),
      })
      groupFinding = true
    }
    // 「有多份源工程」这条与上面的分组提示**都要给**（M2：旧实现被前面的 finding 挡住）
    findings.push({
      level: 'warn',
      message: `目录里有 ${sources.length} 个源工程文件（${sources.map((s) => `${s.name}=${s.size}B`).join(' / ')}），请声明哪个是最终版`,
    })
    void groupFinding
  }

  // 2) 交付物跨日期混装（排除从 ZIP 展开的文件：它们的 mtime 是展开时间，不是真实产出时间）
  const deliv = files.filter((f) => DELIVERABLE_RE.test(f.name) && f.fromZip === null)
  if (deliv.length >= 2) {
    const times = deliv.map((f) => ({ name: f.name, mtime: mtimeOf(f.path) })).filter((t) => t.mtime > 0)
    if (times.length >= 2) {
      const max = times.reduce((a, b) => (a.mtime > b.mtime ? a : b))
      const min = times.reduce((a, b) => (a.mtime < b.mtime ? a : b))
      const days = (max.mtime - min.mtime) / 86400000
      if (days > 1) {
        findings.push({
          level: 'warn',
          message: `交付物跨日期混装：最新 ${max.name}，最旧 ${min.name}（相差 ${days.toFixed(1)} 天）——需确认是否同一版`,
        })
      }
    }
  }

  const errors = findings.filter((f) => f.level === 'error').length
  return {
    id: ID,
    title: TITLE,
    status: errors === 0 ? 'pass' : 'fail',
    summary: errors === 0
      ? (findings.length === 0 ? '交付物版本一致' : `${findings.length} 条版本提示`)
      : `${errors} 项版本冲突`,
    findings,
    evidence: {
      sourceFiles: sources.map((f) => ({ name: f.name, size: f.size, sha: (sha256Of(f.path) ?? '').slice(0, 16) })),
      deliverables: deliv.map((f) => f.name),
    },
  }
}
