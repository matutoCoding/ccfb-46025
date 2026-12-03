// 拉取编译后的 WGSL 文本,用 device.createShaderModule + getCompilationInfo 精确定位错误
const base = 'http://localhost:9336';
async function http(path) { return (await fetch(base + path)).json(); }

async function main() {
  const tabs = await http('/json/list');
  const tab = tabs.find((t) => t.type === 'page');
  const ws = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0;
  const pending = new Map();
  ws.onmessage = (e) => {
    const msg = JSON.parse(e.data);
    if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
  };
  const send = (method, params = {}) => new Promise((resolve) => {
    const mid = ++id;
    pending.set(mid, resolve);
    ws.send(JSON.stringify({ id: mid, method, params }));
  });
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Page.navigate', { url: 'http://localhost:5199/' });
  await new Promise((r) => setTimeout(r, 3000));

  const expr = `(async () => {
    const mod = await import('/src/render/shaders.ts');
    const adapter = await navigator.gpu.requestAdapter();
    const device = await adapter.requestDevice();
    const out = [];
    for (const [name, code] of [['MAIN', mod.SHARED_WGSL + mod.FRAGMENT_WGSL], ['GLASS', mod.SHARED_WGSL + mod.FRAGMENT_WGSL + mod.GLASS_FRAGMENT_WGSL]]) {
      const sm = device.createShaderModule({ code });
      const info = await sm.getCompilationInfo();
      out.push({ name, messages: info.messages.map(m => ({ type: m.type, line: m.linePos, pos: m.offset, len: m.length, msg: m.message })) });
    }
    return JSON.stringify(out, null, 1);
  })()`;
  const res = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  console.log(res.result.result.value ?? JSON.stringify(res.result.result));
  ws.close();
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(2); });
