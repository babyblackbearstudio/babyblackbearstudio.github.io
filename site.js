/* 介面：清單、進出遊戲區／工具區。和 3D 場景分開，沒有 3D 也能用。 */
(() => {
  const S = window.SITE, W = S.words, $ = id => document.getElementById(id), hero = $('home');
  const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter(Boolean)); return e; };

  // 換行優先斷在標點後面，不把詞切開
  const phrase = (e, text) => { e.replaceChildren(...text.split(/(?<=[，。！？；・])/).map(t => el('span', { className: 'ph', textContent: t }))); return e; };
  for (const p of document.querySelectorAll('.zone-head p,.card p')) phrase(p, p.textContent);

  if (S.threads) $('threads').href = S.threads;
  // 沒有網址的項目還沒公開，按鈕改成不能點的「即將上線」
  const soon = () => el('span', { className: 'play soon', textContent: W.soon });
  for (const a of document.querySelectorAll('[data-play]')) { const { url } = S.games.find(g => g.id === a.dataset.play); if (url) a.href = url; else a.replaceWith(soon()); }

  function item(p, i) {
    const more = p.text?.length || p.shots?.length, id = 'more-' + p.id;
    const box = more && el('div', { className: 'more', id, hidden: true },
      ...(p.text || []).map(t => el('p', { textContent: t })),
      p.shots?.length && el('div', { className: 'shots', tabIndex: 0 }, ...p.shots.map(s =>
        el('figure', {}, el('img', { src: s.img, loading: 'lazy', width: 900, height: 600, alt: s.text }), el('figcaption', {}, el('b', { textContent: s.label }), s.text)))));
    const btn = more && el('button', { type: 'button', className: 'plain', textContent: W.more });
    if (btn) {
      btn.setAttribute('aria-expanded', 'false'); btn.setAttribute('aria-controls', id);
      btn.onclick = () => { box.hidden = !box.hidden; btn.textContent = box.hidden ? W.more : W.less; btn.setAttribute('aria-expanded', String(!box.hidden)); if (!box.hidden) { const li = btn.closest('li'), ul = li.parentNode; ul.scrollTo({ top: li.offsetTop - ul.offsetTop, behavior: 'smooth' }); }; };
    }
    return el('li', {},
      el('img', { className: 'thumb', src: p.thumb, alt: p.alt || '', width: 1200, height: 630, loading: i > 3 ? 'lazy' : 'eager' }),
      el('div', { className: 'what' }, el('h3', { textContent: p.title }), phrase(el('p'), p.line), p.facts && phrase(el('p', { className: 'facts' }), p.facts)),
      el('div', { className: 'acts' }, p.url ? el('a', { className: 'play', href: p.url, textContent: p.action || W.play }) : soon(), btn), box);
  }
  function fill(kind, list) {
    $('list-' + kind).replaceChildren(...(list.length ? list.map(item) : [el('li', { className: 'none' }, el('h3', { textContent: W.emptyTitle }), el('p', { textContent: W.emptyText }))]));
  }
  fill('games', S.games); fill('tools', S.tools);

  /* 進出場景 */
  const ZONES = ['home', 'games', 'tools'];
  let now = 'home', turn = 0;
  const parse = () => { const h = location.hash.slice(1); return h === 'games' || h === 'tools' ? h : 'home'; };
  async function show(name, { focus = true, instant = false } = {}) {
    if (name === now) return;
    const was = now, my = ++turn; now = name; if (name === 'home') document.body.classList.remove('in-zone');
    hero.classList.add('moving');
    for (const z of ['games', 'tools']) $('zone-' + z).hidden = true;
    for (const a of document.querySelectorAll('nav [data-go]')) a.toggleAttribute('aria-current', a.dataset.go === name);
    if (name !== 'home') { hero.dataset.zone = name; $('zone-' + name).hidden = false; poster(name); }
    if (window.STAGE) await window.STAGE.go(name, instant);
    if (my !== turn) return;
    hero.dataset.zone = name; hero.classList.remove('moving'); document.body.classList.toggle('in-zone', name !== 'home');
    if (focus) setTimeout(() => (name === 'home' ? $('pin-' + was) : $('zone-' + name).querySelector('h2')).focus({ preventScroll: true }), 60);
  }
  // 沒有 3D 時的背景圖
  function poster(name) {
    if (window.STAGE || hero.querySelector(`.poster[data-for=${name}]`)) return;
    const pic = el('picture', { className: 'poster' }, Object.assign(el('source'), { media: '(min-aspect-ratio:1/1)', srcset: `assets/poster-${name}-wide.webp` }), el('img', { src: `assets/poster-${name}-tall.webp`, alt: '' }));
    pic.dataset.for = name; hero.querySelector('.poster').after(pic);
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
  addEventListener('keydown', e => { if (e.key === 'Escape' && now !== 'home') document.querySelector(`#zone-${now} .back`).click(); });
  window.UI = { phrase, show, fill, ZONES, get now() { return now; } };
  if (parse() !== 'home') show(parse(), { focus: false, instant: true });
})();
