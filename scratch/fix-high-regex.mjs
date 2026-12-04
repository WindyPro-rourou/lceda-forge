// 修 minimax-M4 报告的 HIGH 项：3 个正则 \b 漏判 + 铜层正则不统一 + erc 电阻正则过宽
import { readFileSync, writeFileSync } from 'node:fs'

const ROOT = 'F:/lceda-forge'
const changes = []

function patch(file, pairs) {
  const P = `${ROOT}/${file}`
  let s = readFileSync(P, 'utf8')
  const before = s
  for (const [a, b] of pairs) {
    if (s.includes(a)) s = s.split(a).join(b)
    else changes.push(`⚠ ${file}: 未找到 ${JSON.stringify(a.slice(0, 60))}`)
  }
  if (s !== before) {
    writeFileSync(P, s, 'utf8')
    changes.push(`✔ ${file}`)
  }
}

// ── H10：GND/PWR 正则的 \b 漏判带后缀的网络名 ──
// `\b` 要求其后是非单词字符，但 `_` 和数字是单词字符 → GND_A / GND1 / VCC_3V3 全部漏判
patch('src/checks/clearance.js', [
  ['/^(GND|AGND|DGND|PGND|VSS)\\b/i', '/^(GND|AGND|DGND|PGND|VSS)(?![A-Za-z])/i'],
  ['/^(VCC|VDD|VBUS|VIN|VSYS|VBAT|PMID|\\+?\\d+V\\d*)\\b/i', '/^(VCC|VDD|VBUS|VIN|VSYS|VBAT|PMID|\\+?\\d+V\\d*)(?![A-Za-z])/i'],
])
patch('src/checks/stackup-quality.js', [
  ['const GND_NET = /^(GND|AGND|DGND|PGND|VSS)\\b/i', 'const GND_NET = /^(GND|AGND|DGND|PGND|VSS)(?![A-Za-z])/i'],
  ['const PWR_NET = /^(VCC|VDD|VBUS|VIN|VSYS|VBAT|PMID|\\+?\\d+V\\d*)\\b/i', 'const PWR_NET = /^(VCC|VDD|VBUS|VIN|VSYS|VBAT|PMID|\\+?\\d+V\\d*)(?![A-Za-z])/i'],
])

// ── H11：isHighSpeed 的 \b 漏判 + USB_VBUS 是电源不是高速 ──
patch('src/checks/three-w.js', [
  ['/(^|_)(CLK|CLOCK|SCLK|MCLK|PCLK|HCLK|XTAL|OSC)\\b/i', '/(^|_)(CLK|CLOCK|SCLK|MCLK|PCLK|HCLK|XTAL|OSC)(?![A-Za-z])/i'],
  ['/(^|_)(DP|DM|DN|DATA[+-])\\b/i,  // 差分对（不含裸 P/N，避免 BAT_P 误判）', '/(^|_)(DP|DM|DN|DATA[+-])(?![A-Za-z])/i,  // 差分对（不含裸 P/N，避免 BAT_P 误判）'],
  ['/^(USB|HS|USB_?D[PM]|USB_?VBUS)$/i,', '/^(USB|HS|USB_?D[PM])$/i,  // USB_VBUS 是电源，已移除'],
  ['/(^|_)(VIDEO|CVBS|RGB|HDMI|MIPI|LVDS|EDP|DSI|CSI)\\b/i', '/(^|_)(VIDEO|CVBS|RGB|HDMI|MIPI|LVDS|EDP|DSI|CSI)(?![A-Za-z])/i'],
  ['/(^|_)(AUDIO|I2S|SAI|SPK|MIC|AMP)\\b/i', '/(^|_)(AUDIO|I2S|SAI|SPK|MIC|AMP)(?![A-Za-z])/i'],
  ['/(^|_)(RST|RESET|NRST|SRST)\\b/i', '/(^|_)(RST|RESET|NRST|SRST)(?![A-Za-z])/i'],
  ['/(^|_)(SPI|QSPI|SDIO|ETH|RGMII|MII|CAN|UART_?TX|UART_?RX)\\b/i', '/(^|_)(SPI|QSPI|SDIO|ETH|RGMII|MII|CAN|UART_?TX|UART_?RX)(?![A-Za-z])/i'],
  ['/(^|_)(RF|ANT|ANTENNA|BLE|WIFI|2G4|5G)\\b/i', '/(^|_)(RF|ANT|ANTENNA|BLE|WIFI|2G4|5G)(?![A-Za-z])/i'],
])

// ── H9：erc 电阻正则过宽（REF1/RS232/RESET/RST1/RX1 都被当电阻）──
patch('src/checks/erc.js', [
  ['!/^(R|RN|RP)/i.test(others[0].ref)', '!/^(R|RN|RP)\\d+$/i.test(others[0].ref)'],
])

// ── C5：四个检查器的铜层正则不一致（dfm 漏 g\d+）──
patch('src/checks/dfm.js', [
  ['/\\.(gtl|gbl|gl\\d+|gp\\d+)$/i', '/\\.(gtl|gbl|g\\d+|gl\\d+|gp\\d+)$/i'],
])

console.log(changes.join('\n'))
