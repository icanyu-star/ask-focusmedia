"use strict";
(() => {
  const loaded = new Map();
  let sequence = 0;
  function el(tag, value) {
    const node = document.createElement(tag);
    if (value) node.textContent = value;
    return node;
  }
  function recordURL(base, id, page) {
    const url = new URL('item/' + encodeURIComponent(id) + '/index.html', base);
    if (page) { url.searchParams.set('page', page); url.hash = 'p' + page; }
    return url.href;
  }
  async function titleLookup(manifest, q, kind, offset, limit, ref) {
    if (!loaded.has(manifest.href)) {
      loaded.set(manifest.href, fetch(manifest).then(r => {
        if (!r.ok) throw new Error('No catalog');
        return r.json();
      }).catch(e => { loaded.delete(manifest.href); throw e; }));
    }
    const rows = await loaded.get(manifest.href);
    if (ref) {
      const record=rows.find(r=>r.id===ref && (!kind || r.kind===kind));
      return {total:record?1:0,items:record && !offset ? [{...record,snippet:record.summary}]:[],localTitleOnly:true};
    }
    const chunks=q.normalize('NFKC').toLowerCase().match(/[\p{Script=Han}]+|[\p{L}\p{N}]+/gu)||[];
    const terms=[...new Set(chunks.flatMap(t=>/^\p{Script=Han}+$/u.test(t) && t.length>1
      ? [t,...Array.from({length:t.length-1},(_,i)=>t.slice(i,i+2))] : [t]))];
    const normalized = s => (s || '').normalize('NFKC').toLowerCase();
    const hits = rows.filter(r => !kind || r.kind === kind).map(r => {
      const title = normalized(r.title), description = normalized([r.summary,r.category,...(r.paths||[])].join(' '));
      const rank = terms.reduce((sum,t)=>sum + (title.includes(t) ? 12 : description.includes(t) ? 2 : 0),0);
      return {r,rank};
    }).filter(x=>x.rank>0).sort((a,b)=>b.rank-a.rank);
    return {total:hits.length, items:hits.slice(offset,offset+limit).map(({r})=>({...r,snippet:r.summary})), localTitleOnly:true};
  }
  async function lookup(q, {lang,kind,offset=0,limit=12,base,signal,previous="",ref=""}) {
    const manifest=document.documentElement.lang==='en' ? new URL('../../library/catalog.json',base) : new URL('catalog.json',base);
    return titleLookup(manifest,previous || q,kind,offset,limit,ref);
  }
  // Keep this narrow matcher in sync with serve_chat.followup_terms. An
  // explicitly named new subject should always run its own search.
  function isFollowup(message) {
    const q=message.normalize('NFKC').toLowerCase().trim()
      .replace(/^[ .?!,，。？！]+|[ .?!,，。？！]+$/g,'').replace(/^(?:(?:请问一下|请问|那么|那)[，, ]*)+/,'');
    const subject='(?:(?:它|这部片子|这支广告片|这段视频|该片|这份政策|该政策|这份文件|这份资料|这个)(?:的|是|有)?)?';
    const questions=[
      '(?:有?多长(?:时间)?|(?:时长|片长)(?:是|有)?(?:多久|多少|多长)(?:秒)?|多少秒)(?:呢|的|吗)?',
      '(?:(?:哪天|哪一天|何时|哪年|什么时候|什么时间)(?:起)?(?:生效|发布|更新)(?:的|了)?|(?:生效|发布|更新)(?:日期|时间)(?:是)?(?:哪天|什么时候|哪一天)?)(?:呢|吗)?',
      '(?:多少(?:个|家|块|座)?|有多少(?:个|家|块|座)?|数量是多少)(?:呢|吗)?',
      '(?:能下载吗|可以下载吗|在哪里下载|来源是什么|原文在哪里)'
    ];
    return questions.some(pattern=>new RegExp('^'+subject+pattern+'$','u').test(q))
      || /^(?:how long (?:is|was) (?:it|this|the video|the ad|the commercial|this video)|(?:what is|what's) (?:its|the video's|the ad's) (?:length|duration))$/.test(q)
      || /^(?:when (?:did|does|will) (?:it|this|the policy|this policy|the document) (?:take effect|become effective)|when was (?:it|this policy|the policy) (?:published|updated|effective)|what is (?:its|the) effective date)$/.test(q)
      || /^how many(?: (?:locations|cities|screens|auditoriums|people))?(?: (?:does it (?:cover|have|reach)|are there))?$/.test(q)
      || /^(?:where can i (?:download|read|find)|can i download) (?:it|the original|the document)$/.test(q);
  }
  async function enhance(turn,q,detail) {
    const path=document.body.dataset.library;
    if (!path) return;
    const base=new URL(path,location.href), lang=document.documentElement.lang==='en'?'en':'zh';
    const scope=detail?.context, prior=detail?.previousQueries||[];
    const followup=isFollowup(q);
    const previous=followup ? [...prior].reverse().find(value=>!isFollowup(value)) || '' : '';
    const cited=turn.previousElementSibling?.querySelector('nav a[href*="/ask-focusmedia/weixin/library/item/"], .lib-hits a')?.href || '';
    const citedId=cited.match(/\/library\/item\/([mt]-[a-z0-9-]+)\//)?.[1] || '';
    const ref=followup ? ((scope?.section==='library' && scope.article) || citedId) : '';
    const kind=/广告片|(?:watch|show me|see).*(?:commercial|video|film)/i.test(previous || q) ? 'video' : '';
    const id=++sequence;
    turn.dataset.libraryRequest=String(id);
    let result;
    try { result=await lookup(q.slice(0,300),{lang,base,kind,previous,ref,limit:3}); } catch { return; }
    if (!turn.isConnected || turn.dataset.libraryRequest!==String(id) || !result.items.length) return;
    const box=el('details'); box.className='lib-hits'; box.open=!detail?.hits?.length;
    const title=lang==='en'?'Sources in the library':'资料库中的相关原文';
    box.append(el('summary',title+' ('+result.items.length+')'));
    const list=el('ul');
    for (const r of result.items) {
      const row=el('li'), a=el('a',r.title+(r.page?(lang==='en'?' · p. ':' · 第 ')+r.page+(lang==='en'?'':' 页'):''));
      a.href=recordURL(base,r.id,r.page); row.append(a);
      if(r.snippet) row.append(el('p',r.snippet.slice(0,260)));
      list.append(row);
    }
    box.append(list);turn.append(box);
  }
  window.FocusMediaLibrary={lookup,recordURL,enhance};
})();
