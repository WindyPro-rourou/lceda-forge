return await (async () => {
  const nets = {"VCC":["R1-1"],"LED_A":["R1-2","D1-1"],"GND":["D1-2"]};
  const out = { wires: [], failed: [], skipped: [] };
  for (const [net, pins] of Object.entries(nets)) {
    if (pins.length < 2) { out.skipped.push({ net, reason: '少于 2 个引脚' }); continue; }
    const pts = [];
    for (const pin of pins) {
      const [ref, num] = pin.split('-');
      try {
        const g = await eda.sch_SourcePin.getGeometry(ref, num);
        if (g && Number.isFinite(g.x) && Number.isFinite(g.y)) pts.push({ pin, x: g.x, y: g.y });
        else out.failed.push({ pin, reason: 'getGeometry 未返回坐标' });
      } catch (e) { out.failed.push({ pin, reason: String(e && e.message || e).slice(0, 100) }); }
    }
    // 相邻两点连一条 L 形线（先横后竖）
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i], b = pts[i + 1];
      try {
        const r = await eda.sch_SourcePrimitiveWire.add([[a.x, a.y], [b.x, a.y], [b.x, b.y]], net);
        out.wires.push({ net, from: a.pin, to: b.pin, ok: r === true || (r && r.ok !== false) });
      } catch (e) { out.failed.push({ net, from: a.pin, to: b.pin, reason: String(e && e.message || e).slice(0, 100) }); }
    }
  }
  return out;
})();