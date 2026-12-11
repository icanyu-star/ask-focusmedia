(() => {
  function openQuestion() {
    if (!/^#faq-(?:topic-)?\d+$/.test(location.hash)) return;
    const target = document.getElementById(location.hash.slice(1));
    if (!(target instanceof HTMLDetailsElement)) return;
    const topic = target.closest(".cn-faq-topic");
    if (topic) topic.open = true;
    target.open = true;
    requestAnimationFrame(() => target.scrollIntoView({block: "start", behavior: "instant"}));
  }
  openQuestion();
  window.addEventListener("hashchange", openQuestion);
  window.addEventListener("pageshow", openQuestion);
})();
