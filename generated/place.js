return await (async () => {
  const items = [{"ref":"R1","lib":"R0603","value":"1k","x":330,"y":545},{"ref":"D1","lib":"LED0603","value":"RED","x":80,"y":545}];
  const out = { placed: [], failed: [], api: 'sch_SourcePrimitiveComponent' };
  for (const it of items) {
    try {
      const search = await eda.lib_Device.search(it.lib);
      const first = Array.isArray(search) ? search[0] : null;
      if (!first) { out.failed.push({ ref: it.ref, reason: '库搜索无结果：' + it.lib }); continue; }
      const r = await eda.sch_SourcePrimitiveComponent.add(first, it.x, it.y);
      out.placed.push({ ref: it.ref, lib: it.lib, x: it.x, y: it.y, ok: r === true || (r && r.ok !== false) });
    } catch (e) {
      out.failed.push({ ref: it.ref, reason: String(e && e.message || e).slice(0, 120) });
    }
  }
  return out;
})();