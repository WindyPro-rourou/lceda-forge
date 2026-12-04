/**
 * 制造交付：把 PCB 的 Gerber / BOM / 坐标 / 板信息打成可打样的一套文件。
 *
 * 真机踩坑（务必保留）：
 *  - `pcb_ManufactureData.getGerberFile()` **必须无参调用**；带 layers 参数会返回 null。
 *  - `getManufactureData()` 会挂起（254s 无返回），不要用。
 *  - 返回的都是 File/Blob，要 `arrayBuffer()` 转 base64，再落到本地。
 */
import { promises as fsp } from 'node:fs'
import { join, resolve } from 'node:path'

export const CODE = `return await (async () => {
  const out = { files: [], errors: [] };
  const toB64 = async (f) => {
    if (!f) return null;
    const buf = new Uint8Array(await f.arrayBuffer());
    let bin = '';
    for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
    return btoa(bin);
  };
  const push = async (kind, loader) => {
    try {
      const f = await loader();
      if (!f) { out.errors.push(kind + ': 返回 null'); return; }
      const b64 = await toB64(f);
      out.files.push({ kind, name: String(f.name || kind), size: Number(f.size || 0), b64 });
    } catch (e) { out.errors.push(kind + ': ' + String(e && e.message || e).slice(0, 120)); }
  };
  await push('gerber', () => eda.pcb_ManufactureData.getGerberFile());
  await push('bom', () => eda.sch_ManufactureData.getBomFile('BOM', 'xlsx'));
  await push('pnp', () => eda.pcb_ManufactureData.getPickAndPlaceFile());
  await push('info', () => eda.pcb_ManufactureData.getPcbInfoFile());
  return out;
})();`

/**
 * 导出交付包到本地目录。
 * @param {object} opts
 * @param {object} opts.connector
 * @param {string} opts.outDir
 * @returns {Promise<{ok:boolean, dir:string, files:Array, errors:string[]}>}
 */
export async function exportPackage({ connector, outDir }) {
  const dir = resolve(outDir ?? 'dist')
  await fsp.mkdir(dir, { recursive: true })
  const r = await connector.invoke(CODE, 240000)
  if (!r.ok) return { ok: false, dir, files: [], errors: [r.error] }
  let data = null
  try { data = JSON.parse(r.result) } catch { data = null }
  if (data === null) return { ok: false, dir, files: [], errors: ['导出返回格式异常'] }

  const files = []
  for (const f of data.files ?? []) {
    const safeName = String(f.name ?? f.kind).replace(/[\\/:*?"<>|]/g, '_')
    const target = join(dir, safeName)
    try {
      const buf = Buffer.from(String(f.b64 ?? ''), 'base64')
      await fsp.writeFile(target, buf)
      files.push({ kind: f.kind, name: safeName, size: buf.length, path: target })
    } catch (error) {
      ;(data.errors ??= []).push(`${f.kind}: 写盘失败 ${error?.message ?? error}`)
    }
  }
  const manifest = {
    generatedAt: new Date().toISOString(),
    tier: r.tier ?? '',
    files,
    errors: data.errors ?? [],
  }
  await fsp.writeFile(join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8')
  return { ok: files.length > 0, dir, files, errors: data.errors ?? [] }
}
