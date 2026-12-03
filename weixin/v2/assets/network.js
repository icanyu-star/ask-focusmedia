(() => {
  'use strict';
  const en=document.documentElement.lang.toLowerCase().startsWith('en');
  const t=(zh,eng)=>en?eng:zh;
  const $=(sel,root=document)=>root.querySelector(sel);
  const all=(sel,root=document)=>Array.from(root.querySelectorAll(sel));
  function updateUrl(params, push=false) {
    const url=new URL(location.href);
    for(const [key,value] of Object.entries(params)){if(value)url.searchParams.set(key,value);else url.searchParams.delete(key);}
    if(url.href!==location.href)history[push?'pushState':'replaceState']({},'',url);
    const language=$('[data-language]');
    if(language){const mirrored=new URL(language.href);mirrored.search=url.search;mirrored.hash=url.hash;language.href=mirrored.href;}
  }
  const catalogue=$('#net-data');
  if(catalogue) {
    const markets=JSON.parse(catalogue.textContent);
    const byId=new Map(markets.map(x=>[x.id,x]));
    const orientations={asia:[96,25],pacific:[142,-19],america:[-65,-8],north:[-95,36],europe:[16,42]};
    const regionName={asia:t('亚洲','Asia'),pacific:t('大洋洲','Oceania'),america:t('南美洲','South America'),north:t('北美洲','North America'),europe:t('欧洲','Europe')};
    const positions=$('.net-markers'),sphere=$('.net-sphere'),earth=$('#net-earth');
    const search=$('#net-search'),regionSelect=$('#net-region-filter');
    let selected=markets[0],city='',view='map';
    const fold=s=>s.toLocaleLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
    function drawMap(){
      const focusedMarker=positions.contains(document.activeElement)?document.activeElement.dataset.marker:'';
      const orient=orientations[selected.region], rad=Math.PI/180;
      earth.src='/ask-focusmedia/weixin/v2/assets/market-globe-'+selected.region+'.webp';earth.alt=t(regionName[selected.region]+'方向的地球地貌图','Earth relief centred on '+regionName[selected.region]);positions.replaceChildren();
      markets.forEach(m=>{
        const p=m.lat*rad,d=(m.lon-orient[0])*rad,c=orient[1]*rad;
        const z=Math.sin(p)*Math.sin(c)+Math.cos(p)*Math.cos(c)*Math.cos(d);
        if(z<.07)return;
        const x=Math.cos(p)*Math.sin(d),y=Math.cos(c)*Math.sin(p)-Math.sin(c)*Math.cos(p)*Math.cos(d);
        const dot=document.createElement('button');dot.type='button';dot.className='net-dot';dot.dataset.marker=m.id;
        dot.style.left=(50+48.7*x)+'%';dot.style.top=(50-48.7*y)+'%';
        dot.setAttribute('aria-label',m.label);dot.setAttribute('aria-pressed',String(m.id===selected.id));dot.title=m.label;
        const label=document.createElement('span');label.textContent=m.label;dot.append(label);
        dot.onclick=()=>choose(m.id,'',true);positions.append(dot);
      });
      if(focusedMarker)positions.querySelector('[data-marker="'+focusedMarker+'"]')?.focus({preventScroll:true});
    }
    function setView(mode){
      view=mode==='list'?'list':'map';
      all('[data-net-view]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.netView===view)));
      sphere.hidden=view!=='map';$('.net-map-note').hidden=view!=='map';$('.net-list-screen').hidden=view!=='list';
    }
    function filter(){
      const text=fold(search.value.trim());
      const filtered=markets.filter(m=>(!regionSelect.value||m.region===regionSelect.value)&&fold([...m.names,m.city,...m.contacts.map(c=>c.name+' '+c.city)].join(' ')).includes(text));
      const matches=new Set(filtered.map(m=>m.id));
      all('.net-options [data-market-link]').forEach(a=>a.hidden=!matches.has(a.dataset.marketLink));
      $('#net-zero').hidden=!!filtered.length;
    }
    function choose(id,cityKey='',save=false){
      const m=byId.get(id)||markets[0],changed=m.id!==selected.id;
      selected=m;
      city=m.contacts.some(c=>c.key===cityKey)?cityKey:'';
      all('[data-net-region]').forEach(b=>b.setAttribute('aria-pressed',String(m.region===b.dataset.netRegion)));
      all('[data-feature],[data-market-link]').forEach(a=>{const active=m.id===(a.dataset.feature||a.dataset.marketLink);if(active)a.setAttribute('aria-current','true');else a.removeAttribute('aria-current');});
      all('.net-list-screen [data-market-link]').forEach(a=>a.hidden=byId.get(a.dataset.marketLink).region!==m.region);
      all('[data-profile]').forEach(a=>a.hidden=a.dataset.profile!==m.id);
      all('[data-city]').forEach(a=>a.setAttribute('aria-current',String(a.dataset.city===city)));
      all('[data-city-key]').forEach(a=>a.hidden=Boolean(city)&&a.dataset.cityKey!==city);
      $('[data-active-image]').src='/ask-focusmedia/weixin/v2/assets/'+m.image;
      $('[data-active-title]').textContent=m.id==='hk'?t('香港','Hong Kong'):m.label;
      if(changed){
        const rail=$('.net-featured'), card=$('[data-feature="'+m.id+'"]',rail);
        const target=card.getBoundingClientRect(), bounds=rail.getBoundingClientRect();
        if(target.left<bounds.left-1||target.right>bounds.right+1){
          rail.scrollTo({left:rail.scrollLeft+target.left-bounds.left,behavior:'instant'});
        }
      }
      drawMap();filter();
      if(save) updateUrl({market:m.id,city},true);
    }
    function jump(id,ci=''){
      if(regionSelect.value&&byId.get(id)?.region!==regionSelect.value)regionSelect.value='';
      choose(id,ci,true);
    }
    all('[data-net-region]').forEach(b=>b.onclick=()=>{const m=markets.find(m=>m.region===b.dataset.netRegion);if(m){regionSelect.value='';choose(m.id,'',true);}});
    all('[data-net-view]').forEach(b=>b.onclick=()=>setView(b.dataset.netView));
    all('[data-market-link],[data-feature]').forEach(a=>a.addEventListener('click',ev=>{
      if(ev.metaKey||ev.ctrlKey||ev.shiftKey||ev.altKey||ev.button!==0)return;
      ev.preventDefault();const id=a.dataset.marketLink||a.dataset.feature;
      jump(id);
    }));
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
    all('[data-city]').forEach(a=>a.onclick=ev=>{ev.preventDefault();jump('jp',a.dataset.city);});
    all('[data-rail]').forEach(b=>b.onclick=()=>{
      const rail=$('.net-featured');rail.scrollBy({left:Number(b.dataset.rail)*rail.clientWidth*.82,behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'instant':'smooth'});
    });
    search.oninput=filter;regionSelect.onchange=filter;
    function init(){const params=new URLSearchParams(location.search);
      let id=params.get('market')||location.hash.replace(/^#market-/,'');
      if(!byId.has(id))id='cn';
      choose(id,params.get('city')||'');setView(params.get('view')||view);updateUrl({});}
    window.addEventListener('popstate',init);init();
    if(location.hash==='#market-details')requestAnimationFrame(()=>$('#market-details').scrollIntoView());
  }

})();
