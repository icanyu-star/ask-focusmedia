(() => {
  const collection=document.querySelector('[data-wx-catalog]');
  const en=document.documentElement.lang==='en';
  if (collection) {
    const input=collection.querySelector('input');
    const list=collection.querySelector('ul');
    const status=collection.querySelector('[role=status]');
    const more=collection.querySelector('button'); let limit=32;
    fetch(collection.dataset.wxCatalog).then(r=>r.json()).then(rows=>{
      function draw(){
        const terms=input.value.trim().toLocaleLowerCase().split(/\s+/);
        const hits=rows.filter(row=>terms.every(t=>(row.title+' '+row.summary+' '+row.category).toLocaleLowerCase().includes(t)));
        list.replaceChildren();
        for(const row of hits.slice(0,limit)){
          const item=document.createElement('li'),a=document.createElement('a'),meta=document.createElement('small');
          a.textContent=row.title;a.href='item/'+row.id+'/';meta.textContent=row.category;item.append(a,meta);list.append(item);
        }
        status.textContent=en?hits.length+' items':hits.length+' 项资料';more.hidden=hits.length<=limit;
      }
      input.addEventListener('input',()=>{limit=32;draw();});more.onclick=()=>{limit+=48;draw();};
      input.value=new URL(location.href).searchParams.get('find')||'';draw();
    }).catch(()=>status.textContent=en?'Please refresh to reload the catalog.':'请刷新以重新加载资料目录。');
  }
  const source=document.querySelector('[data-wx-pages]');
  if(source){
    fetch(source.dataset.wxPages).then(r=>r.json()).then(data=>{
      for (const section of source.querySelectorAll('[data-page]')){
        const n=Number(section.dataset.page);
        const populate=()=>{const p=section.querySelector('pre');if(!p.textContent)p.textContent=data.pages[n-1] || (en?'This page has no extracted text.':'本页无可提取文字。');};
        section.addEventListener('toggle',()=>{if(section.open)populate();});
        if(n===1 || location.hash==='#p'+n || new URL(location.href).searchParams.get('page')===String(n)){section.open=true;populate();}
      }
      if(location.hash && /^#p\d+$/.test(location.hash))document.getElementById(location.hash.slice(1))?.scrollIntoView();
    }).catch(()=>{source.insertAdjacentText('afterbegin',en?'Page text could not be loaded.':'分页文字暂时无法加载。');});
  }
})();
