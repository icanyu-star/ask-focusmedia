"use strict";

document.addEventListener("DOMContentLoaded", () => {
  const root = document.getElementById("ask-canvas");
  if (!root) return;
  const byId = name => document.getElementById("ac-" + name);
  const lang = root.dataset.lang;
  const tr = (zh, en) => lang === "en" ? en : zh;
  const input = byId("input"), form = byId("form"), log = byId("log");
  const status = byId("status"), send = byId("send"), fresh = byId("new");
  const storageKey = "focus.open-gpt.v1." + location.pathname.replace(/(?:en\/)?v2\/ask\/(?:index\.html)?$/, "");
  const offlineText = tr("此预览尚未连接 GPT。可复制问题，到 ChatGPT 继续。", "GPT is not connected to this preview. Copy your question to continue in ChatGPT.");
  let turns = [], active = null;

  function chatEndpoint() {
    const value = document.querySelector('meta[name="focus-chat-endpoint"]')?.content.trim();
    if (!value) return "";
    try {
      const url = new URL(value, location.href);
      const local = ["127.0.0.1", "localhost", "[::1]"].includes(location.hostname) && url.origin === location.origin;
      if (url.username || url.password || url.hash || !url.hostname || !(url.protocol === "https:" || (local && url.protocol === "http:"))) return "";
      return url.href;
    } catch { return ""; }
  }

  const endpoint = chatEndpoint();

  function save() {
    try { sessionStorage.setItem(storageKey, JSON.stringify({ turns, draft: input.value })); } catch { /* Optional storage */ }
  }
  try {
    const saved = JSON.parse(sessionStorage.getItem(storageKey) || "{}");
    if (Array.isArray(saved.turns)) {
      turns = saved.turns.filter(t => t && ["user","assistant"].includes(t.role) && typeof t.text === "string").slice(-40);
    }
    input.value = typeof saved.draft === "string" ? saved.draft.slice(0,700) : "";
  } catch { /* Some in-app browsers disable session storage. */ }

  function addLine(role, text) {
    const group = document.createElement("div");
    group.className = "ac-line ac-" + role;
    const label = document.createElement("span");
    label.className = "ac-role";
    label.textContent = role === "user" ? tr("你", "You") : "GPT";
    const body = document.createElement("p");
    body.className = "ac-content";
    body.textContent = text;
    group.append(label, body);
    log.append(group);
    return group;
  }

  function syncControls() {
    const busy = Boolean(active);
    const filled = Boolean(input.value.trim());
    send.disabled = busy || !filled || !endpoint;
    input.readOnly = busy;
    fresh.hidden = !turns.length && !filled && !busy;
    byId("copy").disabled = !filled;
    byId("start").hidden = !!turns.length || busy;
    byId("transcript").setAttribute("aria-busy", String(busy));
    input.style.height = "auto";
    input.style.height = Math.min(104, input.scrollHeight || 40) + "px";
  }
  function scrollToLatest() {
    const panel = byId("transcript");
    panel.scrollTop = panel.scrollHeight;
  }

  const errors = {
    400: tr("问题格式有误，请编辑后重试。", "Please edit your message and try again."),
    413: tr("这条消息太长，请分开发送。", "This message is too long. Please send it in parts."),
    422: tr("这条消息太长，请分开发送。", "This message is too long. Please send it in parts."),
    429: tr("当前请求较多，请稍后重试。", "Too many requests. Please try again shortly."),
    503: tr("GPT 暂时不可用，请稍后重试。", "GPT is temporarily unavailable. Please try again."),
    504: tr("GPT 本次回复超时，请重试。", "GPT took too long to respond. Please retry.")
  };
  const generalError = tr("这次没有收到 GPT 的回复，请重试。", "No reply was received from GPT. Please try again.");

  async function submit(question) {
    if (active || !question) return;
    input.value = question;
    save();
    if (!endpoint) {
      status.textContent = offlineText;
      syncControls();
      return;
    }
    const controller = new AbortController();
    active = controller;
    const waiting = addLine("user", question);
    const history = turns.slice(-6).map(t => ({role:t.role, text:t.text.slice(0,1600)}));
    input.value = "";
    status.textContent = tr("GPT 正在回复…", "GPT is replying…");
    syncControls();
    scrollToLatest();
    const timer = setTimeout(() => controller.abort(), 110000);
    try {
      const response = await fetch(endpoint, {
        method: "POST", headers: {"Content-Type":"application/json", "Accept":"application/json"},
        credentials: "omit", redirect: "error", referrerPolicy: "no-referrer",
        body: JSON.stringify({message:question, lang, history}), signal:controller.signal
      });
      if (!response.ok) throw {status:response.status};
      const data = await response.json();
      if (typeof data.answer !== "string" || !data.answer.trim()) throw new Error("Empty response");
      if (active !== controller) return;
      const answer = data.answer.trim();
      turns.push({role:"user",text:question}, {role:"assistant",text:answer});
      turns = turns.slice(-40);
      addLine("assistant", answer);
      status.textContent = "";
      scrollToLatest();
    } catch (error) {
      if (active !== controller) return;
      waiting.remove();
      input.value = question;
      status.textContent = error.name === "AbortError" ? errors[504] : errors[error.status] || generalError;
    } finally {
      clearTimeout(timer);
      if (active === controller) {
        active = null;
        syncControls();
        save();
      }
    }
  }

  form.addEventListener("submit", e => { e.preventDefault(); submit(input.value.trim()); });
  input.addEventListener("input", () => { syncControls(); save(); });
  input.addEventListener("keydown", e => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing && e.keyCode !== 229) {
      e.preventDefault();
      submit(input.value.trim());
    }
  });
  for (const chip of root.querySelectorAll(".ac-suggestion")) {
    chip.addEventListener("click", () => submit(chip.textContent.trim()));
  }
  fresh.addEventListener("click", () => {
    const pending = active;
    active = null;
    pending?.abort();
    turns = [];
    log.replaceChildren();
    input.value = "";
    status.textContent = endpoint ? "" : offlineText;
    syncControls();
    save();
    input.focus();
  });

  if (!endpoint) {
    byId("offline").hidden = false;
    byId("external").href = "https://chatgpt.com/";
    status.textContent = offlineText;
    byId("copy").addEventListener("click", async () => {
      input.focus();
      input.select();
      try {
        await navigator.clipboard.writeText(input.value);
        status.textContent = tr("问题已复制，可打开 ChatGPT 粘贴提问。", "Copied. Open ChatGPT and paste your question.");
      } catch {
        status.textContent = tr("已选中问题，请使用系统的「复制」。", "Your question is selected. Use your device’s Copy command.");
      }
    });
  }

  for (const turn of turns) addLine(turn.role, turn.text);
  syncControls();
  scrollToLatest();
  const url = new URL(location.href);
  const q = (url.searchParams.get("q") || "").trim();
  if (q) {
    url.searchParams.delete("q");
    window.history.replaceState(window.history.state, "", url);
    if (q.length > 700) {
      status.textContent = errors[413];
    } else {
      submit(q);
    }
  }
});
