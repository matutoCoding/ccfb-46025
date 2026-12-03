// 零依赖 CDP 冒烟测试: 加载页面,采集 console / 页面错误 / WebGPU 状态
const base = 'http://localhost:9340';

async function http(path) {
  const res = await fetch(base + path);
  return res.json();
}

async function main() {
  const tabs = await http('/json/list');
  const tab = tabs.find((t) => t.type === 'page');
  const wsUrl = tab.webSocketDebuggerUrl;
  const ws = new WebSocket(wsUrl);
  await new Promise((r) => (ws.onopen = r));

  let id = 0;
  const pending = new Map();
  const events = [];
  ws.onmessage = (e) => {
    const msg = JSON.parse(e.data);
    if (msg.id && pending.has(msg.id)) {
      pending.get(msg.id)(msg);
      pending.delete(msg.id);
    } else if (msg.method) {
      events.push(msg);
    }
  };
  const send = (method, params = {}) =>
    new Promise((resolve) => {
      const mid = ++id;
      pending.set(mid, resolve);
      ws.send(JSON.stringify({ id: mid, method, params }));
    });

  await send('Runtime.enable');
  await send('Log.enable');
  await send('Page.enable');

  // 注入 WebGPU 状态探针
  await send('Page.addScriptToEvaluateOnNewDocument', {
    source: `
      window.__gpuLog = [];
      const origRAF = window.__origRAF = window.requestAnimationFrame;
      window.__frameCount = 0;
      window.requestAnimationFrame = function(cb) {
        return origRAF.call(window, function(t) { window.__frameCount++; return cb(t); });
      };
      if (navigator.gpu) {
        window.__gpuLog.push('navigator.gpu present');
      } else {
        window.__gpuLog.push('navigator.gpu MISSING');
      }
      window.addEventListener('error', (e) => window.__gpuLog.push('PAGE_ERROR: ' + e.message));
      window.addEventListener('unhandledrejection', (e) => window.__gpuLog.push('REJECTION: ' + (e.reason && e.reason.message || e.reason)));
    `,
  });
  await send('Page.navigate', { url: 'http://localhost:5199/' });

  // 等待页面初始化与若干帧
  await new Promise((r) => setTimeout(r, 7000));

  const probe = await send('Runtime.evaluate', {
    expression: `JSON.stringify({
      gpu: window.__gpuLog,
      frames: window.__frameCount,
      hasCanvas: !!document.querySelector('#gpu-canvas'),
      canvasSize: (() => { const c = document.querySelector('#gpu-canvas'); return c ? [c.width, c.height] : null; })(),
      noGpuMsg: document.querySelector('.no-gpu')?.textContent ?? null,
      navItems: document.querySelectorAll('.nav-item').length,
      pills: Array.from(document.querySelectorAll('.pill')).map(e => e.textContent),
      bodyText: document.body.innerText.slice(0, 200),
    })`,
    returnByValue: true,
  });

  const errors = events
    .filter((m) =>
      m.method === 'Runtime.exceptionThrown' ||
      m.method === 'Log.entryAdded' && m.params.entry.level === 'error' ||
      m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error')
    .map((m) => {
      if (m.method === 'Runtime.exceptionThrown') return 'EXCEPTION: ' + JSON.stringify(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
      if (m.method === 'Log.entryAdded') return 'LOG ERROR: ' + m.params.entry.text;
      return 'CONSOLE ERROR: ' + (m.params.args ?? []).map((a) => a.value ?? a.description ?? '').join(' ');
    });

  console.log('=== PROBE ===');
  console.log(probe.result.result.value);
  console.log('=== ERRORS (' + errors.length + ') ===');
  for (const e of errors.slice(0, 20)) console.log(e);

  
  ws.close();
  process.exit(errors.some((e) => !e.includes('GPU stall')) ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(2); });
