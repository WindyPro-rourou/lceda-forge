/**
 * 封装本体几何（从 `.epcb2` 的 FOOTPRINT 段提取）。
 *
 * 链路（实测 4.1.97）：
 *   COMPONENT.attrs.DeviceName = '{"name":"…","uuid":"<DEVICE uuid>"}'
 *     → DEVICE 段 META.attributes.Footprint = "<FOOTPRINT uuid>"
 *       → FOOTPRINT 段里的图元（单位 mil，相对封装原点）
 *
 * 本体轮廓在 **layerId 48（Component Shape Layer）** 的 POLY 里；
 * 拿不到时退化为「全部 PAD 的包围盒」（偏保守，会偏大）。
 */
import { parseRecord, splitSections } from './epcb2.js'

/** 封装本体所在图层（Component Shape Layer）。 */
export const COMPONENT_SHAPE_LAYER = 48

/**
 * 从 POLY 的 path 提取点序列（path 形如 [x, y, 'L', x, y, …]）。
 * @param {Array} path
 * @returns {Array<[number, number]>}
 */
function pathPoints(path) {
  if (!Array.isArray(path)) return []
  const nums = path.filter((v) => typeof v === 'number' && Number.isFinite(v))
  const pts = []
  for (let i = 0; i + 1 < nums.length; i += 2) pts.push([nums[i], nums[i + 1]])
  return pts
}

/** 点集包围盒。 */
function bboxOf(points) {
  if (points.length === 0) return null
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
  for (const [x, y] of points) {
    if (x < minX) minX = x
    if (x > maxX) maxX = x
    if (y < minY) minY = y
    if (y > maxY) maxY = y
  }
  return { minX, minY, maxX, maxY }
}

/**
 * 建立 FOOTPRINT uuid → 本体包围盒 的映射。
 * @param {Array} records 整个文件的记录
 * @returns {Map<string, {bbox:object, source:'shape'|'pads', title:string}>}
 */
export function footprintBodies(records) {
  const out = new Map()
  for (const sec of splitSections(records)) {
    if (sec.docType !== 'FOOTPRINT') continue
    const recs = sec.records.filter((r) => !r.tombstone)
    const meta = recs.find((r) => r.type === 'META')
    const title = String(meta?.body?.title ?? '')

    // 优先：本体轮廓层
    const shapePts = []
    for (const r of recs) {
      if (r.type !== 'POLY' || r.body === null) continue
      if (Number(r.body.layerId) !== COMPONENT_SHAPE_LAYER) continue
      shapePts.push(...pathPoints(r.body.path))
    }
    let bbox = bboxOf(shapePts)
    let source = 'shape'

    // 退路：全部焊盘
    if (bbox === null) {
      const padPts = []
      for (const r of recs) {
        if (r.type !== 'PAD' || r.body === null) continue
        const cx = Number(r.body.centerX)
        const cy = Number(r.body.centerY)
        const dp = r.body.defaultPad ?? {}
        const w = Number(dp.width ?? 0) / 2
        const h = Number(dp.height ?? 0) / 2
        if (!Number.isFinite(cx) || !Number.isFinite(cy)) continue
        padPts.push([cx - w, cy - h], [cx + w, cy + h], [cx - w, cy + h], [cx + w, cy - h])
      }
      bbox = bboxOf(padPts)
      source = 'pads'
    }
    if (bbox !== null) out.set(sec.uuid, { bbox, source, title })
  }
  return out
}

/**
 * 建立 DEVICE uuid → FOOTPRINT uuid 的映射。
 * @param {Array} records
 * @returns {Map<string, string>}
 */
export function deviceFootprints(records) {
  const out = new Map()
  for (const sec of splitSections(records)) {
    if (sec.docType !== 'DEVICE') continue
    const meta = sec.records.find((r) => r.type === 'META')
    const fp = meta?.body?.attributes?.Footprint
    if (typeof fp === 'string' && fp !== '') out.set(sec.uuid, fp)
  }
  return out
}

