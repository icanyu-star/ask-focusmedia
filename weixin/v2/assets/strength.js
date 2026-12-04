(() => {
  const tablist = document.querySelector('[data-strength-tabs]');
  if (!tablist) return;
  const tabs = Array.from(tablist.querySelectorAll('[data-strength-tab]'));
  const panels = tabs.map(tab => document.getElementById(tab.hash.slice(1)));
  if (!tabs.length || panels.some(panel => !panel)) return;

  const motion = window.matchMedia('(prefers-reduced-motion: no-preference)');
  const inventory = panels.find(panel => panel.dataset.strengthPanel === 'inventory');

  function animate(element, name) {
    if (!motion.matches || !element) return;
    if (element.classList.contains(name)) {
      element.classList.remove(name);
      // Flush the previous run before replaying an intentional tab activation.
      void element.offsetWidth;
    }
    element.classList.add(name);
  }

  function select(index, focus) {
    tabs.forEach((tab, i) => {
      const active = i === index;
      tab.setAttribute('aria-selected', String(active));
      tab.tabIndex = active ? 0 : -1;
      panels[i].hidden = !active;
    });
    if (focus) {
      tabs[index].focus({preventScroll: true});
      animate(tabs[index], 'fs-arrive');
      if (panels[index] === inventory) animate(inventory, 'fs-unfold');
    }
  }

  tablist.setAttribute('role', 'tablist');
  tabs.forEach((tab, i) => {
    const panel = panels[i];
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-controls', panel.id);
    panel.setAttribute('role', 'tabpanel');
    panel.setAttribute('aria-labelledby', tab.id);
    tab.addEventListener('click', event => {
      event.preventDefault();
      select(i, true);
    });
    tab.addEventListener('keydown', event => {
      let next;
      switch (event.key) {
        case 'ArrowLeft': next = (i + tabs.length - 1) % tabs.length; break;
        case 'ArrowRight': next = (i + 1) % tabs.length; break;
        case 'Home': next = 0; break;
        case 'End': next = tabs.length - 1; break;
        case ' ': next = i; break;
        default: return;
      }
      event.preventDefault();
      select(next, true);
    });
  });

  const initial = tabs.findIndex(tab => tab.hash === location.hash);
  select(initial >= 0 ? initial : 1, false);

  if (!('IntersectionObserver' in window)) return;
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      if (entry.target === tablist) {
        tabs.forEach(tab => animate(tab, 'fs-arrive'));
        if (inventory && !inventory.hidden) animate(inventory, 'fs-unfold');
      } else {
        entry.target.classList.add('fs-inview');
      }
      observer.unobserve(entry.target);
    }
  }, {rootMargin:'0px 0px -6% 0px', threshold:.18});
  observer.observe(tablist);
  for (const step of document.querySelectorAll('#media-technology ol > li')) {
    step.classList.add('fs-step');
    observer.observe(step);
  }
})();
