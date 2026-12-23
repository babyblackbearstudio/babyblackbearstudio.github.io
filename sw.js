/* 把 c/ 裡的圖片、字型、模型留在訪客的裝置上，更新後只需下載有改的檔案。
   c/ 的檔名帶內容代號，同一個網址的內容永遠不變，所以留著的一定是對的；網頁與程式（index.html、r/）不經過這裡，永遠讀最新的。
   GitHub Pages 每次部署都會重設所有檔案的時間，只靠瀏覽器自己的快取會整包重抓，才需要這個檔案。 */
const BOX = 'files', find = (box, url) => box.match(url, { ignoreVary: true });
addEventListener('install', () => skipWaiting());
addEventListener('activate', e => e.waitUntil(clients.claim()));
addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || !u.pathname.startsWith('/c/')) return;
  e.respondWith((async () => {
    let box; try { box = await caches.open(BOX); const old = await find(box, u.href); if (old) return old; } catch { /* 讀不到就照常下載 */ }
    const r = await fetch(e.request);
    if (box && r.status === 200) e.waitUntil(box.put(u.href, r.clone()).catch(() => {}));
    return r;
  })());
});
/* 網頁進場後通知：used 是這次用到的檔案（第一次來時補存），keep 是這一版的全部檔案，其餘是舊版，刪掉 */
addEventListener('message', e => {
  const { used, keep } = e.data || {}; if (!used || !keep) return;
  e.waitUntil((async () => {
    const box = await caches.open(BOX);
    for (const q of await box.keys()) if (!keep.some(k => q.url === k || (k.endsWith('/') && q.url.startsWith(k)))) await box.delete(q);
    for (const url of used) if (!await find(box, url)) await fetch(url, { cache: 'force-cache' }).then(r => r.status === 200 && box.put(url, r)).catch(() => {});
  })());
});
