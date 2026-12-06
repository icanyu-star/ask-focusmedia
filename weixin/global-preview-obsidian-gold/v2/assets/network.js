(() => {
  'use strict';
  const en=document.documentElement.lang.toLowerCase().startsWith('en');
  const t=(zh,eng)=>en?eng:zh;
  const $=(sel,root=document)=>root.querySelector(sel);
  const all=(sel,root=document)=>Array.from(root.querySelectorAll(sel));
  const nationalMap=$('#national-map');
  if(nationalMap) {
    const revealMap=()=>{if(location.hash==='#national-map')nationalMap.open=true;};
    revealMap();window.addEventListener('hashchange',revealMap);
  }
  function updateUrl(params, push=false) {
    const url=new URL(location.href);
    for(const [key,value] of Object.entries(params)){if(value)url.searchParams.set(key,value);else url.searchParams.delete(key);}
    if(url.href!==location.href)history[push?'pushState':'replaceState']({},'',url);
  }
  const catalogue=$('#net-data');
  if(catalogue) {
    const markets=JSON.parse(catalogue.textContent);
    const byId=new Map(markets.map(x=>[x.id,x]));
    const sphere=$('[data-group-globe]');
    const marketLinks=new Map(all('.net-options [data-market-link]').map(a=>[a.dataset.marketLink,a]));
    const assetBase=new URL('.', $('[data-active-image]').src);
    const search=$('#net-search'),regionSelect=$('#net-region-filter');
    let selected=markets[0],city='',view='map';
    const fold=s=>s.toLocaleLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
    function setView(mode){
      view=mode==='list'?'list':'map';
      all('[data-net-view]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.netView===view)));
      sphere.hidden=view!=='map';$('.net-list-screen').hidden=view!=='list';
    }
    function filter(){
      const text=fold(search.value.trim());
      const filtered=markets.filter(m=>(!regionSelect.value||m.region===regionSelect.value)&&fold([...m.names,m.city,...m.contacts.map(c=>c.name+' '+c.city)].join(' ')).includes(text));
      const matches=new Set(filtered.map(m=>m.id));
      all('.net-options [data-market-link]').forEach(a=>a.hidden=!matches.has(a.dataset.marketLink));
      $('#net-zero').hidden=!!filtered.length;
      const reset=$('#net-reset');
      if (reset) {
        const profile=matches.has(selected.id) ? selected : filtered.length===1 ? filtered[0] : null;
        $('.net-profile-pane').hidden=!profile;
        all('[data-profile]').forEach(node=>{
          node.hidden=node.dataset.profile!==profile?.id;
          if (!node.hidden) {
            all('[data-city-key]',node).forEach(contact=>{
              contact.hidden=profile.id===selected.id && Boolean(city) && contact.dataset.cityKey!==city;
            });
          }
        });
        all('.net-options [data-market-link]').forEach(link=>{
          if (link.dataset.marketLink===profile?.id) link.setAttribute('aria-current','true');
          else link.removeAttribute('aria-current');
        });
        reset.hidden=!text && !regionSelect.value;
        $('#net-group-help').hidden=filtered.length>0;
        $('#net-choose-match').hidden=!filtered.length || !!profile;
      }
    }
    function choose(id,cityKey='',save=false,focusGlobe=false){
      const m=byId.get(id)||markets[0],changed=m.id!==selected.id;
      selected=m;
      city=m.contacts.some(c=>c.key===cityKey)?cityKey:'';
      all('[data-net-region]').forEach(b=>b.setAttribute('aria-pressed',String(m.region===b.dataset.netRegion)));
      all('[data-feature],[data-market-link]').forEach(a=>{const active=m.id===(a.dataset.feature||a.dataset.marketLink);if(active)a.setAttribute('aria-current','true');else a.removeAttribute('aria-current');});
      all('.net-list-screen [data-market-link]').forEach(a=>a.hidden=byId.get(a.dataset.marketLink).region!==m.region);
      all('[data-profile]').forEach(a=>a.hidden=a.dataset.profile!==m.id);
      all('[data-city]').forEach(a=>a.setAttribute('aria-current',String(a.dataset.city===city)));
      all('[data-city-key]').forEach(a=>a.hidden=Boolean(city)&&a.dataset.cityKey!==city);
      $('[data-active-image]').src=new URL(m.image,assetBase).href;
      $('[data-active-link]').href=marketLinks.get(m.id).href;
      $('[data-active-title]').textContent=m.label;
      $('[data-active-status]').hidden=!m.developing;
      if(changed){
        const rail=$('.net-featured'), card=$('[data-feature="'+m.id+'"]',rail);
        const target=card.getBoundingClientRect(), bounds=rail.getBoundingClientRect();
        if(target.left<bounds.left-1||target.right>bounds.right+1){
          rail.scrollTo({left:rail.scrollLeft+target.left-bounds.left,behavior:'instant'});
        }
      }
      if(save||focusGlobe){
        sphere.dataset.pendingMarket=m.id;
        sphere.dataset.pendingCity=cityKey;
        sphere.dispatchEvent(new CustomEvent('gg-market',{detail:{market:m.id,city:cityKey}}));
      }
      filter();
      if(save) updateUrl({market:m.id,city},true);
    }
    all('[data-net-region]').forEach(b=>b.onclick=()=>{const m=markets.find(m=>m.region===b.dataset.netRegion);if(m){regionSelect.value='';choose(m.id,'',true);}});
    all('[data-net-view]').forEach(b=>b.onclick=()=>setView(b.dataset.netView));
    all('[data-copy-market]').forEach(button=>button.onclick=async()=>{
      const url=new URL(location.pathname,location.origin);
      url.searchParams.set('market',button.dataset.copyMarket);
      if(city&&button.dataset.copyMarket===selected.id)url.searchParams.set('city',city);
      url.hash='market-details';
      const holder=button.parentElement, status=$('[role="status"]',holder), fallback=$('input',holder);
      try{
        await navigator.clipboard.writeText(url.href);
        fallback.hidden=true;status.textContent=t('链接已复制。','Link copied.');
      }catch{
        fallback.hidden=false;fallback.value=url.href;fallback.focus();fallback.select();
        status.textContent=t('链接已选中，可使用系统复制。','Link selected. Use your device’s copy command.');
      }
    });
    all('[data-rail]').forEach(b=>b.onclick=()=>{
      const rail=$('.net-featured');rail.scrollBy({left:Number(b.dataset.rail)*rail.clientWidth*.82,behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'instant':'smooth'});
    });
    search.oninput=filter;regionSelect.onchange=filter;
    $('#net-reset')?.addEventListener('click',()=>{
      search.value='';regionSelect.value='';filter();search.focus();
    });
    function init(){const params=new URLSearchParams(location.search);
      let id=params.get('market')||location.hash.replace(/^#market-/,'');
      const explicit=byId.has(id);
      if(!explicit)id=markets[0].id;
      choose(id,params.get('city')||'',false,explicit);setView(params.get('view')||view);updateUrl({});}
    window.addEventListener('popstate',init);init();
    if(location.hash==='#market-details')requestAnimationFrame(()=>$('#market-details').scrollIntoView());
  }

})();
