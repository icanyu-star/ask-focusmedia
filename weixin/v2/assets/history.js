(() => {
  const root=document.querySelector("[data-history]");
  if(!root) return;
  const tabs=Array.from(root.querySelectorAll(".ht-tab"));
  const events=Array.from(root.querySelectorAll(".ht-event"));
  const decades=Array.from(root.querySelectorAll(".ht-decade"));
  const rail=root.querySelector(".ht-rail");
  const travel=root.querySelector(".ht-travel");
  const previous=travel.querySelector('[data-step="-1"]');
  const next=travel.querySelector('[data-step="1"]');
  const alternate=document.querySelector("[data-language]");
  const fineHover=window.matchMedia("(hover:hover) and (pointer:fine)");
  if(!tabs.length || tabs.length!==events.length) return;

  root.classList.add("is-interactive");
  rail.setAttribute("role","tablist");
  tabs.forEach((tab,i)=>{
    tab.setAttribute("role","tab");
    tab.setAttribute("aria-controls",events[i].id);
    events[i].setAttribute("role","tabpanel");
    events[i].setAttribute("aria-labelledby",tab.id);
  });
  travel.hidden=false;
  let chosen=0;
  let shown=-1;
  function fromHash(){
    const match=/^#year-(\d{4})$/.exec(location.hash);
    return match ? events.indexOf(document.getElementById("year-"+match[1])?.closest(".ht-event")) : -1;
  }
  function display(index){
    if(shown===index) return;
    shown=index;
    const decade=tabs[index].dataset.decade;
    tabs.forEach((tab,i)=>{
      tab.hidden=tab.dataset.decade!==decade;
      tab.tabIndex=i===index?0:-1;
      tab.setAttribute("aria-selected",String(i===index));
      events[i].hidden=i!==index;
    });
    decades.forEach(link=>{
      if(link.dataset.decade===decade) link.setAttribute("aria-current","true");
      else link.removeAttribute("aria-current");
    });
    previous.disabled=index===0;
    next.disabled=index===tabs.length-1;
  }
  function commit(index,userAction,replace=false){
    chosen=Math.max(0,Math.min(tabs.length-1,index));
    display(chosen);
    const fragment="#"+events[chosen].id;
    if(alternate) alternate.hash=!userAction && fromHash()===chosen ? location.hash : fragment;
    if(userAction && location.hash!==fragment){
      history[replace?"replaceState":"pushState"](null,"",fragment);
    }
  }
  function restore(){commit(Math.max(0,fromHash()),false);}
  tabs.forEach((tab,index)=>{
    tab.addEventListener("pointerenter",()=>{if(fineHover.matches)display(index);});
    tab.addEventListener("focus",()=>display(index));
    tab.addEventListener("click",e=>{e.preventDefault();commit(index,true);});
    tab.addEventListener("keydown",e=>{
      let target=index;
      if(e.key==="ArrowRight" || e.key==="ArrowDown") target++;
      else if(e.key==="ArrowLeft" || e.key==="ArrowUp") target--;
      else if(e.key==="Home") target=0;
      else if(e.key==="End") target=tabs.length-1;
      else if(e.key===" "){e.preventDefault();commit(index,true);return;}
      else return;
      e.preventDefault();commit(target,true,true);tabs[chosen].focus({preventScroll:true});
    });
  });
  rail.addEventListener("pointerleave",()=>{if(fineHover.matches) display(chosen);});
  decades.forEach(link=>link.addEventListener("click",e=>{
    e.preventDefault();commit(tabs.findIndex(tab=>tab.dataset.decade===link.dataset.decade),true);
  }));
  previous.addEventListener("click",()=>commit(shown-1,true));
  next.addEventListener("click",()=>commit(shown+1,true));
  window.addEventListener("hashchange",restore);
  window.addEventListener("popstate",restore);
  restore();
})();
