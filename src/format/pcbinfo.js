/**
 * PCBInfo 文本解析（嘉立创 EDA 导出的板信息）。
 *
 * 真实格式（中文客户端 4.1.9x）：
 *   板子尺寸: 		3937mil x 3937mil
 *   层: 		总计 24, 铜箔层 4
 *   元件: 		总计 102,顶层 15,底层 87
 *   焊盘: 		总计 367, 顶面表贴 85,底面表贴 228,金属化孔 49, 非金属化孔 5
 *   网络: 		总计 72, 未布线 0
 *   过孔: 		总计 111, 通孔 111, 盲埋孔 0
 *   铺铜区域: 		4
 *   挖槽区域: 		7
 *
 * 也兼容英文/旧格式：`Size : 3937 x 3937 mil`。
 */

/**
 * @param {string} text
 * @returns {{
 *   widthMm:number|null, heightMm:number|null, sizeRaw:string|null,
 *   copperLayers:number|null, totalLayers:number|null,
 *   components:number|null, pads:number|null, nets:number|null,
 *   vias:number|null, pours:number|null, slots:number|null,
 *   drillPth:number|null, drillNpth:number|null, time:string
 * }}
 */
export function parsePcbInfo(text) {
  const t = String(text ?? '')
  const out = {
    widthMm: null, heightMm: null, sizeRaw: null,
    copperLayers: null, totalLayers: null,
    components: null, pads: null, nets: null,
    vias: null, pours: null, slots: null,
    drillPth: null, drillNpth: null, time: '',
  }

  // 尺寸：中文「板子尺寸」或英文 Size
  const size = /(?:板子尺寸|Size)\s*[:：]\s*([\d.]+)\s*(mil|mm)?\s*[x×]\s*([\d.]+)\s*(mil|mm)?/i.exec(t)
  if (size !== null) {
    const unit = (size[2] ?? size[4] ?? 'mil').toLowerCase()
    const k = unit === 'mm' ? 1 : 0.0254
    out.widthMm = round2(Number(size[1]) * k)
    out.heightMm = round2(Number(size[3]) * k)
    out.sizeRaw = size[0].replace(/\s+/g, ' ').trim()
    if (!Number.isFinite(out.widthMm) || !Number.isFinite(out.heightMm)) {
      out.widthMm = null
      out.heightMm = null
    }
  }

  // 层：总计 24, 铜箔层 4
  const layer = /层\s*[:：]\s*总计\s*(\d+)\s*[,，]\s*铜箔层\s*(\d+)/.exec(t)
  if (layer !== null) {
    out.totalLayers = Number(layer[1])
    out.copperLayers = Number(layer[2])
  }

  // 元件：总计 102,顶层 15,底层 87
  const comp = /元件\s*[:：]\s*总计\s*(\d+)/.exec(t)
  if (comp !== null) out.components = Number(comp[1])

  // 焊盘：总计 367, ..., 金属化孔 49, 非金属化孔 5
  const pad = /焊盘\s*[:：]\s*总计\s*(\d+)([^\n]*)/.exec(t)
  if (pad !== null) {
    out.pads = Number(pad[1])
    const pth = /金属化孔\s*(\d+)/.exec(pad[2])
    const npth = /非金属化孔\s*(\d+)/.exec(pad[2])
    if (pth !== null) out.drillPth = Number(pth[1])
    if (npth !== null) out.drillNpth = Number(npth[1])
  }

  // 网络：总计 72
  const net = /网络\s*[:：]\s*总计\s*(\d+)/.exec(t)
  if (net !== null) out.nets = Number(net[1])

  // 过孔：总计 111, 通孔 111, 盲埋孔 0
  const via = /过孔\s*[:：]\s*总计\s*(\d+)/.exec(t)
  if (via !== null) out.vias = Number(via[1])

  // 铺铜区域 / 挖槽区域
  const pour = /铺铜区域\s*[:：]\s*(\d+)/.exec(t)
  if (pour !== null) out.pours = Number(pour[1])
  const slot = /挖槽区域\s*[:：]\s*(\d+)/.exec(t)
  if (slot !== null) out.slots = Number(slot[1])

  // 时间
  const time = /时间\s*[:：]\s*([^\n]+)/.exec(t)
  if (time !== null) out.time = time[1].trim()

  return out
}

/** 兼容旧导出名：只取尺寸。 */
export function parsePcbInfoSize(text) {
  const p = parsePcbInfo(text)
  if (p.widthMm === null) return null
  return { widthMm: p.widthMm, heightMm: p.heightMm, unit: /mm/i.test(p.sizeRaw ?? '') ? 'mm' : 'mil', raw: p.sizeRaw }
}

const round2 = (n) => Math.round(n * 100) / 100
