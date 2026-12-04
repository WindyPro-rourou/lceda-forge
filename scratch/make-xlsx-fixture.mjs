// 从真实交付包 BOM 生成脱敏的 xlsx 测试夹具
import { readXlsx, rowsToCsv } from '../src/format/xlsx.js'
import { writeFileSync, mkdirSync, copyFileSync } from 'node:fs'

const SRC = 'F:/GPT-goal/USB_LIGHT_SENSOR_DELIVERY/USB_LIGHT_SENSOR_BOM.xlsx'
const OUT = 'F:/lceda-forge/test-fixtures/xlsx'
mkdirSync(OUT, { recursive: true })

// 直接复制真实文件作为夹具（体积小、无敏感信息：只有器件型号与立创编号）
copyFileSync(SRC, `${OUT}/sample.xlsx`)

const { rows, sheetName, sheets } = readXlsx(`${OUT}/sample.xlsx`)
console.log('sheet:', sheetName, '| sheets:', sheets.join(','))
console.log('rows:', rows.length)
console.log('header:', JSON.stringify(rows[0]))
console.log('row2:', JSON.stringify(rows[1]))
writeFileSync(`${OUT}/sample.csv`, rowsToCsv(rows), 'utf8')
console.log('也写出了 CSV 版本')
