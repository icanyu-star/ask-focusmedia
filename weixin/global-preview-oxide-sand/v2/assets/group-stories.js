(() => {
  const motion = matchMedia("(prefers-reduced-motion: reduce)");

  function setup(reader, horizontal) {
    const button = reader.querySelector("button[data-pause]");
    const label = button.querySelector("span");
    const viewport = document.getElementById(button.getAttribute("aria-controls"));
    const list = viewport.firstElementChild;
    const offset = horizontal ? "scrollLeft" : "scrollTop";
    const speed = horizontal ? 0.029 : 0.017;
    let copy, frame, position, previous, cycle;
    let paused = false, hovering = false, focused = false;
    let visible = !("IntersectionObserver" in window);

    function measure() {
      const bounds = list.getBoundingClientRect();
      cycle = horizontal ? bounds.width : bounds.height;
    }

    function tick(now) {
      // Keep subpixel precision and wrap at the exact beginning of the second list.
      if (cycle > 0) {
        position = (position + Math.min(now - previous, 80) * speed) % cycle;
        viewport[offset] = position;
      }
      previous = now;
      frame = requestAnimationFrame(tick);
    }

    function playback() {
      cancelAnimationFrame(frame);
      if (!copy || paused || hovering || focused || !visible || document.hidden) return;
      position = viewport[offset];
      previous = performance.now();
      frame = requestAnimationFrame(tick);
    }

    function pause(value) {
      paused = value;
      label.textContent = paused ? button.dataset.resume : button.dataset.pause;
      button.toggleAttribute("data-paused", paused);
      playback();
    }

    function configure() {
      if (motion.matches) {
        const current = cycle ? viewport[offset] % cycle : 0;
        delete reader.dataset.rolling;
        button.hidden = true;
        if (copy) copy.remove();
        copy = null;
        if (horizontal) viewport.scrollLeft = current;
        else {
          viewport.removeAttribute("tabindex");
          viewport.scrollTop = 0;
        }
      } else if (!copy) {
        copy = list.cloneNode(true);
        copy.setAttribute("aria-hidden", "true");
        copy.querySelectorAll("a").forEach(link => { link.tabIndex = -1; });
        viewport.append(copy);
        reader.dataset.rolling = "";
        viewport.tabIndex = 0;
        button.hidden = false;
      }
      measure();
      pause(false);
    }

    button.addEventListener("click", () => pause(!paused));
    viewport.addEventListener("pointerenter", event => {
      hovering = event.pointerType === "mouse";
      playback();
    });
    viewport.addEventListener("pointerleave", () => { hovering = false; playback(); });
    viewport.addEventListener("pointerdown", event => {
      if (event.pointerType !== "mouse") pause(true);
    });
    viewport.addEventListener("wheel", event => {
      if (!horizontal || event.deltaX || event.shiftKey) pause(true);
    }, {passive: true});
    viewport.addEventListener("focusin", () => { focused = true; playback(); });
    viewport.addEventListener("focusout", event => {
      focused = viewport.contains(event.relatedTarget);
      playback();
    });
    if (horizontal) {
      viewport.addEventListener("keydown", event => {
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        const links = Array.from(list.querySelectorAll("a"));
        const step = links[1].getBoundingClientRect().left - links[0].getBoundingClientRect().left;
        const current = event.target === viewport ? Math.round(viewport.scrollLeft / step)
          : links.findIndex(link => link.getAttribute("href") === event.target.closest("a")?.getAttribute("href"));
        const next = (current + (event.key === "ArrowRight" ? 1 : -1) + links.length) % links.length;
        event.preventDefault();
        links[next].focus();
      });
    }
    document.addEventListener("visibilitychange", playback);
    if ("IntersectionObserver" in window) {
      const observer = new IntersectionObserver(([entry]) => {
        visible = entry.isIntersecting;
        playback();
      });
      observer.observe(viewport);
    }
    if ("ResizeObserver" in window) new ResizeObserver(measure).observe(list);
    else window.addEventListener("resize", measure);
    motion.addEventListener("change", configure);
    configure();
  }

  document.querySelectorAll("[data-case-reel]").forEach(reader => setup(reader, true));
  document.querySelectorAll("[data-milestones]").forEach(reader => setup(reader, false));
})();
