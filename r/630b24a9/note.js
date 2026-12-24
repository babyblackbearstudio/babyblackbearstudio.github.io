/* 影片：點了才向 YouTube 讀取，文章本身保持輕快，也不會一打開就連到 YouTube */
for (const b of document.querySelectorAll('[data-yt]')) b.addEventListener('click', () => {
  const f = document.createElement('iframe'); f.src = `https://www.youtube-nocookie.com/embed/${b.dataset.yt}?autoplay=1&playsinline=1&rel=0`;
  f.title = b.getAttribute('aria-label').replace('播放影片：', ''); f.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen'; f.allowFullscreen = true; f.referrerPolicy = 'strict-origin-when-cross-origin';
  b.replaceWith(f); f.focus();
});
