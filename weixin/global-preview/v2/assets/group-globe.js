(() => {
  'use strict';
  const TAU = 2 * Math.PI;
  const RAD = Math.PI / 180;
  const MIN_ZOOM = .72, MAX_ZOOM = 8;
  const TILT_LIMIT = Math.PI / 2 - .008;
  const clamp = (n, low, high) => Math.min(high, Math.max(low, n));
  const wrap = n => ((n + Math.PI) % TAU + TAU) % TAU - Math.PI;
  const vector = (lon, lat) => [Math.cos(lat) * Math.sin(lon), Math.sin(lat), Math.cos(lat) * Math.cos(lon)];

  function gpuEarth(canvas, atlas, radius, porcelain) {
    const gl = canvas.getContext('webgl', {alpha:true, antialias:false, depth:false, stencil:false, premultipliedAlpha:false});
    if (!gl) return null;
    const program = gl.createProgram();
    const shaders = [
      [gl.VERTEX_SHADER, 'attribute vec2 vertex;varying vec2 screen;void main(){screen=vertex;gl_Position=vec4(vertex,0.,1.);}'],
      [gl.FRAGMENT_SHADER, `
        precision highp float;
        varying vec2 screen; uniform vec4 camera; uniform float scale,feather; uniform bool porcelain; uniform sampler2D atlas;
        void main(){
          vec2 p=screen/scale;float r=length(p);
          vec3 sun=normalize(vec3(.75,.56,.34));
          if(r>=1.){
            if(porcelain || r>1.09)discard;
            float height=r-1., edge=max(dot(vec3(p/r,0.),sun),0.);
            float glow=(.69*exp(-136.*height)+.30*exp(-39.*height))*(.14+.86*edge);
            vec3 air=mix(vec3(.13,.37,.95),vec3(.53,.84,1.),exp(-105.*height)*edge);
            gl_FragColor=vec4(air,glow);return;
          }
          float z=sqrt(1.-r*r), front=z*camera.w-p.y*camera.z;
          vec3 normal=vec3(p,z);
          vec3 world=vec3(p.x*camera.y+front*camera.x,p.y*camera.w+z*camera.z,front*camera.y-p.x*camera.x);
          vec2 uv=vec2(.5+atan(world.x,world.z)/6.2831853,.5-asin(clamp(world.y,-1.,1.))/3.14159265);
          // The three channels encode coastline, shaded relief and real ocean-depth contours.
          vec3 map=texture2D(atlas,uv).rgb;
          if(porcelain){
            float land=clamp((map.r-.1255)/.714,0.,1.);
            float diffuse=clamp((dot(normal,normalize(vec3(-.44,.56,.70)))+.28)/1.28,0.,1.);
            vec3 sea=vec3(84.,125.,204.)/255.*(1.05-.34*map.b);
            vec3 terrain=vec3(197.,224.,244.)/255.*(.79+1.15*(map.g-.49));
            vec3 surface=mix(sea,terrain,land)*(.45+.68*diffuse);
            float shine=.105*pow(max(dot(normal,vec3(-.2,.18,.96)),0.),28.)*(1.-land);
            surface=mix(surface,vec3(1.),shine);
            surface=mix(surface,vec3(196.,231.,255.)/255.,pow(1.-z,3.3)*.46*(.33+.67*diffuse));
            gl_FragColor=vec4(surface,1.-smoothstep(1.-feather,1.,r));return;
          }
          float land=smoothstep(.14,.82,map.r), incidence=dot(normal,sun);
          float light=.105+.27*smoothstep(-.26,.23,incidence)+.74*max(0.,incidence);
          float depth=smoothstep(.08,.79,map.b);
          vec3 sea=mix(vec3(.035,.40,.78),vec3(.008,.093,.38),depth);
          float relief=smoothstep(.43,.86,map.g);
          vec3 terrain=mix(vec3(.095,.28,.55),vec3(.45,.66,.86),relief);
          float glint=pow(max(0.,dot(normal,normalize(sun+vec3(0.,0.,1.)))),35.);
          vec3 c=mix(sea,terrain,land)*light+vec3(.065,.13,.20)*glint*(1.-land);
          float rim=pow(1.-z,2.9)*(.14+1.06*max(0.,incidence));
          c+=vec3(.22,.49,.95)*rim;
          gl_FragColor=vec4(c,1.-.15*smoothstep(1.-feather,1.,r));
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
    const position = gl.getAttribLocation(program, 'vertex');
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, atlas);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);
    const uniform = key => gl.getUniformLocation(program,key);
    const camera = uniform('camera'), scale = uniform('scale'), feather = uniform('feather');
    gl.uniform1i(uniform('porcelain'),porcelain ? 1 : 0);
    return ({lon, lat, zoom}, size, ratio) => {
      const n = Math.round(size * ratio);
      if (canvas.width !== n || canvas.height !== n) {
        canvas.width = canvas.height = n;
        gl.viewport(0, 0, n, n);
      }
      gl.uniform1f(scale, radius * 2 * zoom);
      gl.uniform1f(feather, 1.3 / (radius * n * zoom));
      gl.uniform4f(camera, Math.sin(lon), Math.cos(lon), Math.sin(lat), Math.cos(lat));
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
  }

  // Cache terrain lookup coordinates while longitude changes. This keeps the
  // local canvas fallback interactive on browsers that disable WebGL.
  function softwareEarth(canvas, atlas, radiusScale, porcelain) {
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const sample = document.createElement('canvas');
    sample.width = 1024; sample.height = 512;
    const src = sample.getContext('2d', {willReadFrequently:true});
    src.drawImage(atlas,0,0,1024,512);
    const earth = src.getImageData(0,0,1024,512).data;
    const smooth = (low, high, x) => {
      const t = clamp((x-low)/(high-low),0,1);
      return t*t*(3-2*t);
    };
    // Match the shader's relief and ocean-depth ramps without evaluating them per frame.
    const landRamp = new Uint16Array(256*3), seaRamp = new Uint16Array(256*3);
    for(let i=0;i<256;i++){
      const relief=smooth(.43,.86,i/255), depth=smooth(.08,.79,i/255);
      if (porcelain) {
        const surface=.79+1.15*(i/255-.49), ocean=1.05-.34*i/255;
        landRamp.set([197*surface,224*surface,244*surface],i*3);
        seaRamp.set([84*ocean,125*ocean,204*ocean],i*3);
        continue;
      }
      landRamp.set([24+91*relief,71+97*relief,140+79*relief],i*3);
      seaRamp.set([9-7*depth,102-78*depth,199-102*depth],i*3);
    }
    let n = 0, lastLat, lastZoom, frame, cols, rows, lighting, rim, reflection;
    return ({lon,lat,zoom},size) => {
      const width = Math.max(64,Math.min(448,Math.round(size)));
      if (width !== n) {
        n = width; canvas.width = canvas.height = n;
        frame = ctx.createImageData(n,n); cols = new Int16Array(n*n);
        rows = new Int32Array(n*n); lighting = new Uint8Array(n*n); rim = new Uint8Array(n*n); reflection = new Uint8Array(n*n);
        lastLat = null;
      }
      if (lastLat !== lat || lastZoom !== zoom) {
        const sin = Math.sin(lat), cos = Math.cos(lat), radius = n * radiusScale * zoom;
        for (let y=0;y<n;y++) for (let x=0;x<n;x++) {
          const i=y*n+x, px=(x+.5-n/2)/radius, py=(n/2-y-.5)/radius;
          const r2=px*px+py*py;
          if (r2>=1) {
            rows[i]=-1;
            if(porcelain){frame.data[i*4+3]=0;continue;}
            const radiusFraction=Math.sqrt(r2), height=radiusFraction-1, edge=Math.max(0,(.753*px+.562*py)/radiusFraction);
            const haze=Math.exp(-105*height)*edge;
            const k=i*4;
            frame.data[k]=33+102*haze;frame.data[k+1]=94+120*haze;frame.data[k+2]=242+13*haze;
            frame.data[k+3]=height>.09?0:255*(.69*Math.exp(-136*height)+.30*Math.exp(-39*height))*(.14+.86*edge);
            continue;
          }
          const z=Math.sqrt(1-r2);
          cols[i]=Math.floor((.5+Math.atan2(px,z*cos-py*sin)/TAU)*1024);
          rows[i]=1024*clamp(Math.floor((.5-Math.asin(clamp(py*cos+z*sin,-1,1))/Math.PI)*512),0,511);
          if(porcelain){
            const diffuse=clamp((-.44*px+.56*py+.70*z+.28)/1.28,0,1);
            lighting[i]=220*(.45+.68*diffuse);
            rim[i]=255*(1-z)**3.3*.46*(.33+.67*diffuse);
            reflection[i]=255*.105*Math.max(0,-.20*px+.18*py+.96*z)**28;
            frame.data[i*4+3]=clamp((1-Math.sqrt(r2))*radius,0,1)*255;
            continue;
          }
          const incidence=.753*px+.562*py+.341*z;
          lighting[i]=220*(.105+.27*smooth(-.26,.23,incidence)+.74*Math.max(0,incidence));
          rim[i]=255*(1-z)**2.9*(.14+1.06*Math.max(0,incidence));
          reflection[i]=255*Math.max(0,.46*px+.343*py+.819*z)**35;
          frame.data[i*4+3]=Math.min(255,(1-Math.sqrt(r2))*radius*255);
        }
        lastLat=lat;lastZoom=zoom;
      }
      const offset=Math.round(lon*1024/TAU), out=frame.data;
      for (let i=0;i<rows.length;i++) {
        if (rows[i]<0) continue;
        const tex=(rows[i]+((cols[i]+offset)&1023))*4, p=i*4;
        const light=lighting[i]/220, atmosphere=rim[i]/255;
        const land=earth[tex]>120, ramp=land?landRamp:seaRamp;
        const index=3*earth[tex+(land?1:2)], glint=land?0:reflection[i]/255;
        if(porcelain){
          out[p]=(ramp[index]*light*(1-glint)+255*glint)*(1-atmosphere)+196*atmosphere;
          out[p+1]=(ramp[index+1]*light*(1-glint)+255*glint)*(1-atmosphere)+231*atmosphere;
          out[p+2]=(ramp[index+2]*light*(1-glint)+255*glint)*(1-atmosphere)+255*atmosphere;
          continue;
        }
        out[p]=ramp[index]*light+17*glint+56*atmosphere;
        out[p+1]=ramp[index+1]*light+33*glint+125*atmosphere;
        out[p+2]=ramp[index+2]*light+51*glint+242*atmosphere;
      }
      ctx.putImageData(frame,0,0);
    };
  }

  function mount(root) {
    const porcelain = root.dataset.material === 'porcelain';
    const radiusScale = porcelain ? .35 : .439;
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
              label:group.label,path:group.dataset.path,lon,lat,xyz:vector(lon,lat)};
    });
    const byId=new Map(points.map(p=>[p.id,p]));
    const byMarket=new Map();
    points.forEach(p=>{if(!byMarket.has(p.market))byMarket.set(p.market,[]);byMarket.get(p.market).push(p);});
    const media=matchMedia('(prefers-reduced-motion: reduce)');
    let reduced=media.matches,paused=reduced,active=null,hover=null,screen=[],gesture=null,tween=null;
    let inView=true,request=0,last=0,size=0,ratio=1,drawEarth=null,dirty=true;
    let lastTerrain='',fallback=false,lastSoftwareTime=0,ready=false;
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
      const label=q('[data-gg-market]');label.textContent=point.label;label.hidden=point.name===point.label;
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
      frame.setPointerCapture(e.pointerId);
      setPaused(true);tween=null;hover=null;
      if(pointers.size===2){
        const {x:mx,y:my,gap}=pair();
        gesture={pinch:true,gap,zoom:camera.zoom,anchor:surfaceAt(mx,my)};
        clear();
      }else{
        gesture={x,y,tap:true};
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
      if(gesture.pinch){
        const {x:mx,y:my,gap}=pair();
        camera.zoom=clamp(gesture.zoom*gap/gesture.gap,MIN_ZOOM,MAX_ZOOM);
        placeUnder(gesture.anchor,mx,my);
      }else{
        if(gesture.tap&&Math.hypot(x-gesture.x,y-gesture.y)<5)return;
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
      else if(e.key==='Escape')clear();
      else if(e.key===' '){spin.click();}
      else if(e.key.startsWith('Arrow')){
        clear();fly(camera.lon+({ArrowRight:d,ArrowLeft:-d}[e.key]||0),
          clamp(camera.lat+({ArrowUp:d,ArrowDown:-d}[e.key]||0),-TILT_LIMIT,TILT_LIMIT),camera.zoom);
      }else return;
      e.preventDefault();
    });

    function paint(now) {
      if(!size||!ctx||!drawEarth)return;
      const key=[camera.lon,camera.lat,camera.zoom].join(',');
      if(lastTerrain!==key && (!fallback||now-lastSoftwareTime>=33||(paused&&!tween))){
        drawEarth(camera,size,ratio);lastTerrain=key;lastSoftwareTime=now;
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
        camera.lon=wrap(camera.lon+dt*.0000165);dirty=true;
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
    const asset=new Image();
    asset.onload=()=>{
      let surface=q('.gg-earth');
      try{drawEarth=gpuEarth(surface,asset,radiusScale,porcelain);}catch(_){drawEarth=null;}
      if(!drawEarth){surface.replaceWith(surface=surface.cloneNode());drawEarth=softwareEarth(surface,asset,radiusScale,porcelain);fallback=true;}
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
