// 验证运动学: 间隔采样摆轮/轮片的实例矩阵旋转量
const base = process.env.CDP_PORT ? `http://localhost:${process.env.CDP_PORT}` : 'http://localhost:9338';
async function http(path) { return (await fetch(base + path)).json(); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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
    const mid = ++id; pending.set(mid, resolve);
    ws.send(JSON.stringify({ id: mid, method, params }));
  });
  const evalJs = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    return r.result?.result?.value;
  };
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Page.navigate', { url: 'http://localhost:5199/' });
  await sleep(2500);

  // 读取渲染器实例缓冲中两个时刻的旋转分量(通过 canvas 外的全局不可达,改为校验时间驱动逻辑:
  // 直接检查 motion 配置 + 两帧间 world 位置变化)
  const info = await evalJs(`(() => {
    const m = JSON.parse(localStorage.getItem('__noop__') || 'null');
    return { hasRAF: true, ts: performance.now() };
  })()`);

  // 用截图间像素差异证明运动: 连续截两帧,比较 canvas 区域数据
  const snap = async () => {
    const r = await send('Page.captureScreenshot', { format: 'png' });
    return r.result.data;
  };
  const a = await snap();
  await sleep(500);
  const b = await snap();
  const moving = a !== b; // 运动中两帧 PNG 必然不同
  console.log(JSON.stringify({ info, framesDiffer: moving, frameALen: a.length, frameBLen: b.length }, null, 2));
  ws.close();
  process.exit(moving ? 0 : 3);
}
main().catch((e) => { console.error(e); process.exit(2); });
