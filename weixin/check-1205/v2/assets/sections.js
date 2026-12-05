(() => {
  const en = document.documentElement.lang.startsWith("en");
  const text = (zh, english) => en ? english : zh;
  const list = document.querySelector("[data-sc-list]");
  if (list) {
    const isIR = list.dataset.scList === "investors";
    const inputs = Array.from(list.querySelectorAll("[data-sc-filter]"));
    const entries = Array.from(list.querySelectorAll("[data-sc-item]"));
    const status = list.querySelector("[data-sc-status]");
    const pager = list.querySelector("[data-sc-pager]");
    const previous = list.querySelector("[data-sc-prev]");
    const next = list.querySelector("[data-sc-next]");
    const empty = list.querySelector("[data-sc-empty]");
    let position = 1;
    function update(writeURL) {
      const options = Object.fromEntries(inputs.map(input => [input.name, input.value]));
      const matches = entries.filter(entry => inputs.every(input => {
        const value = options[input.name].trim().toLocaleLowerCase();
        if (!value) return true;
        if (input.name === "q") return entry.querySelector("[data-sc-title]").textContent.toLocaleLowerCase().includes(value);
        return entry.dataset[input.name] === value;
      }));
      const size = isIR ? 12 : Math.max(1,matches.length);
      const pages = Math.max(1,Math.ceil(matches.length / size));
      position = Math.min(Math.max(1,position),pages);
      const visible = new Set(matches.slice((position-1)*size,position*size));
      entries.forEach(entry => { entry.hidden = !visible.has(entry); });
      empty.hidden = matches.length !== 0;
      if (pager) {
        pager.hidden = matches.length === 0;
        previous.disabled = position <= 1;
        next.disabled = position >= pages;
      }
      status.textContent = isIR ? text('共 '+matches.length+' 份 · 第 '+position+' / '+pages+' 页',matches.length+' documents · Page '+position+' of '+pages) :
                            text('共 '+matches.length+' 个案例',matches.length+(matches.length===1?' case':' cases'));
      if (!writeURL) return;
      const href = new URL(location.href);
      inputs.forEach(input => input.value ? href.searchParams.set(input.name,input.value) : href.searchParams.delete(input.name));
      if (position>1) href.searchParams.set("page",String(position)); else href.searchParams.delete("page");
      history.replaceState(null,"",href);
      const translation = document.querySelector("[data-language]");
      if (translation) {
        const alternate = new URL(translation.href);
        alternate.search = href.search;
        translation.href = alternate.href;
      }
    }
    function restore() {
      const params = new URLSearchParams(location.search);
      inputs.forEach(input => { input.value = params.get(input.name) || ""; });
      position = Number.parseInt(params.get("page"),10) || 1;
      update(true);
    }
    inputs.forEach(input => input.addEventListener(input.tagName==="INPUT"?"input":"change",() => {position=1;update(true);}));
    function turn(direction) {
      position += direction;
      update(true);
      list.scrollIntoView({block:"start",behavior:"instant"});
    }
    previous?.addEventListener("click",()=>turn(-1));
    next?.addEventListener("click",()=>turn(1));
    window.addEventListener("popstate",restore);
    restore();
  }
  const share = document.querySelector("[data-sc-share]");
  share?.addEventListener("click",async () => {
    const status = document.querySelector("[data-sc-share-status]");
    const address = new URL(location.pathname,location.origin).href;
    try {
      if (!navigator.clipboard?.writeText) throw Error();
      await navigator.clipboard.writeText(address);
      status.textContent=text("案例链接已复制。","Case link copied.");
    } catch {
      const input=document.createElement("input");
      input.readOnly=true;
      input.type="url";
      input.value=address;
      input.setAttribute("aria-label",text("可复制的案例链接","Case link to copy"));
      status.replaceChildren(input);
      input.focus();
      input.select();
    }
  });
})();
