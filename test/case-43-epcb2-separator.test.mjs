/**
 * 测试案例 43：epcb2 记录分隔符 + 矩形铺铜解析
 *
 * 来自评审：
 *   M3 · `parseRecord` 用 `indexOf('}||')` 找分隔符 —— id 或任何 JSON 字符串值里
 *        含 `}||` 时会找错位置 → JSON.parse 失败 → 记录**无声丢失**（返回 null，无标记）
 *   deepseek 2.2 · `clearance` 不支持 `["R", x, y, w, h]` 矩形铺铜
 *        （USB 灯的 POUR 就是这个格式，被解析成 3 个垃圾点，15mil 间距是巧合）
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseRecord, findSeparator } from '../src/format/epcb2.js'
import { polygonOf } from '../src/format/connectivity.js'

/* ───────────────────────── M3：分隔符扫描 ───────────────────────── */

test('case-43a: id 里含 }|| 时记录不被丢弃（评审 M3）', () => {
  const line = '{"type":"ATTR","ticket":1,"id":"a}||b"}||{"value":"X"}|'
  const r = parseRecord(line)
  // 旧实现：indexOf('}||') 找错位置 → JSON.parse 失败 → 返回 null（记录无声丢失）
  assert.notEqual(r, null, '记录不应被静默丢弃')
  assert.equal(r.type, 'ATTR')
  assert.equal(r.id, 'a}||b', 'id 应完整保留')
  assert.deepEqual(r.body, { value: 'X' })
})

test('case-43b: body 字符串值里含 }||', () => {
  const line = '{"type":"ATTR","ticket":2,"id":"x"}||{"value":"a}||b"}|'
  const r = parseRecord(line)
  assert.notEqual(r, null)
  assert.equal(r.id, 'x')
  assert.deepEqual(r.body, { value: 'a}||b' })
})

test('case-43c: 转义引号不影响扫描', () => {
  const line = '{"type":"ATTR","ticket":3,"id":"a\\"}||b"}||{"v":1}|'
  const r = parseRecord(line)
  assert.notEqual(r, null, '转义引号不应让扫描错位')
  assert.equal(r.id, 'a"}||b')
})

test('case-43d: 正常记录不回归', () => {
  const line = '{"type":"LINE","ticket":4,"id":"l1"}||{"netName":"GND","layerId":1}|'
  const r = parseRecord(line)
  assert.notEqual(r, null)
  assert.equal(r.type, 'LINE')
  assert.equal(r.body.netName, 'GND')
})

test('case-43e: 墓碑记录（空载荷）', () => {
  const r = parseRecord('{"type":"LINE","ticket":5,"id":"l2"}||')
  assert.notEqual(r, null)
  assert.equal(r.tombstone, true)
  assert.equal(r.body, null)
})

test('case-43f: 无分隔符返回 null', () => {
  assert.equal(parseRecord('garbage'), null)
  assert.equal(parseRecord(''), null)
  assert.equal(parseRecord('   '), null)
})

test('case-43g: findSeparator 跳过字符串内的 }||', () => {
  // 字符串内的 }|| 不算分隔符
  assert.equal(findSeparator('{"id":"a}||b"}||{}'), 13, '应返回字符串外的分隔符位置')
  // 正常
  assert.equal(findSeparator('{"a":1}||{"b":2}'), 6)
  // 无分隔符
  assert.equal(findSeparator('no sep'), -1)
  assert.equal(findSeparator('{"a":"x"}'), -1)
})

test('case-43h: findSeparator 处理转义反斜杠', () => {
  // `\\` 后面跟 `"` —— 反斜杠本身被转义，所以引号正常闭合
  const line = '{"id":"a\\\\"}||{"v":1}'
  const sep = findSeparator(line)
  assert.ok(sep > 0, `应找到分隔符：${sep}`)
})

test('case-43i: 多个 }|| 只有第一个字符串外的算', () => {
  const line = '{"a":"x}||y","b":"z}||w"}||{"v":1}'
  const r = parseRecord(line)
  assert.notEqual(r, null, '应正确解析')
  assert.deepEqual(r.body, { v: 1 })
})

test('case-43j: 整个文件解析时 }|| 记录不丢', () => {
  const head = '{"type":"DOCHEAD","ticket":0}||{"docType":"PCB","uuid":"p1"}|\n'
  const weird = '{"type":"ATTR","ticket":1,"id":"a}||b"}||{"value":"X"}|\n'
  const normal = '{"type":"LINE","ticket":2,"id":"l1"}||{"netName":"GND","layerId":1}|\n'
  const parsed = [head, weird, normal].map((l) => parseRecord(l)).filter((r) => r !== null)
  assert.equal(parsed.length, 3, `3 条记录都应解析出来，实际 ${parsed.length}`)
  assert.equal(parsed[1].id, 'a}||b')
})

