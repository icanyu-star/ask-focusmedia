"use strict";
(() => {
  const en = document.documentElement.lang.startsWith("en");
  const text = (zh, english) => en ? english : zh;
  const start = text("开始语音输入", "Start dictation");
  const stop = text("停止语音输入", "Stop dictation");
  const keyboard = text("这个浏览器不支持网页听写。请使用系统键盘上的听写功能。", "This browser does not support web dictation. Use dictation on your keyboard.");
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  let active = null;

  function cancelVoice() {
    if (active) active.cancel();
  }
  window.addEventListener("pagehide", cancelVoice);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) cancelVoice();
  });

  for (const form of document.querySelectorAll("form[data-fm-composer]")) {
    const input = form.querySelector("textarea");
    const mic = form.querySelector(".fm-mic"), send = form.querySelector(".fm-send");
    const status = form.querySelector(".fm-voice-status");
    const entry = input.name === "q";
    let composing = false, compositionEnd = -Infinity;

    function sync() {
      if (input.readOnly && active?.form === form) cancelVoice();
      if (entry) send.disabled = !input.value.trim();
      input.style.height = "auto";
      if (input.clientWidth) input.style.height = Math.min(input.scrollHeight, 144) + "px";
      mic.disabled = input.readOnly;
    }
    sync();
    input.addEventListener("input", event => {
      // A typed edit takes precedence over any delayed speech result.
      if (event.isTrusted) {
        if (active?.form === form) cancelVoice();
        status.textContent = "";
      }
      sync();
    });
    input.addEventListener("fm-resize", sync);
    input.addEventListener("focus", sync);
    window.addEventListener("pageshow", sync);
    input.addEventListener("compositionstart", () => { composing = true; });
    input.addEventListener("compositionend", () => { composing = false; compositionEnd = performance.now(); });
    input.addEventListener("keydown", event => {
      if (event.key !== "Enter" || event.shiftKey || event.isComposing || composing ||
          event.keyCode === 229 || performance.now() - compositionEnd < 60) return;
      event.preventDefault();
      if (!event.repeat && !send.disabled && input.value.trim()) {
        if (form.requestSubmit) form.requestSubmit(send); else send.click();
      }
    });
    form.addEventListener("submit", event => {
      cancelVoice();
      if (!input.value.trim()) {
        event.preventDefault();
        input.focus();
      }
    }, true);

    const supported = !!Recognition && window.isSecureContext;
    mic.hidden = false;
    if (!supported) {
      const help = text("如何使用键盘听写", "How to use keyboard dictation");
      mic.title = help;
      mic.setAttribute("aria-label", help);
      mic.addEventListener("click", () => { status.textContent = keyboard; input.focus(); });
      continue;
    }
    mic.setAttribute("aria-pressed", "false");
    mic.addEventListener("click", () => {
      if (active?.form === form) {
        try { active.recognition.stop(); } catch { cancelVoice(); }
        return;
      }
      cancelVoice();
      if (input.readOnly) return;
      let engine;
      try { engine = new Recognition(); } catch { status.textContent = keyboard; return; }
      const session = { form, recognition: engine, cancel() {
        finish("");
        try { engine.abort(); } catch { /* The browser already stopped. */ }
      }};
      active = session;
      const left = input.selectionStart, right = input.selectionEnd;
      const draft = input.value;
      let resultSeen = false, atLimit = false;
      function finish(message) {
        if (active !== session) return;
        active = null;
        mic.setAttribute("aria-pressed", "false");
        mic.setAttribute("aria-label", start); mic.title = start;
        status.textContent = message;
      }
      engine.lang = en ? "en-US" : "zh-CN";
      engine.interimResults = false;
      engine.continuous = false;
      mic.setAttribute("aria-pressed", "true");
      mic.setAttribute("aria-label", stop); mic.title = stop;
      status.textContent = text("正在开启麦克风…", "Starting microphone…");
      engine.onstart = () => {
        if (active === session) status.textContent = text("正在听，请说。再次轻点话筒可停止。", "Listening. Tap the microphone again to stop.");
      };
      engine.onresult = event => {
        if (active !== session || input.readOnly) return;
        const words = Array.from(event.results).filter(r => r.isFinal).map(r => r[0].transcript.trim()).filter(Boolean).join(en ? " " : "");
        if (!words) return;
        const prefix = draft.slice(0, left), suffix = draft.slice(right);
        const gap = en && /[\p{L}\p{N}]$/u.test(prefix) && /^[\p{L}\p{N}]/u.test(words) ? " " : "";
        const tailGap = en && /[\p{L}\p{N}]$/u.test(words) && /^[\p{L}\p{N}]/u.test(suffix) ? " " : "";
        const available = Math.max(0, input.maxLength - prefix.length - suffix.length);
        const insert = (gap + words + tailGap).slice(0, available);
        input.value = prefix + insert + suffix;
        input.setSelectionRange(left + insert.length, left + insert.length);
        input.dispatchEvent(new Event("input", {bubbles:true}));
        resultSeen = !!insert;
        atLimit = words.length > available;
      };
      engine.onerror = event => {
        if (active !== session) return;
        const denied = event.error === "not-allowed" || event.error === "service-not-allowed";
        const message = denied ? text("麦克风权限未开启。可在浏览器设置中允许，或使用键盘听写。", "Allow microphone access in browser settings, or use keyboard dictation.") :
          event.error === "no-speech" ? text("没有听清。请再试一次，或用键盘输入。", "No speech detected. Try again or type your question.") :
          text("语音输入暂不可用，可使用系统键盘听写。", "Voice input is unavailable. Use dictation on your keyboard.");
        finish(message);
      };
      engine.onend = () => {
        if (active !== session) return;
        if (atLimit) { finish(text("提问已达到字数上限。", "The question has reached its length limit.")); return; }
        finish(resultSeen ?
          text("已填入文字，可以修改后发送。", "Text added. Review it before sending.") :
          text("听写已结束。", "Dictation ended."));
      };
      try { engine.start(); } catch { finish(text("未能开启麦克风，可使用系统键盘听写。", "Could not start the microphone. Try keyboard dictation.")); }
    });
  }
})();
