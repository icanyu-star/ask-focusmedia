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
  // Both renderers use the same orthographic projection as the market buttons.
  const rad = Math.PI / 180;
  const globeRadius = .476;
  const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
  function earthVector(lon, lat) {
    return [Math.cos(lat) * Math.sin(lon), Math.sin(lat), Math.cos(lat) * Math.cos(lon)];
  }
  function gpuRenderer(canvas, atlas) {
    const gl = canvas.getContext('webgl', {alpha:true, antialias:false, depth:false, stencil:false, premultipliedAlpha:false});
    if (!gl) return null;
    const program = gl.createProgram();
    const shaders = [
      [gl.VERTEX_SHADER, 'attribute vec2 position; varying vec2 screen; void main(){ screen=position; gl_Position=vec4(position,0.,1.); }'],
      [gl.FRAGMENT_SHADER, [
        'precision highp float; varying vec2 screen; uniform vec4 basis; uniform sampler2D atlas; uniform float feather;',
        'void main(){',
        '  vec2 p=screen/0.952; float r=length(p); if(r>=1.) discard;',
        '  float z=sqrt(max(0.,1.-dot(p,p)));',
        '  float front=z*basis.w-p.y*basis.z;',
        '  vec3 world=vec3(p.x*basis.y+front*basis.x,p.y*basis.w+z*basis.z,front*basis.y-p.x*basis.x);',
        '  vec2 uv=vec2(0.5+atan(world.x,world.z)/6.2831853,0.5-asin(clamp(world.y,-1.,1.))/3.14159265);',
        '  vec3 color=texture2D(atlas,uv).rgb;',
        '  float light=dot(vec3(p,z),vec3(-.34,.45,.825));',
        '  color*=.48+.61*max(0.,light);',
        '  color=mix(color,vec3(.32,.70,.94),.60*pow(1.-z,4.));',
        '  gl_FragColor=vec4(color,1.-smoothstep(1.-feather,1.,r));',
        '}'
      ].join('\n')]
    ];
    for (const [type, source] of shaders) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return null;
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, 1,1]), gl.STATIC_DRAW);
    const position = gl.getAttribLocation(program, 'position');
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, atlas);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);
    const basis = gl.getUniformLocation(program, 'basis');
    const feather = gl.getUniformLocation(program, 'feather');
    return (lon, lat, size) => {
      const pixels = Math.min(1200, Math.max(2, Math.round(size * Math.min(2, window.devicePixelRatio || 1))));
      if (canvas.width !== pixels || canvas.height !== pixels) {
        canvas.width = canvas.height = pixels;
        gl.viewport(0, 0, pixels, pixels);
        gl.uniform1f(feather, 2.5 / pixels);
      }
      gl.uniform4f(basis, Math.sin(lon), Math.cos(lon), Math.sin(lat), Math.cos(lat));
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
  }

  // This small software surface also works in browsers with WebGL disabled.
  // While the Earth spins at a constant latitude, only the texture column changes.
  function softwareRenderer(canvas, atlas) {
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const sample = document.createElement('canvas');
    sample.width = 1024;
    sample.height = 512;
    const source = sample.getContext('2d');
    source.drawImage(atlas, 0, 0, sample.width, sample.height);
    const texture = new Uint32Array(source.getImageData(0, 0, sample.width, sample.height).data.buffer);
    let cachedLatitude, image, pixels, columns, rows, surface;
    return (lon, lat, size) => {
      const n = Math.max(64, Math.min(360, Math.round(size)));
      if (!image || n !== image.width) {
        canvas.width = canvas.height = n;
        image = ctx.createImageData(n, n);
        pixels = new Uint32Array(image.data.buffer);
        surface = [];
        for (let y=0; y<n; y++) for (let x=0; x<n; x++) {
          const sx=((x+.5)/n-.5)/globeRadius, sy=(.5-(y+.5)/n)/globeRadius;
          const z=1-sx*sx-sy*sy;
          if (z>0) surface.push([y*n+x, sx, sy, Math.sqrt(z)]);
        }
        columns = new Uint16Array(surface.length);
        rows = new Uint32Array(surface.length);
        cachedLatitude = null;
      }
      if (cachedLatitude !== lat) {
        const sine=Math.sin(lat), cosine=Math.cos(lat);
        for (let i=0; i<surface.length; i++) {
          const [,x,y,z]=surface[i];
          columns[i]=Math.floor((.5+Math.atan2(x,z*cosine-y*sine)/(2*Math.PI))*1024);
          rows[i]=1024*clamp(Math.floor((.5-Math.asin(clamp(y*cosine+z*sine,-1,1))/Math.PI)*512),0,511);
        }
        cachedLatitude=lat;
      }
      const offset=Math.round(lon*1024/(2*Math.PI));
      for (let i=0; i<surface.length; i++) pixels[surface[i][0]]=texture[rows[i]+((columns[i]+offset)&1023)];
      ctx.putImageData(image,0,0);
    };
  }

  function createGlobe(host, markets, onSelect) {
    let canvas = $('#net-surface',host);
    const poster = $('#net-earth',host);
    const markerLayer = $('.net-markers',host);
    const controls = $('.net-map-tools');
    const spin = $('[data-globe-spin]',controls);
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const texture = new Image();
    let lon = markets[0].lon*rad, lat = markets[0].lat*rad;
    let activeId = '', drawSurface, flight, pointer, visible=true, mapView=true;
    let frame=0, previousTime=0, holdUntil=0, rendererReady=false;
    let spinEnabled=!reduced.matches, size=0;
    const markers=markets.map(market=>{
      const dot=document.createElement('button'), label=document.createElement('span');
      dot.className='net-dot'; dot.type='button'; dot.dataset.marker=market.id;
      dot.setAttribute('aria-label',market.label); dot.title=market.label;
      label.textContent=market.label; dot.append(label);
      dot.addEventListener('click',()=>onSelect(market.id));
      markerLayer.append(dot);
      return {id:market.id, position:earthVector(market.lon*rad,market.lat*rad), dot};
    });
    markerLayer.hidden=true;

    function paint() {
      if (!rendererReady || !mapView || !size) return;
      drawSurface(lon,lat,size);
      const sl=Math.sin(lon), cl=Math.cos(lon), st=Math.sin(lat), ct=Math.cos(lat);
      for (const {position:[x,y,z],dot} of markers) {
        const forward=x*sl+z*cl, depth=forward*ct+y*st;
        dot.hidden=depth<.085;
        if (dot.hidden) continue;
        dot.style.left=(50+100*globeRadius*(x*cl-z*sl))+'%';
        dot.style.top=(50-100*globeRadius*(y*ct-forward*st))+'%';
      }
    }
    function requestFrame() {
      if (!frame && rendererReady && visible && mapView && !document.hidden) frame=requestAnimationFrame(tick);
    }
    function tick(now) {
      frame=0;
      if (!visible || !mapView || document.hidden) {previousTime=0;return;}
      const delta=previousTime?Math.min(64,now-previousTime):0;
      previousTime=now;
      if (flight) {
        if (flight.start===null) flight.start=now;
        const progress=Math.min(1,(now-flight.start)/flight.duration);
        const smooth=progress*progress*(3-2*progress);
        const theta=flight.angle*smooth;
        const v=flight.from.map((value,i)=>value*Math.cos(theta)+flight.tangent[i]*Math.sin(theta));
        lon=Math.atan2(v[0],v[2]);
        lat=Math.asin(clamp(v[1],-1,1));
        if (progress===1) {lon=flight.lon;lat=flight.lat;flight=null;holdUntil=now+4300;}
      } else if (!pointer && spinEnabled && now>=holdUntil) {
        lon=(lon+delta*.00010472)%(2*Math.PI); // Six degrees per second.
      }
      paint();
      if (flight || (!pointer && spinEnabled)) requestFrame();
      else previousTime=0;
    }
    function go(market, immediate=false) {
      activeId=market.id;
      for (const marker of markers) marker.dot.setAttribute('aria-pressed',String(marker.id===activeId));
      const targetLon=market.lon*rad, targetLat=market.lat*rad;
      const from=earthVector(lon,lat), to=earthVector(targetLon,targetLat);
      const cosine=clamp(from.reduce((sum,n,i)=>sum+n*to[i],0),-1,1), angle=Math.acos(cosine);
      if (immediate || reduced.matches || angle<.0001 || !rendererReady) {
        flight=null;lon=targetLon;lat=targetLat;
        holdUntil=performance.now()+(immediate?350:4300);
      } else {
        // Spherical interpolation follows the shorter great-circle arc, including across ±180°.
        const tangent=to.map((n,i)=>n-cosine*from[i]);
        const length=Math.hypot(...tangent);
        const direction=length>.000001?tangent.map(n=>n/length):[Math.cos(lon),0,-Math.sin(lon)];
        flight={from,tangent:direction,angle,lon:targetLon,lat:targetLat,start:null,duration:650+680*angle/Math.PI};
      }
      // Scroll and back/forward may select a market while the globe is off screen.
      if (!visible) previousTime=0;
      paint(); requestFrame();
    }
    function spinLabel() {
      spin.textContent=spinEnabled?t('暂停自转','Pause rotation'):t('开启自转','Rotate globe');
      spin.dataset.spinning=String(spinEnabled);
    }
    spin.addEventListener('click',()=>{
      spinEnabled=!spinEnabled;holdUntil=0;spinLabel();requestFrame();
    });
    const respectMotion=()=>{
      spinEnabled=!reduced.matches;
      if (reduced.matches && flight) {lon=flight.lon;lat=flight.lat;flight=null;}
      spinLabel();paint();requestFrame();
    };
    if (reduced.addEventListener) reduced.addEventListener('change',respectMotion);
    else reduced.addListener(respectMotion);
    spinLabel();

    function bindCanvas() {
      canvas.addEventListener('keydown',e=>{
        const step=(e.shiftKey?25:9)*rad;
        const moves={ArrowLeft:[-step,0],ArrowRight:[step,0],ArrowUp:[0,step],ArrowDown:[0,-step]};
        if (!moves[e.key]) return;
        e.preventDefault(); flight=null;
        lon+=moves[e.key][0]; lat=clamp(lat+moves[e.key][1],-Math.PI*.49,Math.PI*.49);
        holdUntil=performance.now()+4300;paint();requestFrame();
      });
      canvas.addEventListener('pointerdown',e=>{
        if (!e.isPrimary || e.button!==0) return;
        flight=null;pointer={id:e.pointerId,x:e.clientX,y:e.clientY};
        canvas.setPointerCapture(e.pointerId);
      });
      canvas.addEventListener('pointermove',e=>{
        if (!pointer || e.pointerId!==pointer.id) return;
        const rate=Math.PI/Math.max(160,size);
        lon-=(e.clientX-pointer.x)*rate;lat=clamp(lat+(e.clientY-pointer.y)*rate,-Math.PI*.49,Math.PI*.49);
        pointer.x=e.clientX;pointer.y=e.clientY;paint();
      });
      const release=e=>{
        if (!pointer || pointer.id!==e.pointerId) return;
        pointer=null;holdUntil=performance.now()+3500;requestFrame();
      };
      for (const event of ['pointerup','pointercancel','lostpointercapture']) canvas.addEventListener(event,release);
    }
    function useSoftware() {
      // A canvas can only provide one kind of rendering context over its lifetime.
      const next=canvas.cloneNode(false); canvas.replaceWith(next); canvas=next;
      drawSurface=softwareRenderer(canvas,texture);
      rendererReady=Boolean(drawSurface);
      host.classList.toggle('software-globe',rendererReady);
      bindCanvas(); ready();
    }
    function ready() {
      poster.hidden=rendererReady; markerLayer.hidden=!rendererReady;
      controls.hidden=!rendererReady || !mapView;canvas.hidden=!rendererReady;
      if (!rendererReady) return;
      measure();requestFrame();
    }
    function measure() {
      size=host.getBoundingClientRect().width;
      paint();
    }
    texture.onload=()=>{
      try {drawSurface=gpuRenderer(canvas,texture);} catch {drawSurface=null;}
      if (!drawSurface) {useSoftware();return;}
      rendererReady=true;
      canvas.addEventListener('webglcontextlost',event=>{event.preventDefault();useSoftware();},{once:true});
      bindCanvas();ready();
    };
    // The rendered poster URL already contains the correct prefix for local and WeChat hosts.
    texture.src=new URL('market-earth-atlas.webp',poster.src).href;
    if (window.ResizeObserver) new ResizeObserver(measure).observe(host);
    else window.addEventListener('resize',measure);
    if (window.IntersectionObserver) new IntersectionObserver(entries=>{
      visible=entries[0].isIntersecting;
      previousTime=0;
      if (visible) {measure();requestFrame();}
    },{rootMargin:'40px'}).observe(host);
    document.addEventListener('visibilitychange',()=>{previousTime=0;requestFrame();});
    return {
      go,
      show(value) {mapView=value;controls.hidden=!value||!rendererReady;if(value){measure();requestFrame();}}
    };
  }

  const catalogue=$('#net-data');
  if(catalogue) {
    const markets=JSON.parse(catalogue.textContent);
    const byId=new Map(markets.map(x=>[x.id,x]));
    const sphere=$('.net-sphere');
    const globe=createGlobe(sphere,markets,id=>choose(id,'',true));
    const assetBase=new URL('.', $('[data-active-image]').src);
    let initialSelection=true;
    const search=$('#net-search'),regionSelect=$('#net-region-filter');
    let selected=markets[0],city='',view='map';
    const fold=s=>s.toLocaleLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
    function setView(mode){
      view=mode==='list'?'list':'map';
      all('[data-net-view]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.netView===view)));
      sphere.hidden=view!=='map';globe.show(view==='map');$('.net-list-screen').hidden=view!=='list';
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
      $('[data-active-image]').src=new URL(m.image,assetBase).href;
      $('[data-active-title]').textContent=m.id==='hk'?t('香港','Hong Kong'):m.label;
      if(changed){
        const rail=$('.net-featured'), card=$('[data-feature="'+m.id+'"]',rail);
        const target=card.getBoundingClientRect(), bounds=rail.getBoundingClientRect();
        if(target.left<bounds.left-1||target.right>bounds.right+1){
          rail.scrollTo({left:rail.scrollLeft+target.left-bounds.left,behavior:'instant'});
        }
      }
      globe.go(m,initialSelection);initialSelection=false;filter();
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
      if (a.closest('.net-list-screen')) setView('map');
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
      if(!byId.has(id))id=markets[0].id;
      choose(id,params.get('city')||'');setView(params.get('view')||view);updateUrl({});}
    window.addEventListener('popstate',init);init();
    if(location.hash==='#market-details')requestAnimationFrame(()=>$('#market-details').scrollIntoView());
  }

})();
