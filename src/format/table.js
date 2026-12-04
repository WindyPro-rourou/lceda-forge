/**
 * 表格文件统一读取：CSV / TXT / XLSX → { headers, rows }
 *
 * 真实交付包的 BOM / PnP / 购物车**基本都是 xlsx**，所以必须支持；
 * 零依赖实现见 src/format/xlsx.js。
 */
import { readFileSync } from 'node:fs'
import { extname } from 'node:path'
import { readXlsx } from './xlsx.js'
import { parseBom, pickColumns, splitLine } from '../checks/bom.js'

export const SHEET_EXT = new Set(['.csv', '.txt', '.tsv', '.xlsx'])

/**
 * 读表格文件为 { headers, rows }（rows 是对象数组，键为表头）。
 * @param {string} path
 * @returns {{headers:string[], rows:object[], sheetName?:string, sheets?:string[]}}
 */
export function readTable(path) {
  const ext = extname(path).toLowerCase()
  if (ext === '.xlsx') {
    const { rows, sheetName, sheets } = readXlsx(path)
    const headers = (rows[0] ?? []).map((h) => String(h ?? '').trim())
    const out = rows.slice(1).map((r) => {
      const row = {}
      headers.forEach((h, i) => { row[h] = r[i] ?? '' })
      return row
    })
    return { headers, rows: out, sheetName, sheets }
  }
  const text = readFileSync(path, 'utf8')
  if (ext === '.tsv') {
    const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim() !== '')
    if (lines.length === 0) return { headers: [], rows: [] }
    const headers = splitLine(lines[0], '\t')
    const rows = lines.slice(1).map((line) => {
      const cells = splitLine(line, '\t')
      const row = {}
      headers.forEach((h, i) => { row[h] = cells[i] ?? '' })
      return row
    })
    return { headers, rows }
  }
  const { headers, rows } = parseBom(text)
  return { headers, rows }
}

export { pickColumns }
