// 修 gerber-geom：使用真实 PCBInfo 解析器（中文「板子尺寸」格式）+ 铜层数核对
import { readFileSync, writeFileSync } from 'node:fs'

const P = 'F:/lceda-forge/src/checks/gerber-geom.js'
let s = readFileSync(P, 'utf8')

s = s.replace(
  "import { parseGerber, bboxSizeMm } from '../format/gerber.js'",
  "import { parseGerber, bboxSizeMm } from '../format/gerber.js'\nimport { parsePcbInfo, parsePcbInfoSize } from '../format/pcbinfo.js'",
)

s = s.replace(
  `  // 2) PCBInfo 尺寸
  const infoFile = files.find((f) => /pcb_?info/i.test(f.name))
  let declared = null
  if (infoFile !== undefined) {
    declared = parsePcbInfoSize(readFileSync(infoFile.path, 'utf8'))
  }`,
  `  // 2) PCBInfo（真实格式：板子尺寸 / 层 / 元件 / 焊盘 / 过孔 / 铺铜）
  const infoFile = files.find((f) => /pcb_?info/i.test(f.name))
  let declared = null
  let pcbInfo = null
  if (infoFile !== undefined) {
    pcbInfo = parsePcbInfo(readFileSync(infoFile.path, 'utf8'))
    declared = pcbInfo.widthMm === null ? null : { widthMm: pcbInfo.widthMm, heightMm: pcbInfo.heightMm, raw: pcbInfo.sizeRaw }
  }`,
)

s = s.replace(
  `  // 4) 铜层数（可选）
  const copper = files.filter((f) => COPPER_RE.test(f.name))
  if (Array.isArray(expect.copperLayers) && copper.length !== expect.copperLayers[0]) {`,
  `  // 4) 铜层数：优先与 PCBInfo 声明比对，其次用配置期望
  const copper = files.filter((f) => COPPER_RE.test(f.name))
  const expectedCopper = Array.isArray(expect.copperLayers)
    ? expect.copperLayers[0]
    : (pcbInfo !== null && pcbInfo.copperLayers !== null ? pcbInfo.copperLayers : null)
  if (expectedCopper !== null && copper.length !== expectedCopper) {`,
)

s = s.replace(
  `    findings.push({
      level: 'error',
      message: \`铜层文件 \${copper.length} 个 ≠ 期望 \${expect.copperLayers[0]} 层\`,
      detail: copper.map((f) => f.name).join(', '),
    })`,
  `    findings.push({
      level: 'error',
      message: \`铜层文件 \${copper.length} 个 ≠ 期望 \${expectedCopper} 层\`,
      detail: copper.map((f) => f.name).join(', '),
    })`,
)

s = s.replace(
  `      copperLayers: copper.length,
      pcbInfo: infoFile?.name ?? null,`,
  `      copperLayers: copper.length,
      declaredCopperLayers: pcbInfo?.copperLayers ?? null,
      pcbInfo: infoFile?.name ?? null,`,
)

// 重新导出旧名，保持测试兼容
if (!s.includes('export { parsePcbInfoSize }')) {
  s += '\nexport { parsePcbInfoSize }\n'
}

writeFileSync(P, s, 'utf8')
console.log('gerber-geom patched:', s.includes('parsePcbInfo('), '| copper:', s.includes('expectedCopper'))