/**
 * 局部点 → 板坐标（含底层 Y 镜像），与官方 `getState_X/Y` 回读对齐。
 * 底层（layerId 2）实测需先 y = -y 再旋转。
 * @param {[number, number]} pt
 * @param {{x:number,y:number,angle:number,layer:number}} placement
 * @returns {[number, number]}
 */
export function toBoard(pt, placement) {
  let [x, y] = pt
  if (placement.layer === 2) y = -y
  const rad = (Number(placement.angle) || 0) * Math.PI / 180
  const c = Math.cos(rad)
  const s = Math.sin(rad)
  return [x * c - y * s + placement.x, x * s + y * c + placement.y]
}

/**
 * 元件在板上的本体包围盒（把局部 bbox 的 4 个角变换后取新 bbox）。
 * @param {object} localBBox
 * @param {object} placement
 */
export function placedBBox(localBBox, placement) {
  const corners = [
    [localBBox.minX, localBBox.minY],
    [localBBox.maxX, localBBox.minY],
    [localBBox.maxX, localBBox.maxY],
    [localBBox.minX, localBBox.maxY],
  ].map((p) => toBoard(p, placement))
  return bboxOf(corners)
}

/**
 * 建立 FOOTPRINT uuid → 焊盘列表 的映射（用于连通性分析）。
 * @param {Array} records
 * @returns {Map<string, Array<{num:string, cx:number, cy:number, w:number, h:number, layerId:number, through:boolean}>>}
 */
export function footprintPads(records) {
  const out = new Map()
  for (const sec of splitSections(records)) {
    if (sec.docType !== 'FOOTPRINT') continue
    const pads = []
    for (const r of sec.records) {
      if (r.type !== 'PAD' || r.body === null || r.tombstone) continue
      const cx = Number(r.body.centerX)
      const cy = Number(r.body.centerY)
      if (!Number.isFinite(cx) || !Number.isFinite(cy)) continue
      const dp = r.body.defaultPad ?? {}
      const layerId = Number(r.body.layerId ?? 1)
      pads.push({
        num: String(r.body.num ?? ''),
        cx,
        cy,
        w: Number(dp.width ?? 0),
        h: Number(dp.height ?? 0),
        layerId,
        through: layerId === 12, // 12 = Multi-Layer（通孔焊盘）
      })
    }
    if (pads.length > 0) out.set(sec.uuid, pads)
  }
  return out
}

/**
 * 提取 PCB 上的元件摆放信息。
 * @param {Array} records
 * @returns {Array<{id:string, designator:string, layer:number, x:number, y:number, angle:number, deviceUuid:string}>}
 */
export function componentPlacements(records) {
  const pcb = splitSections(records).find((s) => s.docType === 'PCB')
  const src = pcb !== undefined ? pcb.records : records
  const out = []
  for (const r of src) {
    if (r.type !== 'COMPONENT' || r.body === null || r.tombstone) continue
    const attrs = r.body.attrs ?? {}
    let deviceUuid = ''
    try { deviceUuid = String(JSON.parse(attrs.DeviceName ?? '{}').uuid ?? '') } catch { /* not json */ }
    out.push({
      id: String(r.id),
      designator: String(attrs.Designator ?? attrs['Unique ID'] ?? r.id).slice(0, 40),
      layer: Number(r.body.layerId ?? 1),
      x: Number(r.body.x ?? 0),
      y: Number(r.body.y ?? 0),
      angle: Number(r.body.angle ?? 0),
      deviceUuid,
    })
  }
  return out
}

/** 两个包围盒的重叠量（>0 表示相交）。 */
export function overlapOf(a, b) {
  const ox = Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX)
  const oy = Math.min(a.maxY, b.maxY) - Math.max(a.minY, b.minY)
  return ox > 0 && oy > 0 ? { ox, oy } : null
}
