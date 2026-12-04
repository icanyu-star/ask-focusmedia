(() => {
  const query = new URLSearchParams(location.search);
  if (query.get('review') !== '1') return;
  const config = document.querySelector('#visual-review-index');
  if (!config) return;
  const {images, gallery} = JSON.parse(config.textContent);
  const en = document.documentElement.lang === 'en';
  const toolbar = document.createElement('nav');
  toolbar.className = 'review-toolbar';
  toolbar.setAttribute('aria-label', en ? 'Image review' : '图片审稿');
  const indexLink = document.createElement('a');
  indexLink.href = gallery;
  indexLink.textContent = en ? 'All numbered images' : '全部编号与配图';
  const exit = document.createElement('a');
  const clean = new URL(location.href);
  clean.searchParams.delete('review');
  clean.searchParams.delete('image');
  exit.href = clean.href;
  exit.textContent = en ? 'Exit review' : '退出审图';
  toolbar.append(indexLink, exit);
  document.body.append(toolbar);
  let jumped = false;
  const marks = new Map();
  function sync(media) {
    const src = media.tagName === 'VIDEO' ? media.poster : media.currentSrc || media.src;
    const asset = (src || '').split('/').pop().split('?')[0];
    const item = images[asset];
    let mark = marks.get(media);
    if (!item) {if (mark) mark.hidden = true; return;}
    const host = media.parentElement;
    if (!mark) {
      mark = document.createElement('span');
      mark.className = 'review-on-image';
      if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
      host.append(mark);
      marks.set(media, mark);
      observer.observe(media);
      if (media.tagName === 'VIDEO') media.addEventListener('play', () => {mark.hidden = true;});
    }
    mark.hidden = media.tagName === 'VIDEO' && media.currentTime > 0;
    mark.textContent = item.label;
    const imgRect = media.getBoundingClientRect(), hostRect = host.getBoundingClientRect();
    mark.style.top = (imgRect.top - hostRect.top + 7) + 'px';
    mark.style.left = (imgRect.left - hostRect.left + 7) + 'px';
    if (!jumped && query.get('image') === item.id && imgRect.width && !media.closest('[aria-hidden="true"]')) {
      jumped = true;
      if (media instanceof HTMLImageElement) media.loading = "eager";
      const play = media.closest('[data-pp-gallery]')?.querySelector('[data-pp-play]');
      if (play?.getAttribute('aria-pressed') === 'false') play.click();
      requestAnimationFrame(() => media.scrollIntoView({block:'center', inline:'center', behavior:'instant'}));
    }
  }
  function scan() {document.querySelectorAll('img,video[poster]').forEach(sync);}
  const observer = new ResizeObserver(entries => entries.forEach(entry => sync(entry.target)));
  document.addEventListener('load', event => {
    if (event.target instanceof HTMLImageElement) sync(event.target);
  }, true);
  new MutationObserver(records => records.forEach(record => sync(record.target))).observe(document.body,{
    subtree:true, attributes:true, attributeFilter:['src','poster']
  });
  scan();
  document.addEventListener('click', event => {
    const link = event.target.closest?.('a[href]');
    if (!link || toolbar.contains(link)) return;
    const dest = new URL(link.href,location.href);
    if (dest.origin === location.origin && /\/v2\//.test(dest.pathname) && !dest.pathname.endsWith('/visual-review/')) {
      dest.searchParams.set('review','1');
      link.href = dest.href;
    }
  },true);
})();
