// 列出可打开的工程（只读），用于真实端到端验证
const code = `return await (async () => {
  const out = { projects: [], error: '' };
  try {
    const list = await eda.dmt_Project.getAllProjectsUuid();
    out.raw = Array.isArray(list) ? list.slice(0, 10) : String(list);
  } catch (e) { out.error = 'getAllProjectsUuid: ' + String(e && e.message || e); }
  try {
    const folders = await eda.dmt_Folder.getAllFoldersUuid?.();
    out.folders = Array.isArray(folders) ? folders.slice(0, 5) : null;
  } catch (e) { out.folderErr = String(e && e.message || e).slice(0, 80); }
  return out;
})();`

const res = await fetch('http://127.0.0.1:49630/mcp', {
  method: 'POST',
  headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
  body: JSON.stringify({
    jsonrpc: '2.0', id: 1, method: 'tools/call',
    params: { name: 'lceda-pro.call', arguments: { path: 'invoke', input: { session: process.env.SID, extUuid: 'eda', code, timeout: 30000 } } },
  }),
  signal: AbortSignal.timeout(60000),
})
console.log(await res.text())
