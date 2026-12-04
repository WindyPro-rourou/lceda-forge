return await (async () => {
  const flags = [{"net":"VCC","type":"Power"},{"net":"GND","type":"Ground"}];
  const out = { flags: [], failed: [] };
  for (const f of flags) {
    try {
      const r = await eda.sch_PrimitiveNetFlag.create(f.net, f.type);
      out.flags.push({ net: f.net, type: f.type, ok: r === true || (r && r.ok !== false) });
    } catch (e) { out.failed.push({ net: f.net, reason: String(e && e.message || e).slice(0, 100) }); }
  }
  return out;
})();