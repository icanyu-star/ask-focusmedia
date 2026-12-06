(() => {
  'use strict';
  const TAU = 2 * Math.PI;
  const RAD = Math.PI / 180;
  const MIN_ZOOM = .72, MAX_ZOOM = 8;
  const TILT_LIMIT = Math.PI / 2 - .008;
  const clamp = (n, low, high) => Math.min(high, Math.max(low, n));
  const wrap = n => ((n + Math.PI) % TAU + TAU) % TAU - Math.PI;
  const vector = (lon, lat) => [Math.cos(lat) * Math.sin(lon), Math.sin(lat), Math.cos(lat) * Math.cos(lon)];

  // Apparent subsolar latitude/longitude. NOAA fractional year, declination
  // and equation of time; UTC determines solar noon around the entire world.
  function sunlight(date) {
    const year = date.getUTCFullYear();
    const start = Date.UTC(year, 0, 1), end = Date.UTC(year + 1, 0, 1);
    const hour = date.getUTCHours() + date.getUTCMinutes() / 60;
    const day = Math.floor((date.getTime() - start) / 86400000);
    const gamma = TAU * (day + (hour - 12) / 24) / ((end - start) / 86400000);
    const equation = 229.18 * (.000075 + .001868*Math.cos(gamma) - .032077*Math.sin(gamma)
      - .014615*Math.cos(2*gamma) - .040849*Math.sin(2*gamma));
    const declination = .006918 - .399912*Math.cos(gamma) + .070257*Math.sin(gamma)
      - .006758*Math.cos(2*gamma) + .000907*Math.sin(2*gamma)
      - .002697*Math.cos(3*gamma) + .00148*Math.sin(3*gamma);
    return vector((180 - 15 * hour - equation / 4) * RAD, declination);
  }

  function gpuEarth(canvas, atlas, radius) {
    const gl = canvas.getContext('webgl', {alpha:true, antialias:false, depth:false, stencil:false, premultipliedAlpha:false});
    if (!gl) return null;
    const program = gl.createProgram();
    const shaders = [
      [gl.VERTEX_SHADER, 'attribute vec2 vertex; varying vec2 screen; void main(){ screen=vertex; gl_Position=vec4(vertex,0.,1.); }'],
      [gl.FRAGMENT_SHADER, `
        precision highp float;
        varying vec2 screen;
        uniform vec4 camera;
        uniform vec3 sun;
        uniform float scale, feather;
        uniform sampler2D atlas;
        void main() {
          vec2 p = screen / scale;
          float radius = length(p);
          if (radius >= 1.) discard;
          float z = sqrt(1. - radius*radius);
          float front = z*camera.w - p.y*camera.z;
          vec3 world = vec3(p.x*camera.y+front*camera.x, p.y*camera.w+z*camera.z, front*camera.y-p.x*camera.x);
          vec2 uv = vec2(.5+atan(world.x,world.z)/6.28318531,.5-asin(clamp(world.y,-1.,1.))/3.14159265);
          vec3 map = texture2D(atlas,uv).rgb;
          float solar = dot(world,sun);
          float daylight = smoothstep(-.10,.18,solar);
          float rim = pow(1.-z,4.);
          vec3 day = (vec3(.77,.80,.84)+vec3(.09,.06,0.)*map.b)*map.r*(.84+.23*max(0.,solar));
          vec3 night = vec3(.055,.087,.132)+map.r*vec3(.16,.16,.17);
          night += vec3(1.,.72,.38)*pow(max(0.,map.g),.78)*.88;
          vec3 color = mix(night,day,daylight);
          float dusk = 1.-smoothstep(.015,.24,abs(solar));
          color += vec3(.030,.016,.009)*dusk;
          color = mix(color,vec3(.59,.69,.77),rim*(.14+.32*daylight));
          gl_FragColor = vec4(color,1.-smoothstep(1.-feather,1.,radius));
        }`]
    ];
    for (const [kind, code] of shaders) {
      const shader = gl.createShader(kind);
      gl.shaderSource(shader, code); gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return null;
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1,1,-1,-1,1,1,1]), gl.STATIC_DRAW);
    const pos = gl.getAttribLocation(program, 'vertex');
    gl.enableVertexAttribArray(pos); gl.vertexAttribPointer(pos, 2, gl.FLOAT, false, 0, 0);
    const maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    let source = atlas;
    if (atlas.naturalWidth > maxTex) {
      source = document.createElement('canvas');
      source.width = maxTex; source.height = maxTex / 2;
      source.getContext('2d').drawImage(atlas, 0, 0, source.width, source.height);
    }
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL,gl.NONE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, source);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);
    const uniform = key=>gl.getUniformLocation(program,key);
    const camera = uniform('camera'), scale = uniform('scale'), feather = uniform('feather'), solar = uniform('sun');
    return ({lon,lat,zoom},size,ratio,sun) => {
      const n = Math.round(size*ratio);
      if (canvas.width!==n || canvas.height!==n) {
        canvas.width=canvas.height=n; gl.viewport(0,0,n,n);
      }
      gl.uniform3fv(solar,sun);
      gl.uniform4f(camera,Math.sin(lon),Math.cos(lon),Math.sin(lat),Math.cos(lat));
      gl.uniform1f(scale,radius*2*zoom);
      gl.uniform1f(feather,1.25/(radius*n*zoom));
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
    };
  }

  // Some embedded browsers disable WebGL. Cache spherical coordinates in a
  // small canvas and reuse colour tables to preserve the same day/night view.
  function softwareEarth(canvas, atlas, radiusScale) {
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const tw = 2048, th = 1024;
    const sample = document.createElement('canvas');
    sample.width=tw; sample.height=th;
    const src = sample.getContext('2d',{willReadFrequently:true});
    src.drawImage(atlas,0,0,tw,th);
    const earth = src.getImageData(0,0,tw,th).data;
    const sinLon = new Float32Array(tw), cosLon = new Float32Array(tw);
    const sinLat = new Float32Array(th), cosLat = new Float32Array(th);
    for (let c=0;c<tw;c++) {const l=(c/tw-.5)*TAU; sinLon[c]=Math.sin(l); cosLon[c]=Math.cos(l);}
    for (let r=0;r<th;r++) {const p=(.5-r/th)*Math.PI; sinLat[r]=Math.sin(p); cosLat[r]=Math.cos(p);}
    const lamps = Float32Array.from({length:256},(_,v)=>(v/255)**.78*.88);
    let n=0, lastLat, lastZoom, pixels, cols, rows, rims;
    return ({lon,lat,zoom},size,ratio,sun) => {
      const width = Math.max(64,Math.min(520,Math.round(size*ratio)));
      if (width!==n) {
        n=width; canvas.width=canvas.height=n; pixels=ctx.createImageData(n,n);
        cols=new Uint16Array(n*n); rows=new Int16Array(n*n); rims=new Float32Array(n*n); lastLat=null;
      }
      if (lastLat!==lat || lastZoom!==zoom) {
        const s=Math.sin(lat), c=Math.cos(lat), radius=n*radiusScale*zoom;
        for (let y=0;y<n;y++) for (let x=0;x<n;x++) {
          const i=y*n+x, px=(x+.5-n/2)/radius, py=(n/2-y-.5)/radius, r2=px*px+py*py;
          if(r2>=1){rows[i]=-1; pixels.data[i*4+3]=0; continue;}
          const z=Math.sqrt(1-r2);
          cols[i]=Math.floor((.5+Math.atan2(px,z*c-py*s)/TAU)*tw)&(tw-1);
          rows[i]=clamp(Math.floor((.5-Math.asin(clamp(py*c+z*s,-1,1))/Math.PI)*th),0,th-1);
          rims[i]=(1-z)**4; pixels.data[i*4+3]=255*clamp((1-Math.sqrt(r2))*radius,0,1);
        }
        lastLat=lat; lastZoom=zoom;
      }
      const offset=Math.round(lon*tw/TAU), out=pixels.data;
      for (let i=0;i<rows.length;i++){
        const row=rows[i]; if(row<0)continue;
        const col=(cols[i]+offset)&(tw-1), tex=4*(row*tw+col);
        const s=cosLat[row]*(sinLon[col]*sun[0]+cosLon[col]*sun[2])+sinLat[row]*sun[1];
        const t=clamp((s+.10)/.28,0,1), light=t*t*(3-2*t);
        const a=earth[tex], l=lamps[earth[tex+1]], land=earth[tex+2]/255, lit=a*(.84+.23*Math.max(s,0));
        const rim=rims[i]*(.14+.32*light), shadow=1-light, p=4*i;
        out[p]=((14+a*.16+255*l)*shadow+lit*(.77+.09*land)*light)*(1-rim)+150*rim;
        out[p+1]=((22+a*.16+184*l)*shadow+lit*(.80+.06*land)*light)*(1-rim)+176*rim;
        out[p+2]=((34+a*.17+97*l)*shadow+lit*.84*light)*(1-rim)+196*rim;
      }
      ctx.putImageData(pixels,0,0);
    };
  }

  function mount(root) {
    const radiusScale=root.closest('.gl-earth') ? .35 : .439;
    const q=selector=>root.querySelector(selector), frame=q('.gg-frame');
    const select=q('[data-gg-select]'), near=q('[data-gg-near]'), card=q('.gg-card');
    const tip=q('.gg-point-tip'), lights=q('.gg-lights'), ctx=lights.getContext('2d');
    const halo=document.createElement('canvas');
    halo.width=halo.height=48;
    const hctx=halo.getContext('2d'), glow=hctx.createRadialGradient(24,24,1.5,24,24,23);
    glow.addColorStop(0,'rgba(236,169,18,.85)');glow.addColorStop(.24,'rgba(208,148,0,.46)');
    glow.addColorStop(.58,'rgba(199,127,3,.12)');glow.addColorStop(1,'rgba(184,111,0,0)');
    hctx.fillStyle=glow;hctx.fillRect(0,0,48,48);
    const en=root.dataset.lang==='en';
    const t=(zh,english)=>en?english:zh;
    const points=Array.from(select.querySelectorAll('optgroup option')).map(option=>{
      const group=option.parentElement, lon=+option.dataset.lon*RAD,lat=+option.dataset.lat*RAD;
      return {id:option.value,name:option.textContent,nameEn:option.dataset.nameEn,market:group.dataset.market,
              label:group.label,path:group.dataset.path, reference:option.hasAttribute('data-geo-reference'),lon,lat,xyz:vector(lon,lat)};
    });
    const byId=new Map(points.map(p=>[p.id,p]));
    const byMarket=new Map();
    points.forEach(p=>{if(!byMarket.has(p.market))byMarket.set(p.market,[]);byMarket.get(p.market).push(p);});
    const media=matchMedia('(prefers-reduced-motion: reduce)');
    let reduced=media.matches,paused=reduced,active=null,hover=null,screen=[],gesture=null,tween=null;
    let inView=true,request=0,last=0,size=0,ratio=1,drawEarth=null,dirty=true;
    let lastTerrain='',fallback=false,lastSoftwareTime=0,ready=false;
    let sun=[0,0,1], solarMinute=-1, lastCaption='';
    const dayCaption=q('[data-gg-day]'), touchMode=q('.gg-touch-mode');
    function setTouchMode(on) {
      root.classList.toggle('gg-touch-active',on);
      touchMode.setAttribute('aria-pressed',String(on));
      touchMode.textContent=on?t('完成操作','Done rotating'):t('操作地球','Rotate globe');
      q('.gg-mobile-hint').textContent=on?t('单指旋转 · 双指缩放','Drag to rotate · Pinch to zoom'):t('单指翻页 · 双指缩放','Swipe to scroll · Pinch to zoom');
    }
    touchMode.addEventListener('click',()=>setTouchMode(!root.classList.contains('gg-touch-active')));
    function daylightCaption(date) {
      const point = active || hover;
      const xyz = point ? point.xyz : vector(camera.lon,camera.lat);
      const s = xyz[0]*sun[0]+xyz[1]*sun[1]+xyz[2]*sun[2];
      const phase = s>0 ? t('白昼','Day') : s>-.105 ? t('晨昏','Twilight') : t('夜间','Night');
      const location = point ? point.name : t('中央经纬','Globe centre');
      const clock = date.toISOString().slice(11,16)+' UTC';
      const caption=location+' · '+phase+' · '+clock;
      if(caption!==lastCaption){dayCaption.textContent=caption;lastCaption=caption;}
    }
    const home={lon:90*RAD,lat:26*RAD,zoom:1};
    const camera={...home};
    const spin=q('[data-gg-action="spin"]');
    const setPaused=value=>{
      paused=value;
      spin.setAttribute('aria-pressed',String(paused));
      spin.setAttribute('aria-label',paused?t('继续旋转','Resume rotation'):t('暂停旋转','Pause rotation'));
    };
    const projectBasis=()=>{
      const sl=Math.sin(camera.lon),cl=Math.cos(camera.lon),sp=Math.sin(camera.lat),cp=Math.cos(camera.lat);
      const radius=radiusScale*size*camera.zoom;
      return ([x,y,z])=>{
        const front=x*sl+z*cl;
        return {x:size/2+radius*(x*cl-z*sl),y:size/2-radius*(y*cp-front*sp),z:y*sp+front*cp};
      };
    };
    function fly(lon,lat,zoom) {
      setPaused(true);hover=null;
      const end={lon:camera.lon+wrap(lon-camera.lon),lat,zoom:clamp(zoom,MIN_ZOOM,MAX_ZOOM)};
      if(reduced){Object.assign(camera,end);tween=null;}
      else tween={from:{...camera},to:end,elapsed:0,duration:660};
      invalidate();
    }
    function reveal(point,neighbors=[]) {
      active=point; hover=null; select.value=point.id; card.hidden=false;
      q('[data-gg-name]').textContent=point.name;
      const label=q('[data-gg-market]');
      label.textContent=point.reference?t('中国 · 地理参考','China · Geographic reference'):point.label;
      label.hidden=!point.reference&&point.name===point.label;
      q('[data-gg-link]').hidden=point.reference;
      q('[data-gg-link]').setAttribute('href',point.path);
      const adjacent=neighbors.length>1;
      near.parentElement.hidden=!adjacent;
      if(adjacent){
        near.replaceChildren(...neighbors.map(p=>new Option(p.name,p.id)));
        near.value=point.id;
      }
      invalidate();
    }
    function clear(){
      active=null;hover=null;select.value='';card.hidden=true;tip.hidden=true;
      invalidate();
    }
    function selectCity(p,flyTo=true,neighbors=[]) {
      if(!p)return;
      setPaused(true); reveal(p,neighbors);
      if(flyTo)fly(p.lon,p.lat,neighbors.length>1 || p.market==='cn'?Math.max(camera.zoom,5):2.25);
    }
    select.addEventListener('change',()=>{
      if(select.value)selectCity(byId.get(select.value));
      else {clear();fly(home.lon,home.lat,1);setPaused(reduced);}
    });
    near.addEventListener('change',()=>{
      const nearby=Array.from(near.options).map(o=>byId.get(o.value));
      selectCity(byId.get(near.value),true,nearby);
    });
    q('.gg-close').addEventListener('click',()=>{clear();frame.focus({preventScroll:true});});
    const focusMarket=(id,city)=>{
      const cities=byMarket.get(id)||[];
      if(!cities.length){clear();fly(home.lon,home.lat,1);setPaused(reduced);return;}
      const key=String(city||'').toLowerCase();
      const requested=cities.find(p=>p.name.toLowerCase()===key||p.nameEn.toLowerCase()===key);
      selectCity(requested||cities[0]);
    };
    root.addEventListener('gg-market',e=>focusMarket(e.detail.market,e.detail.city));
    if(root.dataset.pendingMarket) focusMarket(root.dataset.pendingMarket,root.dataset.pendingCity);
    function zoomBy(factor){
      const ref=tween?tween.to:camera;
      fly(active?active.lon:ref.lon,active?active.lat:ref.lat,ref.zoom*factor);
    }
    q('[data-gg-action="in"]').onclick=()=>zoomBy(1.55);
    q('[data-gg-action="out"]').onclick=()=>zoomBy(1/1.55);
    spin.onclick=()=>{
      setPaused(!paused);
      if(!paused){clear();fly(camera.lon,camera.lat,1);setPaused(false);}
      invalidate();
    };
    setPaused(paused);

    function hits(x,y,range){
      return screen.map(p=>({p,d:Math.hypot(x-p.x,y-p.y)})).filter(v=>v.d<=range)
        .sort((a,b)=>a.d-b.d).map(v=>v.p.point);
    }
    function coords(event){
      const rect=frame.getBoundingClientRect();
      return [event.clientX-rect.left,event.clientY-rect.top];
    }
    const pointers=new Map();
    // In ordinary browsing, never cancel a one-finger scroll. A two-finger
    // gesture belongs to the globe; capture it before the browser starts a pan.
    const claimPair=e=>{if(e.touches.length===2&&e.cancelable)e.preventDefault();};
    frame.addEventListener('touchstart',claimPair,{passive:false});
    frame.addEventListener('touchmove',claimPair,{passive:false});
    function rotateBy(dx,dy){
      const speed=2.5/(size*camera.zoom);
      camera.lon=wrap(camera.lon-dx*speed);
      camera.lat=clamp(camera.lat+dy*speed,-TILT_LIMIT,TILT_LIMIT);
    }
    function surfaceAt(x,y){
      const radius=radiusScale*size*camera.zoom;
      const px=(x-size/2)/radius, py=(size/2-y)/radius;
      const z2=1-px*px-py*py;
      if(z2<=0)return null;
      const z=Math.sqrt(z2), sin=Math.sin(camera.lat), cos=Math.cos(camera.lat);
      return {lon:camera.lon+Math.atan2(px,z*cos-py*sin),
              lat:Math.asin(clamp(py*cos+z*sin,-1,1))};
    }
    // Keep the patch of ground between the two fingers under their midpoint.
    function placeUnder(anchor,x,y){
      if(!anchor)return;
      const radius=radiusScale*size*camera.zoom;
      const px=(x-size/2)/radius,py=(size/2-y)/radius,z2=1-px*px-py*py;
      if(z2<=0)return;
      const z=Math.sqrt(z2), offset=Math.atan2(py,z);
      const angle=Math.asin(clamp(Math.sin(anchor.lat)/Math.hypot(py,z),-1,1));
      const a=wrap(angle-offset),b=wrap(Math.PI-angle-offset);
      const tilt=Math.abs(a-camera.lat)<=Math.abs(b-camera.lat)?a:b;
      camera.lat=clamp(tilt,-TILT_LIMIT,TILT_LIMIT);
      camera.lon=wrap(anchor.lon-Math.atan2(px,z*Math.cos(camera.lat)-py*Math.sin(camera.lat)));
    }
    function pair(){
      const [a,b]=pointers.values();
      return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,gap:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))};
    }
    frame.addEventListener('pointerdown',e=>{
      if(!size||e.button!==0||pointers.size>=2)return;
      const [x,y]=coords(e);
      pointers.set(e.pointerId,{x,y});
      const passiveSwipe = e.pointerType==='touch' && !root.classList.contains('gg-touch-active') && pointers.size===1;
      if(!passiveSwipe){frame.setPointerCapture(e.pointerId);setPaused(true);tween=null;}
      hover=null;
      if(pointers.size===2){
        const {x:mx,y:my,gap}=pair();
        gesture={pinch:true,gap,zoom:camera.zoom,anchor:surfaceAt(mx,my)};
        clear();
      }else{
        gesture={x,y,tap:true,passiveSwipe};
      }
      invalidate();
    });
    frame.addEventListener('pointermove',e=>{
      if(!pointers.has(e.pointerId)){
        if(e.pointerType==='mouse'&&!active&&!gesture){
          const [x,y]=coords(e);hover=hits(x,y,11)[0]||null;invalidate();
        }
        return;
      }
      const [x,y]=coords(e);
      pointers.set(e.pointerId,{x,y});
      if(gesture?.pinch){
        const {x:mx,y:my,gap}=pair();
        camera.zoom=clamp(gesture.zoom*gap/gesture.gap,MIN_ZOOM,MAX_ZOOM);
        placeUnder(gesture.anchor,mx,my);
      }else{
        if(gesture.tap&&Math.hypot(x-gesture.x,y-gesture.y)<6)return;
        if(gesture.passiveSwipe){
          // Leave a vertical gesture to the scrolling page. A horizontal swipe
          // deliberately rotates the globe; the explicit mode enables free tilt.
          if(Math.abs(y-gesture.y)>=Math.abs(x-gesture.x))return;
          gesture.passiveSwipe=false;
          frame.setPointerCapture(e.pointerId);setPaused(true);tween=null;
        }
        if(gesture.tap){gesture.tap=false;clear();}
        rotateBy(x-gesture.x,y-gesture.y);
        gesture.x=x;gesture.y=y;
      }
      invalidate();
    });
    function lift(e){
      if(!pointers.delete(e.pointerId))return;
      const tap=gesture.tap&&e.type==='pointerup';
      const remaining=pointers.values().next().value;
      // The remaining finger may continue rotating, but cannot trigger a tap.
      gesture=remaining?{...remaining,tap:false}:null;
      if(tap){
        const [x,y]=coords(e), matches=hits(x,y,e.pointerType==='mouse'?13:22);
        if(matches.length)selectCity(matches[0],matches.length>1,matches);
        else clear();
      }
      invalidate();
    }
    for(const kind of ['pointerup','pointercancel','lostpointercapture'])frame.addEventListener(kind,lift);
    frame.addEventListener('pointerleave',()=>{hover=null;invalidate();});
    frame.addEventListener('wheel',e=>{
      // Ordinary page scrolling is preserved until the user focuses the globe.
      if(!size||(!e.ctrlKey&&document.activeElement!==frame))return;
      e.preventDefault();
      if(gesture)return;
      const delta=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?size:1);
      const [x,y]=coords(e),anchor=surfaceAt(x,y);
      setPaused(true);tween=null;
      camera.zoom=clamp(camera.zoom*Math.exp(clamp(-delta*.003,-1,1)),MIN_ZOOM,MAX_ZOOM);
      placeUnder(anchor,x,y);invalidate();
    },{passive:false});
    frame.addEventListener('keydown',e=>{
      const d=.18/camera.zoom;
      if(e.key==='+'||e.key==='=')zoomBy(1.55);
      else if(e.key==='-')zoomBy(1/1.55);
      else if(e.key==='Home'){clear();fly(home.lon,home.lat,1);}
      else if(e.key==='Escape'){clear();setTouchMode(false);}
      else if(e.key===' '){spin.click();}
      else if(e.key.startsWith('Arrow')){
        clear();fly(camera.lon+({ArrowRight:d,ArrowLeft:-d}[e.key]||0),
          clamp(camera.lat+({ArrowUp:d,ArrowDown:-d}[e.key]||0),-TILT_LIMIT,TILT_LIMIT),camera.zoom);
      }else return;
      e.preventDefault();
    });

    function paint(now) {
      if(!size||!ctx||!drawEarth)return;
      const date=new Date(), minute=Math.floor(date.getTime()/60000);
      if(minute!==solarMinute){sun=sunlight(date);solarMinute=minute;}
      daylightCaption(date);
      const key=[camera.lon,camera.lat,camera.zoom,solarMinute].join(',');
      if(lastTerrain!==key && (!fallback||now-lastSoftwareTime>=33||(paused&&!tween))){
        drawEarth(camera,size,ratio,sun);lastTerrain=key;lastSoftwareTime=now;
      }
      const proj=projectBasis();
      ctx.setTransform(ratio,0,0,ratio,0,0);ctx.clearRect(0,0,size,size);
      const focus=active||hover;
      // Keep every front-facing marker in the hit map, including neighbours
      // less than a pixel apart at world scale. Their picker uses real positions.
      screen=points.map(point=>({...proj(point.xyz),point}))
        .filter(p=>p.z>=0&&p.x>=0&&p.y>=0&&p.x<=size&&p.y<=size);
      const drawOrder=screen.slice().sort((a,b)=>Number(a.point===focus)-Number(b.point===focus));
      drawOrder.forEach(p=>{
        const chosen=p.point===focus;
        const close=screen.some(q=>p!==q && Math.hypot(p.x-q.x,p.y-q.y)<7);
        const strength=clamp(p.z*1.7,.55,1),r=chosen?3.1:close?1.3:(size<380?1.65:1.95);
        const bloom=r*(close?2.6:4.3);
        ctx.globalAlpha=strength;ctx.drawImage(halo,p.x-bloom,p.y-bloom,bloom*2,bloom*2);ctx.globalAlpha=1;
        ctx.beginPath();ctx.fillStyle=`rgba(208,148,0,${strength})`;ctx.arc(p.x,p.y,r,0,TAU);ctx.fill();
        if(!close){ctx.beginPath();ctx.fillStyle=`rgba(255,215,121,${strength})`;ctx.arc(p.x,p.y,r*.44,0,TAU);ctx.fill();}
        if(chosen){ctx.strokeStyle='#e9ae28';ctx.lineWidth=.85;ctx.beginPath();ctx.arc(p.x,p.y,r+4.2,0,TAU);ctx.stroke();}
      });
      const named=active||hover, target=named&&screen.find(p=>p.point===named);
      tip.hidden=!target;
      frame.classList.toggle('is-on-point',Boolean(hover));
      if(target){
        tip.textContent=named.name;
        tip.style.left=clamp(target.x,52,size-52)+'px';
        tip.style.top=clamp(target.y,41,size-4)+'px';
      }
      frame.classList.toggle('is-zoomed',camera.zoom>1.14);
      q('[data-gg-action="out"]').disabled=camera.zoom<=MIN_ZOOM+.002&&!tween;
      q('[data-gg-action="in"]').disabled=camera.zoom>=MAX_ZOOM-.002&&!tween;
      if(!ready){
        ready=true;
        // Leave the poster beneath the canvases through the first compositor frame.
        requestAnimationFrame(()=>requestAnimationFrame(()=>root.classList.add('is-ready')));
      }
    }
    function schedule(){
      if(request||!inView||document.hidden||!drawEarth)return;
      request=requestAnimationFrame(tick);
    }
    function invalidate(){dirty=true;schedule();}
    function tick(now){
      request=0;
      if(!inView||document.hidden){last=0;return;}
      const dt=last?Math.min(now-last,50):16;
      last=now;
      if(tween){
        tween.elapsed+=dt;
        const u=Math.min(1,tween.elapsed/tween.duration),k=1-(1-u)**3;
        for(const key of ['lon','lat','zoom'])camera[key]=tween.from[key]+(tween.to[key]-tween.from[key])*k;
        if(u===1)tween=null;
        dirty=true;
      }else if(!paused&&!hover&&!gesture){
        // As the surface rotates east, the longitude facing the viewer moves west.
        camera.lon=wrap(camera.lon-dt*.0000165);dirty=true;
      }
      if(dirty){paint(now);dirty=false;}
      if(tween||(!paused&&!hover&&!gesture))schedule();else last=0;
    }
    function resize(){
      const next=frame.clientWidth;
      if(!next || next===size)return;
      size=next;ratio=Math.min(2,devicePixelRatio||1);
      lights.width=lights.height=Math.round(size*ratio);lastTerrain='';invalidate();
    }
    // Continue updating solar illumination when motion is paused.
    window.setInterval(()=>{if(inView&&!document.hidden)invalidate();},60000);
    const asset=new Image();
    asset.onload=()=>{
      let surface=q('.gg-earth');
      try{drawEarth=gpuEarth(surface,asset,radiusScale);}catch(_){drawEarth=null;}
      if(!drawEarth){surface.replaceWith(surface=surface.cloneNode());drawEarth=softwareEarth(surface,asset,radiusScale);fallback=true;}
      if(!drawEarth)return;
      resize();invalidate();
    };
    asset.src=root.dataset.atlas;
    if('ResizeObserver'in window)new ResizeObserver(resize).observe(frame);
    else window.addEventListener('resize',resize);
    if('IntersectionObserver'in window)new IntersectionObserver(entries=>{
      inView=entries[0].isIntersecting;last=0;if(inView){resize();invalidate();}
    },{rootMargin:'36px'}).observe(root);
    document.addEventListener('visibilitychange',()=>{last=0;if(!document.hidden)invalidate();});
    const motionChanged=e=>{reduced=e.matches;setPaused(reduced);invalidate();};
    if(media.addEventListener)media.addEventListener('change',motionChanged);else media.addListener(motionChanged);
    resize();
  }
  document.querySelectorAll('[data-group-globe]').forEach(mount);
})();
