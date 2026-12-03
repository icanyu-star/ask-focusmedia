"use strict";

document.addEventListener("DOMContentLoaded", () => {
  const root = document.getElementById("ask-canvas");
  if (!root) return;
  const byId = id => document.getElementById("ac-" + id);
  const lang = root.dataset.lang, en = lang === "en";
  const tr = (zh, english) => en ? english : zh;
  const webRoot = "/ask-focusmedia/weixin";
  const prefix = webRoot + (en ? "/en" : "");
  const libraryBase = new URL(prefix + "/library/", location.href);
  const {records,markets,editorialRules} = JSON.parse(document.getElementById("knowledge").textContent);
  const meta = name => document.querySelector('meta[name="focus-chat-' + name + '"]')?.content;
  const endpoint = "";
  const localGPT = meta("provider") === "local-gpt";
  const provider = localGPT ? tr("本机 GPT", "Local GPT") : meta("model") || tr("已配置模型", "Configured model");
  const store = "focus.ask.v2.editorial." + lang + "." + (meta("build") || "20261203");
  const log = byId("log"), initial = byId("start"), input = byId("input"), reader = byId("reader");
  const title = byId("title"), initialTitle = title.textContent;
  const features = byId("features"), initialFeatures = [...features.children].map(n => n.cloneNode(true));
  const sourceList = byId("source-list"), initialSource = sourceList.firstElementChild.cloneNode(true);
  const cooperate = byId("cooperate"), initialAction = cooperate.textContent;
  const sourceByURL = new Map();
  let turns = [], request, openReader = 0, sourceTrigger, returnToChat = false, knownMode = "", activeTab = "chat";

  function node(tag, value, className) {
    const n = document.createElement(tag);
    if (value) n.textContent = value;
    if (className) n.className = className;
    return n;
  }
  function ownPage(href) {
    if (typeof href !== "string" || !href.startsWith("/") || href.startsWith("//")) return "";
    try {
      const url = new URL(href, location.href);
      if (url.origin !== location.origin || !/^\/(?:en\/)?(?:article|section|library|files|v2)\//.test(url.pathname.slice(webRoot.length))) return "";
      return url.pathname + url.search + url.hash;
    } catch { return ""; }
  }
  function setMode(mode) {
    knownMode = mode;
    byId("mode").textContent = endpoint ? provider + tr(" · 官网资料"," · Published sources")
      : mode === "server" ? tr("模型未启用 · 资料库检索","Model off · Library search")
      : tr("静态预览 · 站内原文","Static preview · Published materials");
  }
  function selectTab(tab, focus = false) {
    activeTab = tab;
    root.dataset.tab = tab;
    for (const b of root.querySelectorAll("[data-ac-tab]")) {
      const selected = b.dataset.acTab === tab;
      b.setAttribute("aria-selected", String(selected));
      b.tabIndex = selected ? 0 : -1;
      if (focus && selected) b.focus();
    }
  }

  const stop = new Set(("a an the of is are to for can do does what which about with show me and in on by at it i how want see tell focus media " +
    "分众 请问 我想 了解 一个 如何 什么 是否 可以 哪个 哪些 有没有 的是 我看 想看").split(/\s+/));
  function terms(text) {
    const words = text.normalize("NFKC").toLowerCase().match(/[\p{Script=Han}]+|[a-z\d]+/gu) || [];
    return [...new Set(words.flatMap(s => /\p{Script=Han}/u.test(s) && s.length > 2
      ? [s, ...Array.from({length:s.length - 1}, (_, i) => s.slice(i, i + 2))] : [s]))]
      .filter(s => s.length > 1 && !stop.has(s));
  }
  function isReference(q) {
    const value = q.trim().replace(/[?？!！。.]+$/u, "").toLowerCase();
    return /^(?:(?:它|该片|这个|这份政策|这份文件|该政策)(?:的|是|有)?|那)?(?:有?多长(?:时间)?|多少秒|(?:哪天|何时|什么时候)生效(?:的)?|生效日期(?:是哪天)?|有?多少(?:个|家|块|座)?|原文在哪里|在哪里下载|可以下载吗)(?:呢|吗)?$/.test(value)
      || /^(?:how long (?:is|was) (?:it|this|the (?:ad|video|commercial))|when (?:did|does|will) (?:it|this policy|the policy) (?:take effect|become effective)|what is its (?:duration|effective date)|where can i (?:download|read|find) (?:it|the original)|how many(?: (?:are there|does it (?:cover|have|reach)))?)$/.test(value);
  }
  // Match navigation intents to published articles. Named archive requests still
  // use full-text search, including dated disclosures and advertising films.
  function coverageQuestion(q) {
    if (/历史|往年|去年|historical|last year/i.test(q) || (q.match(/(?:19|20)\d{2}/g)||[]).some(year=>year!=="2026")) return false;
    return /覆盖|数量|多少|几个|几家|几座|how many|coverage|number of/i.test(q) && /城市|终端|电梯|海报|影院|影厅|银幕|网络|分众|cit(?:y|ies)|locations?|screens?|theat|cinema|terminals?|elevator|network/i.test(q);
  }
  function articleIntent(q) {
    if (coverageQuestion(q)) {
      const specific = /影院|影厅|cinema|theat/i.test(q) ? "cinema" : /海报|poster/i.test(q) ? "elevator-poster" :
        /电梯电视|elevator (?:tv|screens?)|lcd/i.test(q) ? "elevator-tv" : "";
      return specific ? [specific,"interim-report-2026"] : ["interim-report-2026"];
    }
    if (/(?:推广|投放|营销|promot|launch|advertis).{0,20}(?:品牌|新产品|brand)|(?:品牌|brand).{0,20}(?:推广|投放|advertis|market|launch)/i.test(q))
      return ["elevator-tv","elevator-poster","contact-network"];
    if (/电梯海报|elevator posters?|poster frames?/i.test(q)) return ["elevator-poster"];
    if (/电梯电视|elevator (?:tv|television|screens?)|lcd tv/i.test(q)) return ["elevator-tv"];
    if (/物业合作|property partner/i.test(q)) return ["contact-network"];
    return [];
  }
  function articleMatches(q, preferred) {
    const words = terms(q);
    const score = s => words.reduce((sum, w) => sum + (s.toLowerCase().includes(w) ? Math.min(12,w.length) : 0), 0);
    return records.filter(r=>r.kind!=="editorial").map(r => {
      const preferredIndex=preferred.indexOf(r.id);
      const dated = coverageQuestion(q) && preferredIndex>=0;
      const best = r.paragraphs.map(s => ({s, n:score(s)})).sort((a,b) => b.n-a.n)[0];
      return {id:r.id, title:r.title, kind:"article", href:r.href,
        snippet:(dated ? (r.id==="interim-report-2026" ? best?.s : r.paragraphs.find(p=>/2026/.test(p))) || r.paragraphs[0]
          : preferredIndex>=0 ? r.paragraphs[0] : best?.s || "").slice(0,340),
        rank:(preferredIndex >= 0 ? 1000 - 100*preferredIndex : 0)+score(r.title)*3+(best?.n || 0)};
    }).filter(r => r.rank > 0).sort((a,b) => b.rank-a.rank).slice(0,3);
  }
  function archiveSource(item) {
    const page = Number(item.page) || 0;
    return {id:item.id, title:item.title, kind:item.kind, page,
      href:prefix + "/library/item/" + encodeURIComponent(item.id) + "/" + (page ? "?page="+page+"#p"+page : ""),
      snippet:String(item.snippet || "").slice(0,350)};
  }
  function sourceKey(href) {
    const path=href.replace(/index\.html(?=[?#]|$)/,"");
    return /#(?:page=\d+|year-\d{4})$/.test(path) ? path : path.split("#")[0];
  }
  function combine(first, second) {
    const unique = new Map();
    for (const s of [...first, ...second]) {
      const key = sourceKey(s.href);
      if (ownPage(s.href) && !unique.has(key)) unique.set(key, s);
    }
    return [...unique.values()].slice(0,7);
  }
  function kindLabel(s) {
    const labels = {editorial:tr("官网详情","Website detail"),market:tr("全球网络 · 市场目录","Global network · Market directory"),report:tr("报告原文","Report source"),text:tr("资料库正文","Library text"),document:tr("文件","Document"),image:tr("图片","Image"),
      video:tr("影片","Video"),attachment:tr("附件","Attachment"),article:tr("官网正文","Site article"),
      source:tr("回答引用","Cited source")};
    return (s.cited ? tr("回答引用 · ","Cited · ") : "") + (labels[s.kind] || labels.source) + (s.page ? tr(" · 第 "+s.page+" 页"," · p. "+s.page) : "");
  }
  function sourceLink(s, card) {
    const link = node("a", card ? "" : s.title, card ? "" : "ac-inline-link");
    link.href = s.href; link.dataset.acSource = s.href;
    sourceByURL.set(s.href,s);
    if (card) {
      link.append(node("span",kindLabel(s),"ac-source-meta"), node("span",s.title,"ac-source-title"));
      if (s.snippet) link.append(node("span",s.snippet,"ac-source-excerpt"));
    }
    return link;
  }
  function card(label, caption, asset, route) {
    const a = node("a","","ac-feature"); a.href = prefix + "/v2/" + route + "/";
    const img = node("img"); img.src = "/ask-focusmedia/weixin/v2/assets/"+asset+".webp"; img.alt = "";
    a.append(node("span",label,"ac-feature-type"),img,node("span",caption,"ac-feature-caption"));
    return a;
  }
  function displayMaterials(t) {
    const q = t?.subject || "";
    let heading = initialTitle;
    const cards = initialFeatures.map(c => c.cloneNode(true));
    cooperate.href = prefix + "/v2/contact/"; cooperate.textContent = initialAction;
    if (q) {
      heading = tr("与提问相关的官网资料","Published materials for your question");
      if (/上海|shanghai/i.test(q)) heading = tr("品牌走进上海市场","Bringing a brand to Shanghai");
      else if (/电梯|楼宇媒体|elevator|poster|cinema|影院/i.test(q)) heading = tr("走进分众媒体场景","Explore Focus Media locations");
      if (/物业|property|building owner/i.test(q)) {
        heading = tr("楼宇与物业合作","Building and property partnerships");
        cards[0] = card(tr("物业合作","Property partnerships"),tr("查看国内与海外合作","Explore domestic and overseas options"),"brand-architecture","property");
        cooperate.href = prefix + "/v2/property/"; cooperate.textContent = tr("了解物业合作","Explore partnerships");
      } else if (/半年报|公告|投资者|刊例|report|investor|disclosure/i.test(q)) {
        heading = tr("投资者资料与披露","Investor materials and disclosures");
        cards[0] = card(tr("投资者关系","Investor relations"),tr("查看正式文件","Read published disclosures"),"brand-architecture","investors");
        cooperate.href = prefix + "/v2/investors/"; cooperate.textContent = tr("进入投资者关系","View investor relations");
      } else if (/案例|广告片|波司登|飞鹤|brand stor|case stud|commercial/i.test(q)) {
        heading=tr("品牌案例与作品","Brand stories and campaigns"); cards.unshift(cards.pop());
      }
    }
    if (t?.marketId) {
      const market = markets.items.find(m=>m.id===t.marketId);
      if (market) {
        heading=market.label;
        cards[0]=card(market.label,tr("查看当地团队","Find the local team"),market.image.replace(/\.webp$/,""),"network");
        cards[0].href=market.href;
        const photo=cards[0].querySelector("img");
        photo.addEventListener("error",()=>{photo.src="/ask-focusmedia/weixin/v2/assets/market-globe-asia.webp";},{once:true});
      } else heading=markets.overview.title;
    }
    features.replaceChildren(...cards);
    title.textContent = heading;
    const sources = t?.sources || [];
    sourceList.replaceChildren(...(sources.length ? sources.map(s => sourceLink(s,true)) : [initialSource.cloneNode(true)]));
    byId("mobile-count").textContent = sources.length ? "("+sources.length+")" : "";
  }
  function appendMessage(parent, role, text, model = false) {
    const m = node("div","","ac-message "+role);
    const avatar = node("span",role === "user" ? tr("我","U") : model ? "AI" : "FM","ac-avatar"+(role === "user" ? "" : " is-ai"));
    avatar.setAttribute("aria-hidden","true");
    const bubble = node("div","","ac-bubble");
    const lead=node("p",text);
    if (text.includes("\n")) lead.style.whiteSpace="pre-line";
    bubble.append(lead); m.append(avatar,bubble); parent.append(m); return bubble;
  }
  function drawTurn(t) {
    const turn = node("div","","ac-turn"); log.append(turn);
    appendMessage(turn,"user",t.q);
    const bubble = appendMessage(turn,"assistant",t.lead,t.mode === "model");
    for (const s of t.sections || []) bubble.append(node("h3",s.title),node("p",s.text));
    for (const s of (t.sources || []).filter(s=>t.mode!=="model" || s.cited).slice(0,2)) bubble.append(sourceLink(s,false));
    if (t.note) bubble.append(node("p",t.note,"ac-note"));
    if (t.suggestions?.length) {
      const quick = node("div","","ac-quick");
      for (const q of t.suggestions) { const b=node("button",q); b.type="button"; b.dataset.acQuery=q; quick.append(b); }
      turn.append(quick);
    }
    return turn;
  }
  function redraw() {
    log.replaceChildren(initial); initial.hidden = !!turns.length;
    turns.forEach(drawTurn); byId("new").hidden = !turns.length;
    displayMaterials(turns.at(-1));
  }
  function save() {
    try { sessionStorage.setItem(store,JSON.stringify({revision,turns:turns.filter(t=>t.mode!=="pending").slice(-10)})); } catch {}
  }
  function historyPayload(prior) {
    return prior.slice(-3).flatMap(t => [
      {role:"user",text:t.q},
      {role:"assistant",text:[t.lead,...t.sections.map(s=>s.text),...t.sources.slice(0,2).map(s=>s.title)].join(" ").slice(0,1200)}
    ]);
  }
  function marketResults(q, prior) {
    if (!markets) return [];
    const quote = s => s.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
    const normalized = text => text.normalize("NFKC").toLowerCase().trim();
    const named = text => {
      const found=markets.items.filter(m=>m.names.some(value=>{
      const name=normalized(value);
      if (/^[a-z0-9 .-]+$/i.test(name)) return new RegExp("(^|[^a-z0-9])"+quote(name)+"($|[^a-z0-9])","i").test(text);
      if (name==="印度" && text.includes("印度尼西亚")) return text.replaceAll("印度尼西亚","").includes("印度");
      return text.includes(name);
      }));
      const outsideHK=text.replace(/中国香港(?:特别行政区)?|hong kong(?: sar)?\s*,?\s*china/ig,"");
      if (found.some(m=>m.id==="market-hk") && !/中国|mainland|\bchina\b/i.test(outsideHK))
        return found.filter(m=>m.id!=="market-cn");
      return found;
    };
    const message=normalized(q);
    const matches = (pattern,text=message) => new RegExp(pattern,"i").test(text);
    if (matches(markets.otherPattern)) return [];
    const picked=named(message);
    if (matches(markets.outsidePattern) && matches(markets.formatsPattern)
        && !matches(markets.historicalPattern+"|名单|list of|新增") && !matches(markets.metricPattern)
        && picked.every(m=>m.id==="market-cn")) return [markets.overseasFormats];
    const forQuestion = matched => matched.slice(0,5).map(m => {
      const historical=matches(markets.historicalPattern)||/名单|新增|披露|市场来源|范围来源|market source|listed|included|added|disclosure/i.test(message);
      const paragraphs=matches(markets.historicalPattern)?[m.report,m.paragraphs[0]]:[m.paragraphs[0]];
      if (matches(markets.contactPattern)) paragraphs.push(m.contact);
      if (historical && !paragraphs.includes(m.report)) paragraphs.push(m.report);
      if (matches(markets.detailsPattern)) paragraphs.push(m.landmark);
      paragraphs.push(m.paragraphs[1]);
      return {...m,paragraphs,...(historical?{evidence:markets.reportPdf}:{})};
    });
    if (picked.length && (matches(markets.intentPattern) || message.replace(/[ ?？!！。]/g,"").length<=18)) return forQuestion(picked);
    if (matches(markets.overviewPattern) && !matches(markets.metricPattern)) return matches(markets.detailsPattern) ? markets.details : [markets.overview];
    if (!picked.length && prior.length && matches(markets.followupPattern) && matches(markets.intentPattern)) return forQuestion(named(normalized(prior.at(-1).q)));
    return [];
  }
  function editorialResults(q,prior) {
    if (!editorialRules) return [];
    const normal=s=>s.normalize("NFKC").toLowerCase().trim();
    const find=text=>records.filter(r=>r.kind==="editorial" && r.aliases.some(alias=>{
      const a=normal(alias);
      if (!/^[\x00-\x7f]+$/.test(a)) return text.includes(a);
      const escaped=a.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
      return new RegExp("(^|[^a-z0-9])"+escaped+"($|[^a-z0-9])").test(text);
    }));
    const message=normal(q),test=rule=>new RegExp(editorialRules[rule],"i").test(message);
    let found=find(message);
    const previous=normal(prior.at(-1)?.q || "");
    const subject=[...prior].reverse().map(t=>normal(t.q)).find(s=>!new RegExp(editorialRules.yearOnly,"i").test(s)) || "";
    const yearFollow=test("yearOnly") && (new RegExp(editorialRules.historyIntent+"|"+editorialRules.historyEvent,"i").test(subject) || /分众|focus media/.test(message));
    const years=[...new Set(Array.from(message.matchAll(/(?:^|[^0-9])((?:19|20)\d{2})(?!\d)/g),m=>Number(m[1])))];
    if (!test("reportRequest") && !(test("currentMeasure") && test("measure")) && !found.some(r=>r.category==="cases") &&
        (test("historyIntent") || (years.length && test("historyEvent")) || yearFollow)) {
      const timeline=records.filter(r=>r.category==="history" && r.kind==="editorial");
      const dated=years.flatMap(y=>timeline.filter(r=>r.year===y));
      found=dated.length?dated:timeline.filter(r=>r.id===(years.length?"v2-history-missing":"v2-history-overview"));
    } else if (!found.length && prior.length && test("follow")) found=find(previous);
    return found.filter(r=>!(r.id==="v2-product-geo" && test("finance")) &&
      !(r.category==="products" && !["v2-product-geo","v2-product-smart-buying"].includes(r.id) && coverageQuestion(q)))
      .slice(0,4).map(r=>{
        const chosen=["metric","film","rates"].filter(k=>r.blocks[k] && test(k));
        return {id:r.id,title:r.title,kind:r.kind,href:r.href,snippet:chosen.length ? chosen.map(k=>r.blocks[k]).join(" ") : r.blocks.summary,origins:r.origins};
      });
  }
  function companyFigures(q,market) {
    if (/历史|往年|去年|前年|historical|last year|previous year|哪些|which (?:cities|countries)/i.test(q) ||
       (q.match(/(?:19|20)\d{2}/g)||[]).some(y=>y!=="2026") ||
       market.some(r=>r.id!=="market-cn" && r.id!=="market-overview")) return [];
    const combined=new RegExp(editorialRules.combinedCoverage,"i").test(q) && new RegExp(editorialRules.measure,"i").test(q);
    if (!combined && /电梯电视|电梯海报|elevator (?:tv|television|posters?)|poster frames?/i.test(q)) return [];
    const audience=/人群|受众|覆盖人数|多少人|人口|audience|(?:how many|reach).{0,14}(?:people|consumers?)/i.test(q);
    const sizeText=q.replace(/城市主流人群|城市人群|urban (?:consumers|audiences|people)/ig,"");
    const network=combined || /城市|设备|点位|影院|影厅|媒体规模|终端|network size|cities|locations?|displays?|units?|screens?|cinemas?|auditoriums?/i.test(sizeText);
    if (!(audience||network) || (!combined && !/多少|多大|几家|几个|几亿|几座|规模|数量|覆盖|总数|reach|how many|size|number of|coverage/i.test(q)))
      return [];
    return records.filter(r=>r.id===(audience?"network-audience":"network-scale") ||
      (network && r.id==="network-scale")).map(r=>({id:r.id,title:r.title,kind:r.kind,href:r.href,snippet:r.paragraphs[0]}));
  }
  async function getSources(q, prior, signal) {
    const market=marketResults(q,prior);
    const figures=companyFigures(q,market);
    const marketOffer=market.length && !figures.length && new RegExp(markets.formatsPattern,"i").test(q);
    const editorial=marketOffer?[]:editorialResults(q,prior);
    if (editorial.length) {
      const origins=editorial.flatMap(r=>r.origins.slice(0,2).map(o=>({...o,kind:"source"})));
      return {sources:combine(editorial,origins),articles:editorial,subject:q,localTitleOnly:false};
    }
    if (figures.length) return {sources:figures,articles:[],subject:q,localTitleOnly:false};
    if (market.length) {
      const sources=combine([],market.map(m=>({id:m.id,href:m.href,title:m.title,kind:m.kind,snippet:m.paragraphs.slice(0,2).join(en ? " " : "")})));
      const evidence=market.find(m=>m.evidence)?.evidence;
      if (evidence) sources.push({href:evidence,title:tr("2026 年半年度报告 · 第 9 页","2026 interim report · p. 9 (Chinese)"),kind:"report"});
      return {sources,articles:[],subject:q,market,localTitleOnly:false};
    }
    const follow = isReference(q);
    const prev = follow ? [...prior].reverse().find(t=>!isReference(t.q)) : null;
    const subject = prev?.q || q;
    const ref = prev?.sources.find(s=>/^[mt]-[a-z0-9-]+$/.test(s.id))?.id || "";
    const preferred=articleIntent(subject);
    const articles = articleMatches(subject,preferred);
    if (!window.FocusMediaLibrary) return {sources:articles, articles, subject, localTitleOnly:true};
    let found;
    try {
      found = await window.FocusMediaLibrary.lookup(q.slice(0,500), {lang,base:libraryBase,signal,limit:4,previous:prev?.q.slice(0,500)||"",ref,
        kind:/广告片|(?:watch|show me|see).*(?:video|commercial|film)/i.test(subject) ? "video" : ""});
    } catch (error) { if (signal.aborted) throw error; found={items:[],localTitleOnly:true}; }
    setMode(found.localTitleOnly ? "static" : "server");
    const archival = found.items.map(archiveSource);
    if (ref && archival.some(s=>s.id===ref))
      return {sources:archival.filter(s=>s.id===ref),articles:[],subject,localTitleOnly:!!found.localTitleOnly};
    if (coverageQuestion(subject))
      return {sources:articles.filter(s=>preferred.includes(s.id)),articles,subject,localTitleOnly:!!found.localTitleOnly};
    const wanted = terms(subject);
    const weight = s => wanted.reduce((n,w)=>n+(s.title.toLowerCase().includes(w)?Math.min(6,w.length):0),0);
    const articleFirst = articles.length && (!archival.length || (!ref && (preferred.length || weight(articles[0]) > weight(archival[0]))));
    if (preferred.length>1 && !ref)
      return {sources:articles.filter(s=>preferred.includes(s.id)),articles,subject,localTitleOnly:!!found.localTitleOnly};
    return {sources:articleFirst ? combine(articles,archival) : combine(archival,articles),
      articles, subject, localTitleOnly:!!found.localTitleOnly};
  }
  function modelCitations(links, found) {
    return links.flatMap(s=>{
      const href = ownPage(s.href);
      if (!href) return [];
      const matching=found.find(item=>sourceKey(item.href)===sourceKey(href));
      return [{...matching,href,cited:true,title:s.label || matching?.title || tr("原文","Source"),kind:matching?.kind || "source"}];
    });
  }
  async function modelAnswer(q, prior, articles, signal) {
    const response = await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json",Accept:"application/json"},
      body:JSON.stringify({message:q,lang,history:historyPayload(prior),
        context:{topic:prior.at(-1)?.topic || "",hits:articles.map(s=>s.id).slice(0,3)}}),signal});
    const data = await response.json().catch(()=>({}));
    if (!response.ok || !data.lead || !Array.isArray(data.links)) {
      const err = new Error("model"); err.status=response.status;
      err.retry=Math.min(86400,Math.max(0,Number(data.retryAfter || response.headers.get("Retry-After"))||0)); throw err;
    }
    return data;
  }
  function modelFailure(error) {
    const retry = error.retry ? tr(" 请在 "+error.retry+" 秒后重试。"," Try again in "+error.retry+" seconds.") : "";
    if (error.status === 429) return tr("模型当前繁忙。","The model is busy.")+retry;
    if (error.status === 504 || error.name === "TimeoutError") return tr("模型回答超时。","The model timed out.");
    return tr("模型暂时未能回答。","The model could not answer this time.");
  }
  function presentSearch(t, result, error) {
    t.mode = "search"; t.sources = result.sources; t.subject = result.subject;
    const best = t.sources[0];
    if (result.market?.length) {
      const first=result.market[0];
      t.marketId=first.id; t.lead=first.paragraphs.join(en ? " " : "");
      t.sections=result.market.slice(1).map(m=>({title:m.title,text:m.paragraphs.join(en ? " " : "")}));
      t.note=(error ? modelFailure(error)+" " : "")+tr("全球媒体网络 · 官网原文","Global media network · Published source");
      t.topic=first.title.slice(0,120);
      return;
    }
    t.lead = best ? (best.snippet || best.title)
      : tr("官网资料中未找到与这个问题匹配的原文。可以试试品牌名、产品名或文件标题。",
           "No matching publication was found. Try a brand, product or document title.");
    if (t.sources.length>1 && t.sources.every(s=>s.kind==="report")) {
      t.lead=t.sources.map(s=>s.snippet).join(en ? " " : "");
    }
    const retrieval = result.localTitleOnly
      ? tr("站内正文与资料目录检索","Site text and catalog search")
      : tr("官网原文检索","Published source search");
    t.note = (error ? modelFailure(error)+" " : "")+retrieval;
    const cited = t.sources.find(s=>/^[mt]-[a-z0-9-]+$/.test(s.id));
    t.topic = cited ? cited.title.slice(0,100)+" ["+cited.id+"]" : "";
  }
  async function ask(value) {
    const q = value.trim().slice(0,700);
    if (!q || request) return;
    const prior = turns.slice(), controller = new AbortController(); request = controller;
    const t = {q,mode:"pending",lead:tr("正在查阅官网资料…","Searching the published materials…"),
      sources:[],sections:[],suggestions:[],subject:q};
    turns.push(t); turns = turns.slice(-10); input.value = ""; byId("send").disabled = true;
    const url = new URL(location.href); url.searchParams.set("q",q); url.hash="";
    history.replaceState({acChat:true},"",url); selectTab("chat"); redraw(); log.scrollTop=log.scrollHeight;
    try {
      const result = await getSources(q,prior,controller.signal);
      if (controller.signal.aborted) return;
      presentSearch(t,result);
      if (endpoint) {
        t.mode="pending"; t.note=provider+tr(" 正在根据官网资料整理回答…"," is preparing an answer from published sources…");
        redraw();
        try {
          const timeout = AbortSignal.timeout(localGPT ? 190000 : 16000);
          const answer = await modelAnswer(q,prior,result.articles,AbortSignal.any([controller.signal,timeout]));
          if (controller.signal.aborted) return;
          const cited = modelCitations(answer.links,result.sources);
          if (!cited.length) throw new Error("No source");
          Object.assign(t,{mode:"model",lead:answer.lead,sections:answer.sections || [],
            sources:combine(cited,result.sources),suggestions:answer.suggestions || [],note:provider,
            topic:typeof answer.context?.topic === "string" ? answer.context.topic.slice(0,170) : ""});
        } catch (error) { if (!controller.signal.aborted) presentSearch(t,result,error); }
      }
    } catch (error) {
      if (!controller.signal.aborted) presentSearch(t,{sources:[],subject:q,localTitleOnly:true},endpoint ? error : undefined);
    } finally {
      if (request===controller) {
        request=undefined; byId("send").disabled=false; save(); redraw();
        const recent = log.lastElementChild;
        if (recent) log.scrollTop = Math.max(0,log.scrollTop + recent.getBoundingClientRect().top - log.getBoundingClientRect().top - 10);
      }
    }
  }
  function closeSource() {
    if (!reader.open) return;
    if (history.state?.acSource) history.back();
    else reader.close();
  }
  async function readSource(s, trigger) {
    const path=ownPage(s.href); if (!path) return;
    const number=++openReader; sourceTrigger=trigger;
    byId("reader-title").textContent=s.title; byId("original").href=path;
    const area=byId("reader-text"), metaText=kindLabel(s);
    area.replaceChildren(node("p",metaText));
    if (s.snippet) area.append(node("p",s.snippet));
    if (!reader.open) {
      reader.showModal(); byId("back").focus();
      history.pushState({acSource:path},"",location.href);
    }
    const url=new URL(path,location.href);
    if (url.pathname.startsWith("/ask-focusmedia/weixin/files/")) return;
    try {
      const response=await fetch(url,{headers:{Accept:"text/html"}});
      if (!response.ok || !response.headers.get("Content-Type")?.includes("text/html")) return;
      const doc=new DOMParser().parseFromString(await response.text(),"text/html");
      if (!reader.open || number!==openReader) return;
      if (/^\/(?:en\/)?v2\/$/.test(url.pathname.slice(webRoot.length))) {
        const headline=doc.querySelector(".v-headline h1")?.getAttribute("aria-label");
        if (headline) area.replaceChildren(node("p",metaText),...headline.split("\n").map(s=>node("p",s)));
        return;
      }
      if (url.pathname.endsWith("/ask-focusmedia/weixin/v2/history/")) {
        const event=doc.getElementById(url.hash.slice(1))?.closest(".ht-event");
        if (event) {
          const text=Array.from(event.querySelectorAll(".ht-date time,.ht-copy>h2,.ht-copy>p,.ht-proof-row blockquote"),el=>el.textContent.trim()).filter(Boolean);
          area.replaceChildren(node("p",metaText),...text.map(v=>node("p",v)));
        }
        return;
      }
      const code=url.searchParams.get("market");
      if (url.pathname.endsWith("/ask-focusmedia/weixin/v2/network/") && !code) {
        area.replaceChildren(node("p",metaText),...markets.overview.paragraphs.map(v=>node("p",v))); return;
      }
      const body=code && /^[a-z]{2}$/.test(code) ? doc.getElementById("market-"+code) : doc.querySelector(".pr-detail, .cw-detail, .lib-item, main article");
      if (!body) return;
      const pageID="p"+Number(url.searchParams.get("page"));
      const selectedPage=url.searchParams.has("page") ? doc.getElementById(pageID) : null;
      const contents=[];
      if (selectedPage) {
        const section=selectedPage.matches("section,details") ? selectedPage : selectedPage.closest("section,details");
        const text=section?.innerText || selectedPage.textContent;
        if (text.trim()) contents.push(text.trim().slice(0,3500));
      } else {
        for (const p of body.querySelectorAll("figcaption,h2,h3,p,li, address")) {
          if (p.closest("nav,form,dialog,details.lib-paths,.breadcrumb,.lib-meta") || (p.closest("aside") && !p.closest(".cw-metric"))) continue;
          const text=p.textContent.trim();
          if (text && !contents.includes(text)) contents.push(text.slice(0,1600));
          if (contents.length>=20) break;
        }
      }
      if (contents.length) {
        const unique=new Set([...(s.kind==="editorial" && s.snippet?[s.snippet]:[]),...contents]);
        area.replaceChildren(node("p",metaText),...Array.from(unique,v=>node("p",v)));
      }
    } catch { /* The excerpt and original link remain available. */ }
  }
  byId("back").addEventListener("click",()=>{returnToChat=true; closeSource();});
  reader.addEventListener("cancel",e=>{e.preventDefault(); closeSource();});
  reader.addEventListener("close",()=>{
    openReader++;
    if (returnToChat) { selectTab("chat"); input.focus({preventScroll:true}); }
    else sourceTrigger?.focus({preventScroll:true});
    returnToChat=false;
  });
  window.addEventListener("popstate",()=>{if (reader.open && !history.state?.acSource) reader.close();});
  byId("show-sources").addEventListener("click",e=>{
    e.preventDefault(); selectTab("material"); const section=byId("sources");
    section.focus({preventScroll:true}); section.scrollIntoView({block:"center"});
  });
  root.addEventListener("click",e=>{
    const source=e.target.closest("[data-ac-source]");
    if (source && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
      const s=sourceByURL.get(source.dataset.acSource);
      if (s) { e.preventDefault(); readSource(s,source); }
      return;
    }
    const tab=e.target.closest("[data-ac-tab]"); if (tab) { selectTab(tab.dataset.acTab); return; }
    const b=e.target.closest("[data-ac-query]"); if (b) ask(b.dataset.acQuery);
  });
  root.querySelector(".ac-mobile-tabs").addEventListener("keydown",e=>{
    if (["ArrowLeft","ArrowRight","Home","End"].includes(e.key)) {
      e.preventDefault(); selectTab(e.key==="Home" ? "chat" : e.key==="End" ? "material" : activeTab==="chat" ? "material" : "chat",true);
    }
  });
  byId("form").addEventListener("submit",e=>{e.preventDefault(); ask(input.value);});
  input.addEventListener("keydown",e=>{if (e.key==="Enter" && !e.shiftKey && !e.isComposing && e.keyCode!==229) {
    e.preventDefault(); byId("form").requestSubmit();
  }});
  byId("new").addEventListener("click",()=>{
    request?.abort(); request=undefined; byId("send").disabled=false;
    turns=[]; sourceByURL.clear(); save(); input.value="";
    history.replaceState({acChat:true},"",location.pathname); redraw(); selectTab("chat"); input.focus();
  });
  setMode("static"); selectTab("chat");
  const query=new URL(location.href).searchParams.get("q")?.trim().slice(0,700);
  try {
    const data=JSON.parse(sessionStorage.getItem(store) || "{}"), saved=data.turns;
    if (data.revision===revision && Array.isArray(saved) && saved.length && saved.at(-1).q===query) turns=saved;
  } catch {}
  redraw();
  if (query && !turns.length) ask(query);
});
