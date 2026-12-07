(() => {
  const library = document.querySelector(".cn-film-library");
  if (!library) return;
  const links = [...library.querySelectorAll("[data-film-select]")];
  const panels = [...library.querySelectorAll("[data-film-screen]")];
  const bySlug = new Map(panels.map(panel => [panel.dataset.filmScreen, panel]));
  library.dataset.enhanced = "true";

  function reveal(slug) {
    if (!bySlug.has(slug)) return;
    for (const panel of panels) {
      const active = panel.dataset.filmScreen === slug;
      if (!active) panel.querySelector("video").pause();
      panel.hidden = !active;
    }
    for (const link of links) {
      if (link.dataset.filmSelect === slug) link.setAttribute("aria-current", "true");
      else link.removeAttribute("aria-current");
    }
  }

  function play(panel) {
    const video = panel.querySelector("video");
    const cover = panel.querySelector("[data-film-start]");
    cover.hidden = true;
    video.controls = true;
    const promise = video.play();
    if (promise) promise.catch(() => {
      // WebViews that require a tap on the native player retain its controls.
      video.controls = true;
    });
  }

  for (const panel of panels) {
    const video = panel.querySelector("video");
    const cover = panel.querySelector("[data-film-start]");
    video.controls = false;
    cover.hidden = false;
    cover.addEventListener("click", () => play(panel));
    video.addEventListener("click", () => {
      if (!video.controls) play(panel);
    });
    video.addEventListener("ended", () => {
      cover.hidden = false;
      video.controls = false;
    });
  }
  for (const link of links) {
    link.addEventListener("click", event => {
      if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
      event.preventDefault();
      reveal(link.dataset.filmSelect);
      play(bySlug.get(link.dataset.filmSelect));
    });
  }
  function followFragment() {
    const prefix = "#network-";
    if (location.hash.startsWith(prefix)) reveal(location.hash.slice(prefix.length));
  }
  reveal(links[0].dataset.filmSelect);
  followFragment();
  window.addEventListener("hashchange", followFragment);
})();
