"use strict";
(() => {
  const menu = document.querySelector(".v-menu-btn");
  const nav = document.getElementById("v-mobile-nav");
  const dialog = document.querySelector("#v-portal");
  const mobileLayout = matchMedia(document.documentElement.lang === "en"
    ? "(max-width:1120px)" : "(max-width:910px)");
  function setMenu(open) {
    menu.setAttribute("aria-expanded", String(open));
    nav.hidden = !open;
  }
  menu.addEventListener("click", () => setMenu(nav.hidden));
  mobileLayout.addEventListener("change", event => {
    if (event.matches || nav.hidden) return;
    const hadFocus = nav.contains(document.activeElement);
    setMenu(false);
    if (hadFocus) document.querySelector(".v-header .v-brand").focus();
  });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && !dialog.open && !nav.hidden) { setMenu(false); menu.focus(); }
  });
  document.querySelectorAll("[data-portal]").forEach(button => button.addEventListener("click", () => dialog.showModal()));
  dialog.addEventListener("click", event => { if(event.target === dialog) dialog.close(); });
  const mini = document.querySelector("[data-mini]");
  if (mini) mini.addEventListener("click", () => {
    const panel = document.getElementById("v-mini-ask");
    panel.hidden = !panel.hidden;
    mini.setAttribute("aria-expanded", String(!panel.hidden));
    if (!panel.hidden) panel.querySelector("input").focus();
  });
  const switcher = document.querySelector("[data-language]");
  if (switcher) {
    const alternate = new URL(switcher.href);
    // Localise the page while retaining the selected market, media or question.
    for (const [key, value] of new URL(location.href).searchParams) {
      if (["q","market","city","region","id","year","type","industry","goal","view","case","product"].includes(key)) alternate.searchParams.set(key,value);
    }
    switcher.href = alternate.toString();
  }
})();

(() => {
  const figures = document.querySelectorAll("[data-figure]");
  if (!figures.length || !("IntersectionObserver" in window) ||
      matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const element = entry.target;
      observer.unobserve(element);
      const value = Number(element.dataset.figure);
      const places = (element.dataset.figure.split(".")[1] || "").length;
      const formatter = new Intl.NumberFormat(document.documentElement.lang, {
        minimumFractionDigits: places, maximumFractionDigits: places
      });
      const start = performance.now();
      function frame(now) {
        const progress = Math.min(1, (now - start) / 650);
        element.textContent = formatter.format(value * (1 - (1 - progress) ** 3));
        if (progress < 1) requestAnimationFrame(frame);
      }
      requestAnimationFrame(frame);
    }
  }, {threshold: 0.6});
  figures.forEach(el => observer.observe(el));
})();

(() => {
  const films = Array.from(document.querySelectorAll('.fm-network-film'));
  for (const film of films) {
    const video = film.querySelector('video');
    film.addEventListener('toggle', () => {
      if (!film.open) video.pause();
    });
    video.addEventListener('play', () => {
      for (const other of films) {
        if (other !== film) other.querySelector('video').pause();
      }
    });
  }
})();
