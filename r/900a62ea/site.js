/* 介面：清單、進出遊戲區／工具區。和 3D 場景分開，沒有 3D 也能用。 */
(() => {
  const S = window.SITE, W = S.words, $ = id => document.getElementById(id), hero = $('home');
  const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter(Boolean)); return e; };

  // 換行優先斷在標點後面，不把詞切開
  const phrase = (e, text) => { e.replaceChildren(...text.split(/(?<=[，。！？；・])|(?=（)/).map(t => el('span', { className: 'ph', textContent: t }))); return e; };
  for (const p of document.querySelectorAll('.intro p,.zone-head p,.card p')) phrase(p, p.textContent);

  if (S.threads) $('threads').href = S.threads;
  // 沒有網址的項目還沒公開，按鈕改成不能點的「即將上線」
  const soon = () => el('span', { className: 'play soon', textContent: W.soon });
  for (const a of document.querySelectorAll('[data-play]')) { const { url } = S.games.find(g => g.id === a.dataset.play); if (url) a.href = url; else a.replaceWith(soon()); }

  /* 清單：一個作品一格，第一格（最新上架）放大。順序由 page.py 依上架日期排好 */
  const act = p => p.url ? el('a', { className: 'play', href: p.url, textContent: p.action || W.play }) : soon();
  const badge = (text, wait) => el('span', { className: wait ? 'new wait' : 'new', textContent: text });
  function tile(p, i, open) {
    const img = el('img', { src: p.thumb, alt: '', width: 900, height: 600 }), name = el('h3', { textContent: p.title });
    if (i) return el('li', {}, el('button', { type: 'button', className: 'tile', onclick: open }, img, el('span', { className: 'cap' }, !p.url && badge(W.soon, true), name)));
    return el('li', { className: 'big' }, img,
      el('div', { className: 'cap' }, badge(W.new), name, phrase(el('p'), p.line), p.facts && phrase(el('p', { className: 'facts' }), p.facts)),
      el('div', { className: 'acts' }, act(p), el('button', { type: 'button', className: 'plain', textContent: W.more, onclick: open })));
  }
  // 介紹：在同一個面板裡取代清單，關掉後回到原來的格子
  function detail(kind, p, from) {
    const zone = $('zone-' + kind), ul = $('list-' + kind), h = ul.offsetHeight, shots = [p.cover, ...(p.shots || [])].filter(Boolean);
    const name = el('h3', { textContent: p.title, tabIndex: -1 });
    const box = el('div', { className: 'detail' },
      el('div', { className: 'about' }, name, phrase(el('p'), p.line), p.facts && phrase(el('p', { className: 'facts' }), p.facts), act(p), ...(p.text || []).map(t => el('p', { textContent: t }))),
      el('button', { type: 'button', className: 'plain all', textContent: W.all, onclick: () => { close(kind); from.focus({ preventScroll: true }); } }),
      shots.length && el('div', { className: 'shots', tabIndex: 0 }, ...shots.map(s =>
        el('figure', {}, el('img', { src: s.img, width: 900, height: 600, alt: s.text }), s !== p.cover && el('figcaption', {}, s.label && el('b', { textContent: s.label }), s.text)))));
    box.style.setProperty('--h', h + 'px'); ul.hidden = true; zone.append(box); name.focus({ preventScroll: true });
  }
  function close(kind) { const d = $('zone-' + kind).querySelector('.detail'); if (!d) return false; d.remove(); $('list-' + kind).hidden = false; return true; }
  function fill(kind, list) {
    close(kind); const zone = $('zone-' + kind), ul = $('list-' + kind);
    zone.dataset.n = list.length; zone.style.setProperty('--n', Math.min(5, Math.max(2, list.length + 1)));   // 電腦版欄數：大格佔兩欄，最多五欄
    ul.classList.toggle('tiles', !!list.length);
    ul.replaceChildren(...(list.length ? list.map((p, i) => tile(p, i, e => detail(kind, p, e.currentTarget))) : [el('li', { className: 'none' }, el('h3', { textContent: W.emptyTitle }), phrase(el('p'), W.emptyText))]));
  }
  fill('games', S.games); fill('tools', S.tools);

  /* 打字機：文章目錄。每篇是獨立的網頁，由 build/notes.py 產生；這裡只列分類、日期和標題，可依分類篩選 */
  (() => {
    const N = S.notes || [], ul = $('list-notes'), bar = $('cats'); if (!ul) return;
    const row = n => el('li', { className: 'note' }, el('a', { href: n.url },
      el('span', { className: 'meta' }, el('b', { textContent: n.cat }), el('time', { dateTime: n.date, textContent: n.date.replaceAll('-', '.') })),
      el('h3', { textContent: n.title }), n.thumb && el('img', { src: n.thumb, alt: '', width: 240, height: 160, loading: 'lazy' })));
    const list = cat => { ul.replaceChildren(...N.filter(n => !cat || n.cat === cat).map(row)); ul.scrollTop = 0; for (const b of bar.children) b.setAttribute('aria-pressed', String(b.dataset.cat === cat)); };
    bar.replaceChildren(...['', ...W.cats].map(c => { const b = el('button', { type: 'button', textContent: c || W.allNotes, onclick: () => list(c) }); b.dataset.cat = c; return b; }));
    list('');
  })();

  /* 進出場景 */
  const ZONES = ['home', 'games', 'tools', 'notes'];
  let now = 'home', turn = 0;
  const parse = () => { const h = location.hash.slice(1); return ZONES.includes(h) ? h : 'home'; };
  async function show(name, { focus = true, instant = false } = {}) {
    if (name === now) return;
    const was = now, my = ++turn; now = name; if (name === 'home') document.body.classList.remove('in-zone');
    hero.classList.add('moving');
    for (const z of ZONES.slice(1)) { $('zone-' + z).hidden = true; close(z); }
    for (const a of document.querySelectorAll('nav [data-go]')) a.toggleAttribute('aria-current', a.dataset.go === name);
    if (name !== 'home') { hero.dataset.zone = name; $('zone-' + name).hidden = false; }
    poster(name);
    if (window.STAGE) await window.STAGE.go(name, instant);
    if (my !== turn) return;
    hero.dataset.zone = name; hero.classList.remove('moving'); document.body.classList.toggle('in-zone', name !== 'home');
    if (focus) setTimeout(() => (name === 'home' ? $('pin-' + was) : $('zone-' + name).querySelector('h2')).focus({ preventScroll: true }), 60);
  }
  // 沒有 3D 時的背景圖：每個場景一張，只留目前這張看得到
  function poster(name = now) {
    if (window.STAGE) return;
    if (!hero.querySelector(`.poster[data-for=${name}]`)) {
      const pic = el('picture', { className: 'poster' }, Object.assign(el('source'), { media: '(min-aspect-ratio:1/1)', srcset: window.PRELOAD.at(`assets/poster-${name}-wide.webp`) }), el('img', { src: window.PRELOAD.at(`assets/poster-${name}-tall.webp`), alt: '' }));
      pic.dataset.for = name; hero.querySelector('.poster').after(pic);
    }
    for (const p of hero.querySelectorAll('.poster')) p.hidden = p.dataset.for !== name;
  }
  addEventListener('click', e => {
    const b = e.target.closest('[data-go]'); if (!b) return;
    e.preventDefault(); const name = b.dataset.go;
    if (name !== now) { try { history.pushState(null, '', name === 'home' ? '#home' : '#' + name); } catch { /* 內嵌預覽不一定允許 */ } }
    if (scrollY > 4) scrollTo({ top: 0, behavior: 'smooth' });
    show(name);
  });
  // 從遊戲區／工具區點「工作室」：先回書房，再捲到簡介
  document.querySelector('nav a[href="#studio"]').addEventListener('click', e => {
    if (now === 'home') return;
    e.preventDefault(); show('home', { instant: true, focus: false }).then(() => { try { history.pushState(null, '', '#studio'); } catch { /* 同上 */ } $('studio').scrollIntoView({ behavior: 'smooth' }); });
  });
  addEventListener('popstate', () => show(parse()));
  addEventListener('keydown', e => { if (e.key === 'Escape' && now !== 'home') (document.querySelector(`#zone-${now} .detail .all`) || document.querySelector(`#zone-${now} .back`)).click(); });
  window.UI = { phrase, show, poster, fill, ZONES, get now() { return now; } };
  if (parse() !== 'home') show(parse(), { focus: false, instant: true });
})();
