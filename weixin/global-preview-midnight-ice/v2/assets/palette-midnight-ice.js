/* Browser local time drives each market's IANA time zone, including DST. */
(() => {
  const strip = document.querySelector('[data-mi-clocks]');
  if (!strip) return;
  let clocks;
  try {
    clocks = Array.from(strip.querySelectorAll('time[data-mi-zone]'), node => ({
      node,
      format: new Intl.DateTimeFormat('en-GB', { timeZone: node.dataset.miZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    }));
  } catch { return; }
  let timer;
  function refresh() {
    clearTimeout(timer);
    if (document.hidden) return;
    const now = new Date();
    for (const {node, format} of clocks) {
      const current = format.format(now);
      node.textContent = current;
      node.dateTime = current;
    }
    strip.hidden = false;
    timer = setTimeout(refresh, 60025 - now.getTime() % 60000);
  }
  refresh();
  window.addEventListener('pageshow', refresh);
  window.addEventListener('pagehide', () => clearTimeout(timer));
  document.addEventListener('visibilitychange', refresh);
})();
