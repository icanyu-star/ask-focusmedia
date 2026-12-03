"use strict";

// The shared menu also works without script using the native details control.
const menus = Array.from(document.querySelectorAll(".mast details"));
document.addEventListener("pointerdown", (event) => {
  for (const menu of menus) {
    if (!menu.contains(event.target)) menu.open = false;
  }
});
document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return;
  for (const menu of menus) {
    if (menu.open) {
      menu.open = false;
      menu.querySelector("summary").focus();
    }
  }
});

const knowledgeElement = document.getElementById("knowledge");
if (knowledgeElement) startSearch(JSON.parse(knowledgeElement.textContent));

function startSearch(knowledge) {
  const form = document.getElementById("ask");
  const input = document.getElementById("q");
  const chat = document.getElementById("chat");
  const results = document.getElementById("results");
  const homeInput = document.getElementById("home-input");
  const replyInput = document.getElementById("reply-input");
  const stop = new Set(("a an are at be by can do does for from how i in is it of on or our that " +
    "the this to what which with would you your 我们 我想 想要 了解 怎样 如何 可以 哪些 哪儿 什么 介绍 一下 关于 请问").split(" "));
  const normalize = (value) => value.normalize("NFKC").toLowerCase();
  const records = knowledge.records.map((record) => ({
    ...record,
    normalizedTitle: normalize(record.title),
    normalizedSection: normalize(record.sectionTitle || ""),
    normalizedParagraphs: record.paragraphs.map(normalize),
  }));
  const byId = new Map(records.map(record => [record.id, record]));
  const context = knowledge.context || {};
  const pageKey = context.article || ("section:" + (context.section || "home"));
  const storeKey = "focusmedia.ask.v2." + new URL(knowledge.home, location.href).pathname;
  const resume = document.getElementById("resume");
  const downloadQuery = /下载|附件|download|attachment/i;
  const topics = [
    ["elevator-poster", /电梯海报|elevator posters?|poster frames?/i],
    ["elevator-tv", /电梯电视|elevator tv|elevator lcd|lcd tv/i],
    ["cinema", /影院|影厅|银幕|cinemas?|movie theat[er]+s?|auditoriums?/i],
    ["about-overview", /生活圈媒体网络|整个公司|集团整体|全集团|整个集团|整个分众|集团.{0,8}覆盖|entire (out-of-home )?network|whole (company|group)|overall (network|coverage)|group.wide/i],
  ];
  let conversation = [];

  function termsFor(query) {
    const terms = new Set();
    const chunks = normalize(query).match(/[\p{Script=Han}]+|[\p{L}\p{N}]+/gu) || [];
    for (const chunk of chunks) {
      if (stop.has(chunk)) continue;
      terms.add(chunk);
      if (/^\p{Script=Han}+$/u.test(chunk)) {
        const chars = Array.from(chunk);
        for (let i = 1; i < chars.length; i++) {
          const pair = chars[i - 1] + chars[i];
          if (!stop.has(pair)) terms.add(pair);
        }
      }
    }
    return [...terms];
  }

  function score(value, terms) {
    return terms.reduce((sum, term) => sum + (value.includes(term) ? Math.min(term.length, 12) : 0), 0);
  }

  function supportsPassage(record, index) {
    return !Array.isArray(record.evidenceParagraphs) || record.evidenceParagraphs.includes(index);
  }

  function selectPassages(query, historyTurns, currentPage = pageKey) {
    const previous = historyTurns.at(-1);
    const previousHit = previous?.hits?.[0];
    const inSameContext = previous?.page === currentPage;
    const currentId = currentPage.startsWith("section:") ? "" : currentPage;
    const reference = inSameContext ? (previousHit?.id || currentId) : currentId;
    const section = currentId ? byId.get(currentId)?.section : currentPage.slice("section:".length);
    const mentionsRates = /刊例|价目表|rate[ -]?cards?|pricing sheets?/i.test(query);
    const mentionsSmartScreen = /智能屏|智投|smart[ -]?screens?|smart ads|zhitou/i.test(query);
    const asksRateDate = /生效|执行|适用|起算|何时|什么时候|哪天|日期|几月|[79七九]\s*月|when|which date|effective|take effect|apply|july|september/i.test(query);
    const twinDates = (mentionsRates || mentionsSmartScreen || reference === "rate-cards") && asksRateDate
      && (mentionsSmartScreen || !/电梯电视|电梯海报|elevator tv|elevator posters?/i.test(query)
          || /[9九]\s*月|september/i.test(query));
    const explicit = mentionsRates || twinDates ? "rate-cards" : topics.find(([, pattern]) => pattern.test(query))?.[0];
    const pin = knowledge.pinned[query] || explicit;
    const more = /^(还有(吗|呢|哪些)?|再(说|讲|介绍)(一些|一点|点)?|继续(说|介绍)?|tell me more|what else|more details|go on)[？?！!。.\s]*$/i.test(query);
    const overview = /这[页篇].*(讲|介绍|内容|重点)|概括|简要介绍|总结|summari[sz]e|this (page|article).*about|main points/i.test(query);
    const figures = /多少|几家|几个|覆盖|数量|规模|how many|number of|how large|coverage/i.test(query);
    const downloading = downloadQuery.test(query);
    const terms = termsFor(query);
    const ranked = [];
    for (const record of records) {
      const isReference = record.id === reference;
      let best = -1;
      let index = 0;
      record.normalizedParagraphs.forEach((paragraph, i) => {
        let value = score(paragraph, terms);
        // When a follow-up asks a count within a dated report, keep the
        // preceding subject (e.g. cinema rather than the whole group).
        if (figures && /[0-9]/.test(paragraph) && value > 0) value += 3;
        if (figures && isReference && inSameContext && previousHit?.index === i && value > 0) value += 3;
        if (value > best) { best = value; index = i; }
      });
      if (more && isReference) {
        const shown = new Set(historyTurns.flatMap(t => t.hits.filter(hit => hit.id === record.id).map(hit => hit.index)));
        index = record.paragraphs.findIndex((_, i) => !shown.has(i));
        if (index < 0) continue;
        best = 1;
      }
      if (overview && isReference) index = 0;
      if (record.id === "rate-cards" && twinDates && record.pdfPassages?.length
          && !record.pdfPassages.some(item => item.index === index)) {
        index = record.pdfPassages[0].index;
      }
      if (more && !isReference && reference) continue;
      const topical = Math.max(0, best) + 3 * score(record.normalizedTitle, terms) + score(record.normalizedSection, terms);
      const documentRequest = (overview || more || (downloading && record.hasDownloads)) && isReference;
      if (!topical && !documentRequest && pin !== record.id) continue;
      if (!record.paragraphs.length) continue;
      const dataWeight = figures && best > 0 && /[0-9]/.test(record.paragraphs[index]) && record.evidenceHref && supportsPassage(record, index) ? 20 : 0;
      const sectionWeight = section && section === record.section ? 4 : 0;
      const referenceWeight = isReference && (!explicit || explicit === reference) ? 42 : 0;
      const value = topical + dataWeight + sectionWeight + referenceWeight + (pin === record.id ? 120 : 0);
      ranked.push({value, id: record.id, index});
    }
    ranked.sort((a, b) => b.value - a.value);
    // A named product or a contextual follow-up has one clear source.
    const limit = pin || (reference && ranked[0]?.id === reference) ? 1 : 3;
    return ranked.slice(0, limit).map(({id, index}) => ({id, index}));
  }

  function appendText(parent, tag, value, className) {
    const node = document.createElement(tag);
    node.textContent = value;
    if (className) node.className = className;
    parent.append(node);
    return node;
  }

  function excerpt(paragraph, query) {
    const limit = 380;
    if (paragraph.length <= limit) return paragraph;
    const text = normalize(paragraph);
    const bestTerm = termsFor(query).sort((a, b) => b.length - a.length).find(term => text.includes(term));
    const offset = bestTerm ? text.indexOf(bestTerm) : 0;
    const start = Math.min(Math.max(0, offset - 90), paragraph.length - limit);
    const end = start + limit;
    return (start ? "…" : "") + paragraph.slice(start, end) + (end < paragraph.length ? "…" : "");
  }

  function drawTurn(entry, previousQueries = [], allowRequest = true) {
    const query = entry.query;
    const turn = document.createElement("section");
    turn.className = "turn";
    appendText(turn, "p", query, "user-query").setAttribute("aria-label", knowledge.you + " · " + query);
    appendText(turn, "h2", "Ask FocusMedia").lang = "en";
    const hits = entry.hits.flatMap(hit => {
      const record = byId.get(hit.id);
      return record?.paragraphs[hit.index] ? [{record, index: hit.index, paragraph: record.paragraphs[hit.index]}] : [];
    });
    if (!hits.length) {
      appendText(turn, "p", records.length ? knowledge.none : knowledge.empty);
    }
    for (const {record, index, paragraph} of hits) {
      const source = document.createElement("div");
      source.className = "excerpt";
      appendText(source, "cite", record.title);
      const paired = record.pdfPassages || [];
      if (paired.some(item => item.index === index)) {
        for (const item of paired) {
          appendText(source, "blockquote", record.paragraphs[item.index]);
          appendText(source, "a", item.label, "source-link").href = item.href;
        }
      } else {
        appendText(source, "blockquote", excerpt(paragraph, query));
      }
      const link = appendText(source, "a", knowledge.open + " ↗", "source-link");
      link.href = record.href + (record.hasDownloads && downloadQuery.test(query) ? "#downloads" : "");
      link.setAttribute("aria-label", knowledge.open + " · " + record.title);
      if (record.sourceNote && supportsPassage(record, index)) {
        const note = document.createElement("p");
        note.className = "source-note";
        if (record.evidenceHref) {
          appendText(note, "a", record.sourceNote).href = record.evidenceHref;
        } else {
          note.textContent = record.sourceNote;
        }
        source.append(note);
      }
      turn.append(source);
    }
    if (document.body.dataset.library) {
      const url = new URL(document.body.dataset.library, location.href);
      url.searchParams.set("find", query);
      const label = document.documentElement.lang === "en" ? "Search the library" : "在资料库中继续搜索";
      appendText(turn, "a", label + " →", "library-search").href = url.href;
    }
    results.append(turn);
    window.FocusMediaModel?.enhance(turn, query, previousQueries, allowRequest, {context, hits: entry.hits});
    window.FocusMediaLibrary?.enhance(turn, query, {context, hits: entry.hits, previousQueries});
    return turn;
  }

  function switchView(active) {
    chat.hidden = !active;
    document.body.classList.toggle("chatting", active);
    resume.hidden = active || conversation.length === 0;
    (active ? replyInput : homeInput).append(form);
    form.reset();
  }

  function displayThread(allowLast = true) {
    results.replaceChildren();
    const questions = conversation.map(entry => entry.query);
    conversation.forEach((entry, i) => drawTurn(entry, questions.slice(0, i), allowLast && i === conversation.length - 1));
    switchView(true);
  }

  function checked(entries) {
    if (!Array.isArray(entries)) return [];
    return entries.filter(entry => entry && typeof entry.query === "string" && Array.isArray(entry.hits)
      && typeof entry.page === "string" && entry.hits.every(hit => hit && byId.has(hit.id) && Number.isInteger(hit.index)));
  }

  function readSession() {
    try { return checked(JSON.parse(sessionStorage.getItem(storeKey))); } catch { return []; }
  }

  function remember(active, push = true) {
    const url = new URL(location.href);
    const last = conversation.at(-1);
    if (active && last) url.searchParams.set("q", last.query);
    else url.searchParams.delete("q");
    url.hash = "";
    const state = {focusAsk: {turns: conversation, active}};
    try {
      if (push) history.pushState(state, "", url);
      else history.replaceState(state, "", url);
    } catch {
      // A file:// preview may permit in-place history without a URL change.
      try { history[push ? "pushState" : "replaceState"](state, ""); } catch { /* Optional in private previews. */ }
    }
    try { sessionStorage.setItem(storeKey, JSON.stringify(conversation)); } catch { /* History remains usable. */ }
  }

  function restore() {
    const saved = history.state?.focusAsk;
    const directQuery = new URL(location.href).searchParams.get("q")?.trim().slice(0, 300);
    if (saved) {
      conversation = checked(saved.turns);
      if (saved.active && conversation.length) displayThread();
      else switchView(false);
    } else if (directQuery) {
      conversation = [{query: directQuery, page: pageKey, hits: selectPassages(directQuery, [])}];
      displayThread();
      remember(true, false);
    } else {
      conversation = readSession();
      switchView(false);
    }
  }

  function submit(value) {
    const query = value.trim().slice(0, 300);
    if (!query) { input.focus(); return; }
    const historyQuestions = conversation.map(entry => entry.query);
    if (chat.hidden && conversation.length) displayThread(false);
    const entry = {query, page: pageKey, hits: selectPassages(query, conversation)};
    conversation.push(entry);
    switchView(true);
    const latest = drawTurn(entry, historyQuestions);
    remember(true);
    if (matchMedia("(pointer: coarse)").matches) input.blur();
    else input.focus({preventScroll: true});
    if (conversation.length === 1) window.scrollTo(0, 0);
    else latest.scrollIntoView({block: "start"});
  }

  form.addEventListener("submit", event => {
    event.preventDefault();
    submit(input.value);
  });
  for (const chip of document.querySelectorAll(".starter")) {
    chip.addEventListener("click", () => submit(chip.dataset.query));
  }
  resume.addEventListener("click", () => {
    displayThread();
    remember(true);
    window.scrollTo(0, 0);
  });
  document.getElementById("read-page").addEventListener("click", () => {
    switchView(false);
    remember(false);
    window.scrollTo(0, 0);
    resume.focus({preventScroll: true});
  });
  document.getElementById("reset").addEventListener("click", () => {
    conversation = [];
    results.replaceChildren();
    switchView(false);
    remember(false);
    window.scrollTo(0, 0);
    input.focus({preventScroll: true});
  });
  window.addEventListener("popstate", restore);
  restore();
}