/* ───────────────────────── deepseek 2.2：矩形铺铜 ───────────────────────── */

test('case-43k: 矩形铺铜路径 ["R", x, yBottom, w, h] 被正确识别', () => {
  // USB 灯的 POUR：`path: [["R",75,1550,2220,1535,0,0]]`，板框 bbox x=57.86..2319.20、y=0..1565
  //
  // **语义实测**：
  //   - 当作 (x,y,w,h)：y 范围 1550..3085 → 超出板框 ✘
  //   - 当作 (x1,y1,x2,y2)：y 范围 1535..1550 → 只有 15mil 高 ✘
  //   - **y 是底边，向上延伸 h**：x=75..2295、y=15..1550 → 都在板框内，
  //     四周内缩约 15mil（板框 2261×1565 vs 铺铜 2220×1535）✔
  const poly = polygonOf([['R', 75, 1550, 2220, 1535, 0, 0]])
  assert.equal(poly.length, 4, `R 路径应返回矩形 4 顶点，实际 ${poly.length}：${JSON.stringify(poly)}`)
  const xs = poly.map((p) => p[0])
  const ys = poly.map((p) => p[1])
  assert.equal(Math.min(...xs), 75, 'x 起点')
  assert.equal(Math.max(...xs), 2295, 'x 终点（75 + 2220）')
  assert.equal(Math.min(...ys), 15, 'y 顶边（1550 - 1535）')
  assert.equal(Math.max(...ys), 1550, 'y 底边')
})

test('case-43k2: R 矩形必须落在板框内（防语义误判）', () => {
  // 板框 x=57.86..2319.20、y=0..1565（USB 灯实测）
  const poly = polygonOf([['R', 75, 1550, 2220, 1535, 0, 0]])
  const board = { minX: 57.86, maxX: 2319.2, minY: 0, maxY: 1565 }
  for (const p of poly) {
    assert.ok(p[0] >= board.minX && p[0] <= board.maxX, `x=${p[0]} 超出板框 ${board.minX}..${board.maxX}`)
    assert.ok(p[1] >= board.minY && p[1] <= board.maxY, `y=${p[1]} 超出板框 ${board.minY}..${board.maxY}`)
  }
})

test('case-43l: R 路径不被当成 3 个垃圾点', () => {
  const poly = polygonOf([['R', 75, 1550, 2220, 1535, 0, 0]])
  // 旧实现：filter(typeof number) → [75,1550,2220,1535,0,0] → 3 个点 (75,1550)(2220,1535)(0,0)
  // 这是垃圾三角形，间距判定结果（15mil）纯属巧合
  const isGarbage = poly.length === 3 && poly[2][0] === 0 && poly[2][1] === 0
  assert.ok(!isGarbage, `R 路径不应解析成含 (0,0) 的垃圾三角形：${JSON.stringify(poly)}`)
})

test('case-43m: L 路径的 polygonOf 不回归', () => {
  const poly = polygonOf([[0, 0, 'L', 100, 0, 100, 100, 0, 100, 0, 0]])
  // L 路径保留首尾重复点（调用方自己去重）；关键是不回归
  assert.ok(poly.length >= 4, `L 路径应返回 ≥4 个顶点，实际 ${poly.length}`)
  assert.deepEqual(poly[0], [0, 0])
  assert.deepEqual(poly[2], [100, 100])
})

test('case-43n: R 路径的非法值返回空', () => {
  assert.deepEqual(polygonOf([['R', 'a', 'b', 'c', 'd']]), [])
  assert.deepEqual(polygonOf([['R', 0, 0, -5, 10]]), [], '负宽度应返回空')
  assert.deepEqual(polygonOf([['R', 0, 0, 0, 10]]), [], '零宽度应返回空')
})

test('case-43o: 圆路径 ["C", cx, cy, r] 离散成多边形', () => {
  const poly = polygonOf([['C', 100, 100, 50]])
  assert.equal(poly.length, 16, '圆应离散成 16 边形')
  // 所有顶点到圆心距离应为 r
  for (const p of poly) {
    const d = Math.hypot(p[0] - 100, p[1] - 100)
    assert.ok(Math.abs(d - 50) < 0.01, `顶点到圆心距离应为 50，实际 ${d}`)
  }
})
