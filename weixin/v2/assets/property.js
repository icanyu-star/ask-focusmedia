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
  const market=q('#prop-market');
  const contacts=JSON.parse(document.querySelector('#pp-contacts').textContent);
  const leads={
    mainland:t('让写字楼、住宅与商业空间里的每一次相遇，都成为品牌与人的连接。','Connect residents, office workers and visitors with brands in the buildings they use every day.'),
    overseas:t('从商务区写字楼到社区公寓，和当地团队洽谈电梯智能屏合作。','Work with the local team on elevator smart screens in office buildings and residential apartments.')
  };
  function recipient(){
    const selected=contacts[market.value],local=selected.contacts.filter(contact=>Boolean(contact.email));
    const group=contacts.cn.contacts[0];
    const match=local[0];
    return {entry:match||local[0]||group,local:Boolean(local.length),market:selected.name};
  }
  function showRecipient(){
    const {entry,local,market:name}=recipient(), phone=entry.phones?.[0]||'';
    const place=entry.city?name+' · '+entry.city:name;
    q('[data-pp-recipient]').textContent=local?t(place+'业务团队',place+' business team'):t('集团业务团队 · '+name,'Group business team · '+name);
    const mail=q('[data-pp-email]'), tel=q('[data-pp-phone]');
    mail.textContent=entry.email;mail.href='mailto:'+entry.email;
    tel.hidden=!phone;tel.textContent=phone;tel.href='tel:'+phone.replace(/[^+0-9]/g,'');
  }
  function setRegion(region,write=false){
    const outside=region==='overseas',key=outside?'overseas':'mainland';
    if(!outside)market.value='cn';else if(market.value==='cn')market.value='hk';
    all('[data-pp-region]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.ppRegion===key)));
    galleries.forEach(({section,sync})=>{section.hidden=section.dataset.ppGallery!==key;sync();});
    q('.pp-hero-image').src='/ask-focusmedia/weixin/v2/assets/'+(outside?'property-home-tokyo.webp':'brand-architecture.webp');
    q('[data-pp-lead]').textContent=leads[key];
    if(write){const url=new URL(location.href);url.searchParams.set('region',key);url.searchParams.set('market',market.value);
      if(url.href!==location.href)history.pushState({},'',url);}
    const lang=document.querySelector('[data-language]');if(lang){const u=new URL(lang.href);u.search=location.search;u.hash=location.hash;lang.href=u;}
    showRecipient();
  }
  all('[data-pp-region]').forEach(b=>b.onclick=()=>setRegion(b.dataset.ppRegion,true));
  market.onchange=()=>setRegion(market.value==='cn'?'mainland':'overseas',true);
  function restore(){const query=new URLSearchParams(location.search),id=query.get('market');
    const hasMarket=Object.hasOwn(contacts,id);market.value=hasMarket?id:'cn';
    setRegion(hasMarket?(id==='cn'?'mainland':'overseas'):query.get('region'));}
  window.addEventListener('popstate',restore);restore();

})();
