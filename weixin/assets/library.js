"use strict";
(() => {
  const wrap=document.querySelector('.lib-browser');
  const params=new URLSearchParams(location.search);
  const pageNumber=params.get('page');
  if (/^[1-9]\d*$/.test(pageNumber || '')) {
    const section=document.getElementById('p'+pageNumber);
    if(section) {section.open=true; requestAnimationFrame(()=>section.scrollIntoView());}
    const original=document.getElementById('lib-open-file');
    if(original && new URL(original.href).pathname.toLowerCase().endsWith('.pdf')) original.hash='page='+pageNumber;
  }
  if(!wrap) return;
  const input=wrap.querySelector('#lib-query'), region=wrap.querySelector('.lib-results');
  const original=region.innerHTML, lang=wrap.dataset.lang, en=lang==='en', base=new URL(wrap.dataset.base,location.href);
  let controller;
  function node(tag,value){ const e=document.createElement(tag); if(value)e.textContent=value;return e; }
  const types=en?{text:'Website article',document:'Document',image:'Image',video:'Video',attachment:'File'}:{text:'网页原文',document:'报告与文档',image:'图片',video:'视频',attachment:'其他附件'};
  function changeQuery(query,start,push=true) {
    const url=new URL(location.href);
    if(query) url.searchParams.set('find',query); else url.searchParams.delete('find');
    if(start) url.searchParams.set('start',String(start)); else url.searchParams.delete('start');
    url.searchParams.delete('q');url.hash='';
    if(push) history.pushState(null,'',url);
    show(query,start);
  }
  async function show(query,start) {
    controller?.abort(); const current=new AbortController(); controller=current;
    input.value=query; region.removeAttribute('aria-busy');
    for (const tab of wrap.querySelectorAll('.lib-tabs a')) {
      const dest=new URL(tab.href); if(query)dest.searchParams.set('find',query);else dest.searchParams.delete('find');tab.href=dest.href;
    }
    if(!query) {region.innerHTML=original;return;}
    region.setAttribute('aria-busy','true');region.textContent=en?'Searching…':'正在搜索…';
    try{
      const result=await window.FocusMediaLibrary.lookup(query,{lang,kind:wrap.dataset.kind==='all'?'':wrap.dataset.kind,base,offset:start,limit:24,signal:current.signal});
      if(current!==controller)return;
      region.replaceChildren(); const summary=node('p',en?result.total+' matching sources':result.total+' 条匹配资料');summary.className='lib-count';
      if(result.localTitleOnly)summary.append(document.createTextNode(en?' · Titles and descriptions':' · 标题与简介'));
      region.append(summary);const ul=node('ul');ul.className='lib-rows';
      for(const item of result.items){
        const li=node('li');li.className='lib-row';const label=node('small',[types[item.kind],item.page?(en?'p. '+item.page:'第 '+item.page+' 页'):''].filter(Boolean).join(' · '));
        label.className='lib-meta';const title=node('a',item.title);title.href=window.FocusMediaLibrary.recordURL(base,item.id,item.page);
        li.append(label,node('br'),title,node('p',item.snippet||''));ul.append(li);
      }
      region.append(ul);const nav=node('nav');nav.className='lib-pager';
      for(const [label,n] of [[en?'Previous':'上一页',start-24],[en?'Next':'下一页',start+24]]){
        if(n<0||n>=result.total)continue;const button=node('button',label);button.type='button';
        button.onclick=()=>{changeQuery(query,n);wrap.scrollIntoView();};nav.append(button);
      }
      if(nav.children.length)region.append(nav);
    }catch(err){if(err.name!=='AbortError'&&current===controller) region.textContent=en?'Search is unavailable. Browse a collection above.':'暂时无法搜索，请点击上方分类浏览。';}
    finally{if(current===controller)region.removeAttribute('aria-busy');}
  }
  function fromURL(){
    const p=new URLSearchParams(location.search);const number=Number.parseInt(p.get('start')||'0',10);
    show((p.get('find')||'').trim().slice(0,300),Number.isFinite(number)?Math.max(0,number):0);
  }
  wrap.querySelector('form.lib-search').addEventListener('submit',e=>{e.preventDefault();changeQuery(input.value.trim(),0);});
  window.addEventListener('popstate',fromURL);fromURL();
})();
