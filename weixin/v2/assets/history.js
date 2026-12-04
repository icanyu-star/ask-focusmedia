(() => {
  const root = document.querySelector("[data-history]");
  if (!root) return;
  const rail = root.querySelector(".ht-rail");
  const tabs = [...rail.querySelectorAll(".ht-tab")];
  const panels = tabs.map(tab => document.getElementById("year-" + tab.dataset.year));
  if (!tabs.length || panels.some(panel => !panel)) return;

  const travel = root.querySelector(".ht-travel");
  const previous = travel.querySelector('[data-step="-1"]');
  const next = travel.querySelector('[data-step="1"]');
  const alternate = document.querySelector("[data-language]");
  const hover = matchMedia("(hover: hover)");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let active = -1;
  let scrollingUntil = 0;

  function revealTab(index, animate) {
    const rect = tabs[index].getBoundingClientRect();
    const view = rail.getBoundingClientRect();
    const delta = rect.left < view.left ? rect.left - view.left :
      rect.right > view.right ? rect.right - view.right : 0;
    if (Math.abs(delta) < 1) return;
    const smooth = animate && !reduced.matches;
    // A moving rail can pass beneath a stationary mouse after a keyboard jump.
    scrollingUntil = performance.now() + (smooth ? 600 : 60);
    rail.scrollTo({left: rail.scrollLeft + delta, behavior: smooth ? "smooth" : "instant"});
  }

  function select(index, {move = false, route = false, animate = true} = {}) {
    if (index < 0 || index >= tabs.length) return;
    if (active !== index) {
      if (active >= 0) {
        tabs[active].tabIndex = -1;
        tabs[active].setAttribute("aria-selected", "false");
        panels[active].hidden = true;
      }
      active = index;
      tabs[index].tabIndex = 0;
      tabs[index].setAttribute("aria-selected", "true");
      panels[index].hidden = false;
      previous.disabled = index === 0;
      next.disabled = index === tabs.length - 1;
      if (alternate) alternate.hash = panels[index].id;
    }
    if (move) revealTab(index, animate);
    if (route && location.hash !== "#" + panels[index].id) {
      history.pushState(null, "", "#" + panels[index].id);
    }
  }

  function restore() {
    const requested = tabs.findIndex(tab => tab.hash === location.hash);
    select(requested < 0 ? tabs.length - 1 : requested, {move: true, animate: false});
  }

  root.classList.add("is-interactive");
  rail.setAttribute("role", "tablist");
  tabs.forEach((tab, index) => {
    tab.setAttribute("role", "tab");
    tab.setAttribute("aria-controls", panels[index].id);
    tab.setAttribute("aria-selected", "false");
    tab.tabIndex = -1;
    panels[index].setAttribute("role", "tabpanel");
    panels[index].setAttribute("aria-labelledby", tab.id);
    panels[index].hidden = true;
    tab.addEventListener("pointerenter", event => {
      if (event.pointerType !== "touch" && hover.matches && performance.now() >= scrollingUntil) select(index);
    });
    tab.addEventListener("focus", () => select(index, {move: true}));
    tab.addEventListener("click", event => {
      event.preventDefault();
      select(index, {move: true, route: true});
    });
    tab.addEventListener("keydown", event => {
      let target;
      switch (event.key) {
        case "ArrowLeft": target = Math.max(0, index - 1); break;
        case "ArrowRight": target = Math.min(tabs.length - 1, index + 1); break;
        case "Home": target = 0; break;
        case "End": target = tabs.length - 1; break;
        case " ": target = index; break;
        default: return;
      }
      event.preventDefault();
      select(target, {move: true, route: true});
      tabs[target].focus({preventScroll: true});
    });
  });
  travel.hidden = false;
  travel.addEventListener("click", event => {
    const button = event.target.closest("[data-step]");
    if (button) select(active + Number(button.dataset.step), {move: true, route: true});
  });
  root.querySelectorAll("[data-jump]").forEach(link => link.addEventListener("click", event => {
    event.preventDefault();
    select(tabs.findIndex(tab => tab.dataset.year === link.dataset.jump), {move: true, route: true});
  }));
  window.addEventListener("hashchange", restore);
  window.addEventListener("popstate", restore);
  window.addEventListener("resize", () => revealTab(active, false));
  restore();
})();
