// 交互 + 截图验证: 切页/改参数/IndexedDB/工艺文件,并输出预览页截图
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
    const mid = ++id;
    pending.set(mid, resolve);
    ws.send(JSON.stringify({ id: mid, method, params }));
  });
  const evalJs = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.result.exceptionDetails) return { __error: r.result.exceptionDetails.text };
    return r.result.result.value;
  };

  await send('Runtime.enable');
  await send('Page.enable');
  await send('Page.navigate', { url: 'http://localhost:5199/' });
  await sleep(3500);

  const results = {};

  // 1. 截图: 初始预览
  async function shot(name) {
    const r = await send('Page.captureScreenshot', { format: 'png' });
    const fs = await import('node:fs');
    fs.writeFileSync(new URL(`../test-shots/${name}.png`, import.meta.url), Buffer.from(r.result.data, 'base64'));
    results[name] = 'saved';
  }
  await import('node:fs').then((fs) => fs.mkdirSync(new URL('../test-shots', import.meta.url), { recursive: true }));

  // 2. 导航切页
  results.movementPage = await evalJs(`document.querySelector('[data-page="movement"]').click(), document.querySelector('.card h4')?.textContent`);
  await sleep(300);
  results.partCountOnMovement = await evalJs(`document.body.innerText.match(/合计[\\s\\S]{0,6}/)?.[0]`);

  // 3. 装饰工艺页: 切纹路为 geneva 并改间距
  await evalJs(`document.querySelector('[data-page="decoration"]').click()`);
  await sleep(300);
  results.decoHeader = await evalJs(`document.querySelector('.card h4')?.textContent`);
  results.patternSelect = await evalJs(`(() => {
    const sel = document.querySelectorAll('select')[0];
    sel.value = 'geneva';
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    return sel.value;
  })()`);
  await sleep(200);
  results.genevaSliders = await evalJs(`document.body.innerText.includes('条带间距') && document.body.innerText.includes('条带宽度')`);

  // 4. 材质页切镀金
  await evalJs(`document.querySelector('[data-page="material"]').click()`);
  await sleep(300);
  results.materialChips = await evalJs(`document.querySelectorAll('.mat-chip').length`);
  results.goldSwitch = await evalJs(`(() => {
    const chips = [...document.querySelectorAll('.mat-chip')];
    const gold = chips.find(c => c.textContent.includes('镀金'));
    gold.click();
    return chips.some(c => c.classList.contains('selected') && c.textContent.includes('镀金'));
  })()`);

  // 5. IndexedDB 保存与列表
  results.idbSave = await evalJs(`(async () => {
    const db = await new Promise((res, rej) => {
      const r = indexedDB.open('movement-decoration-studio');
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    const tx = db.transaction('schemes', 'readonly');
    const all = await new Promise((res) => {
      const req = tx.objectStore('schemes').getAll();
      req.onsuccess = () => res(req.result);
    });
    return all.filter(x => !x.id.startsWith('__')).length;
  })()`);
  await sleep(1200); // 等防抖自动保存
  results.idbAfterWait = await evalJs(`(async () => {
    const db = await new Promise((res) => { const r = indexedDB.open('movement-decoration-studio'); r.onsuccess = () => res(r.result); });
    const all = await new Promise((res) => { const req = db.transaction('schemes','readonly').objectStore('schemes').getAll(); req.onsuccess = () => res(req.result); });
    const schemes = all.filter(x => !x.id.startsWith('__'));
    return { count: schemes.length, firstParts: schemes[0]?.movement?.parts?.length, hasGeneva: schemes.some(s => s.movement.parts.some(p => p.decoration.pattern.kind === 'geneva')) };
  })()`);

  // 6. 工艺文件页
  await evalJs(`document.querySelector('[data-page="docs"]').click()`);
  await sleep(300);
  results.docHasContent = await evalJs(`document.querySelector('.doc-preview')?.textContent.includes('装饰工艺参数文件')`);
  results.docHasBevel = await evalJs(`document.querySelector('.doc-preview')?.textContent.includes('倒角宽度')`);
  results.exportButtons = await evalJs(`[...document.querySelectorAll('button')].filter(b => b.textContent.includes('导出')).length`);

  // 7. 回预览页,开微距+巡灯,截图
  await evalJs(`document.querySelector('[data-page="preview"]').click()`);
  await sleep(800);
  await evalJs(`(() => {
    const toggles = [...document.querySelectorAll('.ctrl-toggle input')];
    if (!toggles[2].checked) toggles[2].click(); // 微距
  })()`);
  await sleep(1500);
  await shot('01-macro-preview');

  // 关微距,正面俯视截图
  await evalJs(`(() => {
    const toggles = [...document.querySelectorAll('.ctrl-toggle input')];
    if (toggles[2].checked) toggles[2].click();
    [...document.querySelectorAll('button')].find(b => b.textContent.includes('正面俯视')).click();
  })()`);
  await sleep(1500);
  await shot('02-top-view');

  // 低角度掠射看流光
  await evalJs(`[...document.querySelectorAll('button')].find(b => b.textContent.includes('低角度')).click()`);
  await sleep(1200);
  await shot('03-grazing-angle');

  console.log(JSON.stringify(results, null, 2));
  ws.close();
}

main().catch((e) => { console.error(e); process.exit(2); });
