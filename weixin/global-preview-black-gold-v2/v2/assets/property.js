(() => {
  'use strict';
  const root=document.querySelector('.pp-page');
  if(!root)return;
  const en=document.documentElement.lang.toLowerCase().startsWith('en');
  const t=(zh,eng)=>en?eng:zh;
  const q=(s,n=root)=>n.querySelector(s), all=(s,n=root)=>Array.from(n.querySelectorAll(s));
  const motion=window.matchMedia('(prefers-reduced-motion: reduce)');

  function setupGallery(section){
    const windowEl=q('[data-pp-window]',section), track=q('.pp-track',section), group=q('.pp-set',section);
    const copy=group.cloneNode(true);
    copy.setAttribute('aria-hidden','true');
    track.append(copy);
    const control=q('[data-pp-play]',section);
    let paused=motion.matches,visible=false,hovered=false,frame=0,last=0,position=0;
    function cycle(){return copy.offsetLeft-group.offsetLeft;}
    function setX(value){
      const width=cycle();if(!width)return;
      position=((value%width)+width)%width;
      windowEl.scrollLeft=position;
    }
    function tick(now){
      if(last){const elapsed=Math.min(now-last,65);setX(position+elapsed*.019);}
      last=now;frame=requestAnimationFrame(tick);
    }
    function sync(){
      control.textContent=paused?t('播放','Play'):t('暂停','Pause');
      control.setAttribute('aria-pressed',String(paused));
      const run=!paused&&!hovered&&visible&&!section.hidden&&!document.hidden;
      if(run&&!frame){position=windowEl.scrollLeft;last=0;frame=requestAnimationFrame(tick);}
      if(!run&&frame){cancelAnimationFrame(frame);frame=0;last=0;}
    }
    function step(direction){
      paused=true;sync();
      const width=group.children[1].offsetLeft-group.children[0].offsetLeft;
      if(!width)return;
      const n=windowEl.scrollLeft/width;
      setX((direction>0?Math.floor(n+.04)+1:Math.ceil(n-.04)-1)*width);
    }
    control.onclick=()=>{paused=!paused;sync();};
    q('[data-pp-back]',section).onclick=()=>step(-1);
    q('[data-pp-next]',section).onclick=()=>step(1);
    windowEl.addEventListener('pointerenter',e=>{if(e.pointerType==='mouse'){hovered=true;sync();}});
    windowEl.addEventListener('pointerleave',()=>{hovered=false;sync();});
    windowEl.addEventListener('pointerdown',()=>{paused=true;sync();});
    windowEl.addEventListener('wheel',e=>{if(Math.abs(e.deltaX)>Math.abs(e.deltaY)){paused=true;sync();}},{passive:true});
    windowEl.addEventListener('keydown',e=>{
      if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();step(e.key==='ArrowRight'?1:-1);}
      if(e.key===' '){e.preventDefault();paused=!paused;sync();}
    });
    motion.addEventListener('change',()=>{paused=motion.matches;sync();});
    document.addEventListener('visibilitychange',sync);
    if('IntersectionObserver' in window){
      new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;sync();}).observe(section);
    }else{visible=true;}
    sync();
    return sync;
  }
  const galleries=all('[data-pp-gallery]').map(section=>({section,sync:setupGallery(section)}));
  const market=q('#prop-market'),city=q('#prop-city'),form=q('#property-form'),draft=q('#prop-draft'),output=q('#prop-output');
  const contacts=JSON.parse(document.querySelector('#pp-contacts').textContent);
  const leads={
    mainland:t('在写字楼和住宅里，电梯屏既能传递品牌信息，也能让身边的事被看见。','Elevator screens bring brand messages and information about everyday life into offices and residential buildings.'),
    overseas:t('从商务区写字楼到社区公寓，和当地团队洽谈电梯智能屏合作。','Choose your market to find the team that looks after new installations, building information and support for existing screens.')
  };
  function recipient(){
    const selected=contacts[market.value];
    if(!selected)return {entry:{},local:[],market:""};
    const local=selected.contacts.filter(c=>c.website||c.email||c.phones?.length);
    const match=local.find(c=>c.key==='osaka'&&/大阪|osaka|おおさか/i.test(city?.value||''));
    return {entry:match||local[0]||contacts.cn.contacts[0],local,market:selected.name};
  }
  function showRecipient(){
    const {entry,local,market:name}=recipient(), phone=entry.phones?.[0]||'';
    const place=entry.city?name+' · '+entry.city:name;
    q('[data-pp-recipient]').textContent=!name?'Choose a market to find your local team':local.length?t(place+'业务团队',place+' business team'):t('集团业务团队 · '+name,'Group business team · '+name);
    const sites=q('[data-pp-sites]');
    sites.replaceChildren();
    for(const contact of local){
      if(!contact.website)continue;
      const link=document.createElement('a');
      const label=contact.city?name+' · '+contact.city:name;
      link.textContent=t(label+'官网',label+' website')+' ↗';
      link.href=contact.website;
      link.target='_blank';
      link.rel='noopener noreferrer';
      sites.append(link);
    }
    sites.hidden=!sites.childElementCount;
    const mail=q('[data-pp-email]'),tel=q('[data-pp-phone]');
    mail.hidden=!entry.email;
    mail.textContent=entry.email||'';
    if(entry.email)mail.href='mailto:'+entry.email;else mail.removeAttribute('href');
    tel.hidden=!phone;
    tel.textContent=phone;
    if(phone)tel.href='tel:'+phone.replace(/[^+0-9]/g,'');else tel.removeAttribute('href');
  }
  function setRegion(region,write=false){
    const outside=region==='overseas',key=outside?'overseas':'mainland';
    if(!outside)market.value='cn';else if(market.value==='cn' || !market.value)market.value=en?'':'hk';
    all('[data-pp-region]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.ppRegion===key)));
    galleries.forEach(({section,sync})=>{section.hidden=section.dataset.ppGallery!==key;sync();});
    all('[data-pp-devices]').forEach(section=>section.hidden=section.dataset.ppDevices!==key);
    all('[data-pp-story]').forEach(section=>section.hidden=section.dataset.ppStory!==market.value);
    q('.pp-hero-image').src='/ask-focusmedia/weixin/global-preview-black-gold-v2/v2/assets/'+(outside?'property-home-tokyo.webp':'brand-architecture.webp');
    q('[data-pp-lead]').textContent=leads[key];
    const localLink=q('[data-pp-local-link]');
    if(localLink){
      const directory=new URL(localLink.dataset.directory || localLink.href);
      localLink.dataset.directory=directory.href;
      localLink.href=market.value?new URL(market.value+'/#local-team',directory).href:directory.href;
      localLink.textContent=market.value?'View local team ↗':'View market directory ↗';
    }
    if(write){const url=new URL(location.href);url.searchParams.set('region',key);
      if(market.value)url.searchParams.set('market',market.value);else url.searchParams.delete('market');
      if(url.href!==location.href)history.pushState({},'',url);}
    if(draft)draft.hidden=true;
    showRecipient();
  }
  all('[data-pp-region]').forEach(b=>b.onclick=()=>setRegion(b.dataset.ppRegion,true));
  market.onchange=()=>setRegion(market.value==='cn'?'mainland':'overseas',true);
  if(city)city.oninput=()=>{city.setCustomValidity('');showRecipient();};
  function restore(){const query=new URLSearchParams(location.search),id=query.get('market');
    const hasMarket=Object.hasOwn(contacts,id);
    const region=query.get('region');
    const fallback=region==='overseas'||region==='mainland'?region:root.dataset.defaultRegion;
    market.value=hasMarket?id:(fallback==='mainland'?'cn':(en?'':'hk'));
    setRegion(hasMarket?(id==='cn'?'mainland':'overseas'):fallback);}
  window.addEventListener('popstate',restore);restore();

})();
