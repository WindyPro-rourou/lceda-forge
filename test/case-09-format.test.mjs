/**
 * 测试案例 09：工程文件格式合法性
 *
 * 依据：`.eprj3` 的行式记录格式对「行尾 | + LF、UTF-8 无 BOM、首记录 DOCHEAD」很敏感；
 * 手写/脚本生成的工程文件一旦格式坏，编辑器会打不开或静默丢图元。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import * as fmt from '../src/checks/format.js'

const fx = (p) => fileURLToPath(new URL(`../test-fixtures/${p}`, import.meta.url))

test('case-09a: 合法记录文件 → ok', () => {
  const text = '{"type":"DOCHEAD","ticket":0,"id":""}||{"docType":"PCB","uuid":"p1"}|\n'
    + '{"type":"LAYER","ticket":1,"id":"l1"}||{"layerId":1,"name":"Top"}|\n'
  const r = fmt.validateRecordText(text)
  assert.equal(r.ok, true)
  assert.equal(r.total, 2)
  assert.equal(r.hasDocHead, true)
  assert.deepEqual(r.types, { DOCHEAD: 1, LAYER: 1 })
})

test('case-09b: 缺 DOCHEAD → 不合法并点名', () => {
  const text = '{"type":"LAYER","ticket":1,"id":"l1"}||{"layerId":1}|\n'
  const r = fmt.validateRecordText(text)
  assert.equal(r.ok, false)
  assert.equal(r.hasDocHead, false)
})

test('case-09c: 行尾缺 | → 报行号（中间行；末行缺分隔符是官方常态）', () => {
  const text = '{"type":"DOCHEAD","ticket":0,"id":""}||{"docType":"PCB"}|\n{"type":"META","ticket":1,"id":""}||{"a":1}\n{"type":"META","ticket":2,"id":""}||{"b":2}|\n'
  const r = fmt.validateRecordText(text)
  assert.equal(r.ok, false)
  assert.equal(r.invalid[0].line, 2)
  assert.match(r.invalid[0].reason, /行尾缺少/)
})

test('case-09c2: 末行缺 `|` → 合法（`|` 是分隔符不是终止符）', () => {
  const text = '{"type":"DOCHEAD","ticket":0,"id":""}||{"docType":"PCB"}|\n{"type":"META","ticket":1,"id":""}||{"a":1}'
  const r = fmt.validateRecordText(text)
  assert.equal(r.ok, true, JSON.stringify(r.invalid))
  assert.equal(r.trailingSeparatorMissing, true)
})

test('case-09d: UTF-8 BOM → 报错（官方要求纯 UTF-8）', () => {
  const text = '\uFEFF{"type":"DOCHEAD","ticket":0,"id":""}||{"docType":"PCB"}|\n'
  const r = fmt.validateRecordText(text)
  assert.equal(r.ok, false)
  assert.match(r.invalid[0].reason, /BOM/)
})

test('case-09e: 载荷不是 JSON → 报错', () => {
  const text = '{"type":"DOCHEAD","ticket":0,"id":""}||{"docType":"PCB"}|\n{"type":"META","ticket":1,"id":""}||{broken|\n'
  const r = fmt.validateRecordText(text)
  assert.equal(r.ok, false)
  assert.equal(r.invalid[0].line, 2)
})

test('case-09f: 目录级检查 —— 好工程 pass / 坏工程 fail', async () => {
  const good = await fmt.run({ cwd: fx('e2e-project') })
  assert.equal(good.status, 'pass', JSON.stringify(good.findings))
  const bad = await fmt.run({ cwd: fx('format-bad') })
  assert.equal(bad.status, 'fail')
  assert.ok(bad.findings.some((f) => /缺少 DOCHEAD/.test(f.message)))
})

test('case-09g: 非文件夹工程 → skip', async () => {
  const r = await fmt.run({ cwd: fx('delivery-complete') })
  assert.equal(r.status, 'skip')
})
