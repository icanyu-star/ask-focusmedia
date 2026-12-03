/*
 * No endpoint is used unless the deployment adds:
 *   <meta name="focus-chat-endpoint" content="/ask-focusmedia/api/chat">
 * The same-origin service receives POST JSON {message, lang, history, context}.
 * history contains previous completed turns as {role, content}; message is this
 * turn's question. Return {lead, sections:[{title,text}], links:[{label,href}],
 * suggestions:[string], context:object}. Authentication belongs to the server.
 * This page keeps its conversation in memory only.
 */
(() => {
  'use strict';

  function start() {
    const app = document.getElementById('chat-app');
    if (!app) return;
    const byId = id => document.getElementById(id);
    const intro = byId('chat-intro');
    const conversation = byId('conversation');
    const messages = byId('messages');
    const status = byId('chat-status');
    const form = byId('chat-form');
    const question = byId('question');
    const ask = byId('ask');
    const starters = byId('starters');
    const reset = byId('reset-chat');
    const followups = byId('followups');
    const lang = app.dataset.lang === 'en' ? 'en' : 'zh';
    const en = lang === 'en';
    const words = en ? {
      user: 'You', assistant: 'Ask FocusMedia', demo: 'Local demo',
      idleDemo: 'Demo based on public information.',
      idleOnline: 'Enterprise Q&A is configured.',
      unavailable: 'The enterprise service is unavailable. Showing a local demo answer.',
      pending: 'Preparing an answer…', sources: 'Sources and related pages',
      suggestions: 'Follow-up questions', ready: 'Answer ready.',
      retry: 'The answer could not be prepared. Please try again.',
      retryLabel: 'Try this question again', empty: 'Please enter a question.'
    } : {
      user: '你', assistant: 'Ask FocusMedia', demo: '本地演示',
      idleDemo: '当前为公开资料演示。',
      idleOnline: '已配置企业问答服务。',
      unavailable: '企业问答服务暂不可用，当前展示本地演示回答。',
      pending: '正在整理回答…', sources: '资料来源与相关页面',
      suggestions: '继续提问', ready: '回答已生成。',
      retry: '暂时无法生成回答，请重试。', retryLabel: '重新提问', empty: '请输入问题。'
    };

    const configured = document.querySelector('meta[name="focus-chat-endpoint"]')?.content.trim();
    function serviceUrl() {
      if (!configured) return null;
      try {
        const url = new URL(configured, location.href);
        if (/^https?:$/.test(url.protocol) && url.origin === location.origin && !url.username && !url.password && !url.hash) return url;
      } catch { /* Use the local demo when deployment metadata is invalid. */ }
      return null;
    }
    const endpoint = serviceUrl();
    const modeNote = app.querySelector('[data-mode-note]');
    if (modeNote && endpoint) modeNote.textContent = en ? 'Enterprise Q&A' : '企业问答服务';
    let lastLanguage = lang;
    function answerLanguage(input) {
      if (/用英[文语]|用英語|in English/i.test(input)) return 'en';
      if (/用中[文语]|用中文|in Chinese/i.test(input)) return 'zh';
      if (/[\u3400-\u9fff]/u.test(input)) return 'zh';
      if ((input.match(/[a-z]+/gi) || []).length >= 2) return 'en';
      return lastLanguage;
    }
    const initialStatus = endpoint ? words.idleOnline : configured ? words.unavailable : words.idleDemo;
    const desktopKeys = window.matchMedia('(hover: hover) and (pointer: fine)');
    let history = [], context = {}, current = null, composing = false;
    const text = (value, limit) => typeof value === 'string' ? value.trim().slice(0, limit) : '';
    const list = (value, limit) => Array.isArray(value) ? value.slice(0, limit) : [];
    function make(tag, className, value) {
      const element = document.createElement(tag);
      if (className) element.className = className;
      if (value) element.textContent = value;
      return element;
    }
    function sourceUrl(value) {
      const raw = text(value, 2048);
      if (!raw) return null;
      try {
        const url = new URL(raw, location.href);
        if (/^https?:$/.test(url.protocol) && !url.username && !url.password) return url;
        if (location.protocol === 'file:' && url.protocol === 'file:' && !/^(?:[a-z][\w+.-]*:|\/\/)/i.test(raw)) return url;
      } catch { /* Ignore an unusable source link. */ }
      return null;
    }
    function readAnswer(value) {
      if (!value || typeof value !== 'object') throw new Error('Invalid answer');
      const lead = text(value.lead, 6000);
      const sections = list(value.sections, 12).map(item => ({
        title: text(item?.title, 300), text: text(item?.text, 12000)
      })).filter(item => item.text);
      if (!lead && !sections.length) throw new Error('Empty answer');
      const links = list(value.links, 16).map(item => ({
        label: text(item?.label, 250), url: sourceUrl(item?.href)
      })).filter(item => item.label && item.url);
      const suggestions = [...new Set(list(value.suggestions, 8).map(s => text(s, 240)).filter(Boolean))];
      let nextContext = context;
      if (value.context && typeof value.context === 'object' && !Array.isArray(value.context)) {
        const encoded = JSON.stringify(value.context);
        if (encoded.length <= 24000) nextContext = JSON.parse(encoded);
      }
      return {lead, sections, links, suggestions, context: nextContext};
    }
    function card(kind, author) {
      const article = make('article', 'msg-' + kind);
      article.style.scrollMarginTop = '5rem';
      article.setAttribute('aria-label', author);
      const label = make('div', 'msg-author', author);
      const body = make('div', 'msg-body');
      article.append(label, body);
      messages.append(article);
      return {article, body};
    }
    function paragraph(parent, value) {
      for (const part of value.split(/\n\s*\n/).filter(Boolean)) {
        const p = make('p', '', part);
        p.style.whiteSpace = 'pre-line';
        parent.append(p);
      }
    }
    function chips(suggestions, retryQuestion) {
      followups.replaceChildren();
      followups.hidden = !suggestions.length;
      followups.setAttribute('aria-label', words.suggestions);
      for (const suggestion of suggestions) {
        const button = make('button', 'followup-chip', suggestion);
        button.type = 'button';
        button.dataset.question = retryQuestion || suggestion;
        followups.append(button);
      }
    }
    function render(answer, demo) {
      const {article, body} = card('assistant', words.assistant + (demo ? ' · ' + words.demo : ''));
      if (answer.lead) paragraph(body, answer.lead);
      for (const entry of answer.sections) {
        const section = make('section', 'msg-section');
        if (entry.title) section.append(make('h3', '', entry.title));
        paragraph(section, entry.text);
        body.append(section);
      }
      if (answer.links.length) {
        const links = make('nav', 'msg-links');
        links.setAttribute('aria-label', words.sources);
        for (const entry of answer.links) {
          const a = make('a', '', entry.label);
          a.href = entry.url.href;
          if (entry.url.origin !== location.origin) {
            a.target = '_blank';
            a.rel = 'noopener noreferrer';
          }
          links.append(a);
        }
        body.append(links);
      }
      chips(answer.suggestions);
      return article;
    }
    function resize() {
      question.style.height = 'auto';
      if (question.scrollHeight) question.style.height = Math.min(question.scrollHeight, 144) + 'px';
      question.style.overflowY = question.scrollHeight > 144 ? 'auto' : 'hidden';
    }
    function updateSubmit() {
      ask.disabled = Boolean(current) || !question.value.trim() || composing;
    }
    function chatMode(on) {
      app.classList.toggle('is-chatting', on);
      intro.hidden = on;
      starters.hidden = on;
      conversation.hidden = !on;
      reset.hidden = !on;
    }
    function scrollToMessage(article, mobileOnly = false) {
      if (mobileOnly && window.innerWidth > 760) return;
      requestAnimationFrame(() => {
        if (article.isConnected) article.scrollIntoView({block: 'nearest', behavior: 'auto'});
      });
    }
    async function remoteReply(message, signal, responseLang) {
      const response = await fetch(endpoint.href, {
        method: 'POST', credentials: 'same-origin', cache: 'no-store', redirect: 'error',
        referrerPolicy: 'same-origin', headers: {'Content-Type': 'application/json', Accept: 'application/json'},
        signal, body: JSON.stringify({message, lang: responseLang, history: history.slice(-16), context})
      });
      if (!response.ok) throw new Error('Service unavailable');
      return readAnswer(await response.json());
    }
    async function localReply(message, responseLang) {
      return readAnswer(await window.FocusDialogue.reply(message, {lang: responseLang, context}));
    }
    async function send(value) {
      if (current || composing) return;
      const message = text(value, 1000);
      if (!message) {
        status.textContent = words.empty;
        question.focus();
        return;
      }
      const responseLang = answerLanguage(message);
      const turn = {controller: new AbortController()};
      current = turn;
      chatMode(true);
      chips([]);
      question.value = '';
      resize();
      updateSubmit();
      status.textContent = words.pending;
      messages.setAttribute('aria-busy', 'true');
      const user = card('user', words.user);
      paragraph(user.body, message);
      scrollToMessage(user.article);
      let demo = !endpoint;
      let timer;
      try {
        let answer;
        if (endpoint) {
          try {
            timer = setTimeout(() => turn.controller.abort(), 16000);
            answer = await remoteReply(message, turn.controller.signal, responseLang);
          } catch {
            if (current !== turn) return;
            demo = true;
          } finally { clearTimeout(timer); }
        }
        if (current !== turn) return;
        if (demo) answer = await localReply(message, responseLang);
        if (current !== turn) return;
        lastLanguage = responseLang;
        context = answer.context;
        const article = render(answer, demo);
        const replyText = [answer.lead, ...answer.sections.map(s => [s.title, s.text].filter(Boolean).join('\n'))].filter(Boolean).join('\n\n');
        history.push({role: 'user', content: message}, {role: 'assistant', content: replyText.slice(0, 6000)});
        if (history.length > 16) history = history.slice(-16);
        status.textContent = demo ? (configured ? words.unavailable : words.idleDemo) : words.ready;
        const userRect = user.article.getBoundingClientRect();
        if (userRect.bottom > 0 && userRect.top < window.innerHeight + 40) scrollToMessage(article, true);
      } catch {
        if (current !== turn) return;
        status.textContent = words.retry;
        chips([words.retryLabel], message);
      } finally {
        if (current === turn) {
          current = null;
          messages.removeAttribute('aria-busy');
          updateSubmit();
        }
      }
    }
    function resetChat() {
      const pending = current;
      current = null;
      pending?.controller.abort();
      history = [];
      lastLanguage = lang;
      context = {};
      composing = false;
      messages.replaceChildren();
      messages.removeAttribute('aria-busy');
      chips([]);
      chatMode(false);
      question.value = '';
      resize();
      updateSubmit();
      status.textContent = initialStatus;
      question.focus({preventScroll: true});
      question.scrollIntoView({block: 'nearest', behavior: 'auto'});
    }
    form.addEventListener('submit', event => {
      event.preventDefault();
      void send(question.value);
    });
    question.addEventListener('compositionstart', () => { composing = true; updateSubmit(); });
    question.addEventListener('compositionend', () => { composing = false; updateSubmit(); });
    question.addEventListener('input', () => { resize(); updateSubmit(); });
    question.addEventListener('keydown', event => {
      if (event.key !== 'Enter' || event.shiftKey || event.isComposing || composing || event.keyCode === 229 || !desktopKeys.matches) return;
      event.preventDefault();
      if (!current && question.value.trim()) void send(question.value);
    });
    for (const container of [starters, followups]) {
      container.addEventListener('click', event => {
        const button = event.target.closest('button[data-question]');
        if (button && container.contains(button)) {
          event.preventDefault();
          void send(button.dataset.question);
        }
      });
    }
    reset.addEventListener('click', resetChat);
    status.textContent = initialStatus;
    chatMode(false);
    chips([]);
    resize();
    updateSubmit();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, {once: true});
  else start();
})();
