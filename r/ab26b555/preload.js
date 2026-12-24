/* 預讀取：素材全部讀完、三個場景都搭好，才打開主畫面。
   要讀哪些檔案寫在 assets.js，由 build/page.py 掃描 assets/ 與場景檔自動產生，新增專案或場景時不必改這裡。
   個別檔案讀不到會重試一次再略過；完全沒有進度超過 STALL 時直接開門，不會把訪客卡在門外。 */
(() => {
  const SLOW = 9000, STALL = 25000, DOWN = .86;       // DOWN：下載佔進度條的比例，其餘是搭場景
  const root = document.documentElement, small = Math.min(screen.width, screen.height) < 700, images = new Map();
  let all = 0, got = 0, built = 0, moved = performance.now(), shown = 0, open = false, box, bar, num;
  root.classList.add('loading');

  // 上線時大檔的檔名會帶內容代號（release.py 寫進 window.FILES），內容沒變就沿用訪客手機裡的舊檔；原始碼裡一律用原本的檔名
  const at = path => new URL(window.FILES?.[path] || path, document.baseURI).href;
  const image = (path, page) => {
    if (!images.has(path)) images.set(path, new Promise((ok, no) => {
      const go = again => { const i = new Image(); if (!page) i.crossOrigin = 'anonymous'; i.onload = () => ok(i); i.onerror = () => again ? go(false) : no(new Error('讀不到 ' + path)); i.src = at(path); };
      go(true);
    }).catch(e => { images.delete(path); throw e; }));
    return images.get(path);
  };
  /* 模型：上線版另有體積較小的 .bin（release.py 產生，gzip；開頭是 JSON 長度與 JSON，後面接各段資料）。瀏覽器不會解壓或讀取失敗時，改讀原本的 .js */
  const models = new Map();
  const unzip = async path => {
    const r = await fetch(at(path)); if (!r.ok) throw new Error('讀不到 ' + path);
    const a = new Uint8Array(await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()), n = new DataView(a.buffer).getUint32(0, true), out = JSON.parse(new TextDecoder().decode(a.subarray(4, 4 + n)));
    let o = 4 + n; const cut = g => { g.s = g.s.map(k => a.subarray(o, o += k)); };
    for (const g of Object.values(out)) g.s ? cut(g) : Object.values(g).forEach(cut); return out;
  };
  const module = path => {
    const bin = path.replace(/\.js$/, '.bin'); if (!window.FILES?.[bin] || !self.DecompressionStream) return import(at(path));
    if (!models.has(path)) models.set(path, unzip(bin).catch(e => { console.warn(e); return import(at(path)); }).catch(e => { models.delete(path); throw e; })); return models.get(path);
  };
  const read = ([path, , tag]) => /\.js$/.test(path) ? module(path) : image(path, tag.includes('p'));
  const fetchAll = list => Promise.all(list.map(f => { all += f[1]; return read(f).catch(e => console.warn(e)).then(() => { got += f[1]; moved = performance.now(); }); }));
  const pick = (yes, no = '') => window.ASSETS.filter(([, , t]) => [...yes].every(c => t.includes(c)) && ![...no].some(c => t.includes(c)));

  /* 標記：s 只給手機、l 只給電腦、f 沒有 3D 時的背景圖、p 清單與介紹裡的圖片 */
  const jobs = [fetchAll(pick('', 'f' + (small ? 'l' : 's')))];
  const loaded = new Promise(r => document.addEventListener('DOMContentLoaded', () => {
    box = document.getElementById('load'); bar = box.querySelector('[role=progressbar]'); num = box.querySelector('b');
    for (const e of [document.querySelector('.top'), document.querySelector('main')]) e.inert = true;
    jobs.push(Promise.all([...document.fonts].map(f => f.load().catch(() => {}))));
    r();
  }));

  /* 進場後把這次讀過的大檔留在訪客的裝置上（sw.js，只有上線版有），下次來或更新後不必重抓 */
  const store = async () => {
    if (!window.FILES || !navigator.serviceWorker) return;
    try {
      await navigator.serviceWorker.register('sw.js'); const reg = await navigator.serviceWorker.ready, keep = Object.keys(window.FILES).map(at);
      const used = [...new Set(performance.getEntriesByType('resource').map(e => e.name))].filter(u => keep.some(k => u === k || (k.endsWith('/') && u.startsWith(k))));
      reg.active.postMessage({ used, keep });
    } catch (e) { console.warn('沒有留存檔案，不影響瀏覽', e); }
  };

  const enter = () => {
    if (open) return; open = true; clearInterval(timer); paint(1);
    for (const e of document.querySelectorAll('[inert]')) e.inert = false;
    root.classList.remove('loading'); dispatchEvent(new Event('preload-open'));
    setTimeout(() => { box.remove(); images.clear(); models.clear(); }, 900); setTimeout(store, 2500);
  };
  const paint = v => { shown = v; if (!box) return; const n = Math.round(v * 100); box.style.setProperty('--p', v); num.textContent = n + '%'; bar.setAttribute('aria-valuenow', n); };
  const timer = setInterval(() => {
    const want = (all ? got / all : 0) * DOWN + built * (1 - DOWN), now = performance.now();
    paint(Math.max(shown, Math.min(.99, shown + (want - shown) * .22)));
    if (box && now > SLOW) box.classList.add('slow');
    if (box && now - moved > STALL) { console.warn('預讀取停住了，先打開主畫面'); enter(); }
  }, 80);

  window.PRELOAD = {
    image, at, module, get open() { return open; },
    built(v) { built = v; moved = performance.now(); },
    /* room.js 交回「場景搭好了」；傳 null 代表這台裝置沒有 3D，改讀背景圖 */
    async scene(job) {
      const ok = job && await job.then(() => true, e => { console.warn('3D 場景沒有載入，改用靜態圖', e); return false; });
      await loaded; if (!ok) await fetchAll(pick('f'));
      await Promise.all(jobs); enter();
    },
  };
  // room.js 本身讀不到時，也照沒有 3D 處理
  addEventListener('error', e => { if (e.target.tagName === 'SCRIPT' && /room\.js/.test(e.target.src)) window.PRELOAD.scene(null); }, true);
})();
