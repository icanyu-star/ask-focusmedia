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
          // Avoid an artificially coarse mip level where longitude wraps from +180 to -180.
          float seamBias = abs(uv.x-.5)>.490 ? -12. : 0.;
          vec3 map = texture2D(atlas,uv,seamBias).rgb;
          float solar = dot(world,sun);
          float daylight = smoothstep(-.10,.18,solar);
          float rim = pow(1.-z,4.);
          vec3 day = (vec3(.77,.80,.84)+vec3(.09,.06,0.)*map.b)*map.r*(.84+.23*max(0.,solar));
          vec3 night = vec3(.017,.031,.052)+map.r*vec3(.080,.083,.088);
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
    const draw = ({lon,lat,zoom},size,ratio,sun) => {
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
    if(maxTex>=8192){
      draw.installHd=image=>{
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,gl.RGB,gl.UNSIGNED_BYTE,image);
        gl.generateMipmap(gl.TEXTURE_2D);
      };
    }
    return draw;
  }

  // Some embedded browsers disable WebGL. Cache spherical coordinates in a
  // small canvas and reuse colour tables to preserve the same day/night view.
  function softwareEarth(canvas, atlas, radiusScale) {
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const tw = 4096, th = 2048;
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
      const width = Math.max(64,Math.min(850,Math.round(size*ratio)));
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
        out[p]=((4+a*.080+255*l)*shadow+lit*(.77+.09*land)*light)*(1-rim)+150*rim;
        out[p+1]=((8+a*.083+184*l)*shadow+lit*(.80+.06*land)*light)*(1-rim)+176*rim;
        out[p+2]=((13+a*.088+97*l)*shadow+lit*.84*light)*(1-rim)+196*rim;
      }
      ctx.putImageData(pixels,0,0);
    };
  }

  // IANA representative locations (zone.tab, public domain), in [latitude, longitude].
  const zoneCentres = {
    "Europe/Andorra": [42.5, 1.52],
    "Asia/Dubai": [25.3, 55.3],
    "Asia/Kabul": [34.52, 69.2],
    "America/Antigua": [17.05, -61.8],
    "America/Anguilla": [18.2, -63.07],
    "Europe/Tirane": [41.33, 19.83],
    "Asia/Yerevan": [40.18, 44.5],
    "Africa/Luanda": [-8.8, 13.23],
    "Antarctica/McMurdo": [-77.83, 166.6],
    "Antarctica/Casey": [-66.28, 110.52],
    "Antarctica/Davis": [-68.58, 77.97],
    "Antarctica/DumontDUrville": [-66.67, 140.02],
    "Antarctica/Mawson": [-67.6, 62.88],
    "Antarctica/Palmer": [-64.8, -64.1],
    "Antarctica/Rothera": [-67.57, -68.13],
    "Antarctica/Syowa": [-69.01, 39.59],
    "Antarctica/Troll": [-72.01, 2.53],
    "Antarctica/Vostok": [-78.4, 106.9],
    "America/Argentina/Buenos_Aires": [-34.6, -58.45],
    "America/Argentina/Cordoba": [-31.4, -64.18],
    "America/Argentina/Salta": [-24.78, -65.42],
    "America/Argentina/Jujuy": [-24.18, -65.3],
    "America/Argentina/Tucuman": [-26.82, -65.22],
    "America/Argentina/Catamarca": [-28.47, -65.78],
    "America/Argentina/La_Rioja": [-29.43, -66.85],
    "America/Argentina/San_Juan": [-31.53, -68.52],
    "America/Argentina/Mendoza": [-32.88, -68.82],
    "America/Argentina/San_Luis": [-33.32, -66.35],
    "America/Argentina/Rio_Gallegos": [-51.63, -69.22],
    "America/Argentina/Ushuaia": [-54.8, -68.3],
    "Pacific/Pago_Pago": [-14.27, -170.7],
    "Europe/Vienna": [48.22, 16.33],
    "Australia/Lord_Howe": [-31.55, 159.08],
    "Antarctica/Macquarie": [-54.5, 158.95],
    "Australia/Hobart": [-42.88, 147.32],
    "Australia/Melbourne": [-37.82, 144.97],
    "Australia/Sydney": [-33.87, 151.22],
    "Australia/Broken_Hill": [-31.95, 141.45],
    "Australia/Brisbane": [-27.47, 153.03],
    "Australia/Lindeman": [-20.27, 149.0],
    "Australia/Adelaide": [-34.92, 138.58],
    "Australia/Darwin": [-12.47, 130.83],
    "Australia/Perth": [-31.95, 115.85],
    "Australia/Eucla": [-31.72, 128.87],
    "America/Aruba": [12.5, -69.97],
    "Europe/Mariehamn": [60.1, 19.95],
    "Asia/Baku": [40.38, 49.85],
    "Europe/Sarajevo": [43.87, 18.42],
    "America/Barbados": [13.1, -59.62],
    "Asia/Dhaka": [23.72, 90.42],
    "Europe/Brussels": [50.83, 4.33],
    "Africa/Ouagadougou": [12.37, -1.52],
    "Europe/Sofia": [42.68, 23.32],
    "Asia/Bahrain": [26.38, 50.58],
    "Africa/Bujumbura": [-3.38, 29.37],
    "Africa/Porto-Novo": [6.48, 2.62],
    "America/St_Barthelemy": [17.88, -62.85],
    "Atlantic/Bermuda": [32.28, -64.77],
    "Asia/Brunei": [4.93, 114.92],
    "America/La_Paz": [-16.5, -68.15],
    "America/Kralendijk": [12.15, -68.28],
    "America/Noronha": [-3.85, -32.42],
    "America/Belem": [-1.45, -48.48],
    "America/Fortaleza": [-3.72, -38.5],
    "America/Recife": [-8.05, -34.9],
    "America/Araguaina": [-7.2, -48.2],
    "America/Maceio": [-9.67, -35.72],
    "America/Bahia": [-12.98, -38.52],
    "America/Sao_Paulo": [-23.53, -46.62],
    "America/Campo_Grande": [-20.45, -54.62],
    "America/Cuiaba": [-15.58, -56.08],
    "America/Santarem": [-2.43, -54.87],
    "America/Porto_Velho": [-8.77, -63.9],
    "America/Boa_Vista": [2.82, -60.67],
    "America/Manaus": [-3.13, -60.02],
    "America/Eirunepe": [-6.67, -69.87],
    "America/Rio_Branco": [-9.97, -67.8],
    "America/Nassau": [25.08, -77.35],
    "Asia/Thimphu": [27.47, 89.65],
    "Africa/Gaborone": [-24.65, 25.92],
    "Europe/Minsk": [53.9, 27.57],
    "America/Belize": [17.5, -88.2],
    "America/St_Johns": [47.57, -52.72],
    "America/Halifax": [44.65, -63.6],
    "America/Glace_Bay": [46.2, -59.95],
    "America/Moncton": [46.1, -64.78],
    "America/Goose_Bay": [53.33, -60.42],
    "America/Blanc-Sablon": [51.42, -57.12],
    "America/Toronto": [43.65, -79.38],
    "America/Iqaluit": [63.73, -68.47],
    "America/Atikokan": [48.76, -91.62],
    "America/Winnipeg": [49.88, -97.15],
    "America/Resolute": [74.7, -94.83],
    "America/Rankin_Inlet": [62.82, -92.08],
    "America/Regina": [50.4, -104.65],
    "America/Swift_Current": [50.28, -107.83],
    "America/Edmonton": [53.55, -113.47],
    "America/Cambridge_Bay": [69.11, -105.05],
    "America/Inuvik": [68.35, -133.72],
    "America/Vancouver": [49.27, -123.12],
    "America/Creston": [49.1, -116.52],
    "America/Dawson_Creek": [55.77, -120.23],
    "America/Fort_Nelson": [58.8, -122.7],
    "America/Whitehorse": [60.72, -135.05],
    "America/Dawson": [64.07, -139.42],
    "Indian/Cocos": [-12.17, 96.92],
    "Africa/Kinshasa": [-4.3, 15.3],
    "Africa/Lubumbashi": [-11.67, 27.47],
    "Africa/Bangui": [4.37, 18.58],
    "Africa/Brazzaville": [-4.27, 15.28],
    "Europe/Zurich": [47.38, 8.53],
    "Africa/Abidjan": [5.32, -4.03],
    "Pacific/Rarotonga": [-21.23, -159.77],
    "America/Santiago": [-33.45, -70.67],
    "America/Coyhaique": [-45.57, -72.07],
    "America/Punta_Arenas": [-53.15, -70.92],
    "Pacific/Easter": [-27.15, -109.43],
    "Africa/Douala": [4.05, 9.7],
    "Asia/Shanghai": [31.23, 121.47],
    "Asia/Urumqi": [43.8, 87.58],
    "America/Bogota": [4.6, -74.08],
    "America/Costa_Rica": [9.93, -84.08],
    "America/Havana": [23.13, -82.37],
    "Atlantic/Cape_Verde": [14.92, -23.52],
    "America/Curacao": [12.18, -69.0],
    "Indian/Christmas": [-10.42, 105.72],
    "Asia/Nicosia": [35.17, 33.37],
    "Asia/Famagusta": [35.12, 33.95],
    "Europe/Prague": [50.08, 14.43],
    "Europe/Berlin": [52.5, 13.37],
    "Europe/Busingen": [47.7, 8.68],
    "Africa/Djibouti": [11.6, 43.15],
    "Europe/Copenhagen": [55.67, 12.58],
    "America/Dominica": [15.3, -61.4],
    "America/Santo_Domingo": [18.47, -69.9],
    "Africa/Algiers": [36.78, 3.05],
    "America/Guayaquil": [-2.17, -79.83],
    "Pacific/Galapagos": [-0.9, -89.6],
    "Europe/Tallinn": [59.42, 24.75],
    "Africa/Cairo": [30.05, 31.25],
    "Africa/El_Aaiun": [27.15, -13.2],
    "Africa/Asmara": [15.33, 38.88],
    "Europe/Madrid": [40.4, -3.68],
    "Africa/Ceuta": [35.88, -5.32],
    "Atlantic/Canary": [28.1, -15.4],
    "Africa/Addis_Ababa": [9.03, 38.7],
    "Europe/Helsinki": [60.17, 24.97],
    "Pacific/Fiji": [-18.13, 178.42],
    "Atlantic/Stanley": [-51.7, -57.85],
    "Pacific/Chuuk": [7.42, 151.78],
    "Pacific/Pohnpei": [6.97, 158.22],
    "Pacific/Kosrae": [5.32, 162.98],
    "Atlantic/Faroe": [62.02, -6.77],
    "Europe/Paris": [48.87, 2.33],
    "Africa/Libreville": [0.38, 9.45],
    "Europe/London": [51.51, -0.13],
    "America/Grenada": [12.05, -61.75],
    "Asia/Tbilisi": [41.72, 44.82],
    "America/Cayenne": [4.93, -52.33],
    "Europe/Guernsey": [49.45, -2.54],
    "Africa/Accra": [5.55, -0.22],
    "Europe/Gibraltar": [36.13, -5.35],
    "America/Nuuk": [64.18, -51.73],
    "America/Danmarkshavn": [76.77, -18.67],
    "America/Scoresbysund": [70.48, -21.97],
    "America/Thule": [76.57, -68.78],
    "Africa/Banjul": [13.47, -16.65],
    "Africa/Conakry": [9.52, -13.72],
    "America/Guadeloupe": [16.23, -61.53],
    "Africa/Malabo": [3.75, 8.78],
    "Europe/Athens": [37.97, 23.72],
    "Atlantic/South_Georgia": [-54.27, -36.53],
    "America/Guatemala": [14.63, -90.52],
    "Pacific/Guam": [13.47, 144.75],
    "Africa/Bissau": [11.85, -15.58],
    "America/Guyana": [6.8, -58.17],
    "Asia/Hong_Kong": [22.28, 114.15],
    "America/Tegucigalpa": [14.1, -87.22],
    "Europe/Zagreb": [45.8, 15.97],
    "America/Port-au-Prince": [18.53, -72.33],
    "Europe/Budapest": [47.5, 19.08],
    "Asia/Jakarta": [-6.17, 106.8],
    "Asia/Pontianak": [-0.03, 109.33],
    "Asia/Makassar": [-5.12, 119.4],
    "Asia/Jayapura": [-2.53, 140.7],
    "Europe/Dublin": [53.33, -6.25],
    "Asia/Jerusalem": [31.78, 35.22],
    "Europe/Isle_of_Man": [54.15, -4.47],
    "Asia/Kolkata": [22.53, 88.37],
    "Indian/Chagos": [-7.33, 72.42],
    "Asia/Baghdad": [33.35, 44.42],
    "Asia/Tehran": [35.67, 51.43],
    "Atlantic/Reykjavik": [64.15, -21.85],
    "Europe/Rome": [41.9, 12.48],
    "Europe/Jersey": [49.18, -2.11],
    "America/Jamaica": [17.97, -76.79],
    "Asia/Amman": [31.95, 35.93],
    "Asia/Tokyo": [35.65, 139.74],
    "Africa/Nairobi": [-1.28, 36.82],
    "Asia/Bishkek": [42.9, 74.6],
    "Asia/Phnom_Penh": [11.55, 104.92],
    "Pacific/Tarawa": [1.42, 173.0],
    "Pacific/Kanton": [-2.78, -171.72],
    "Pacific/Kiritimati": [1.87, -157.33],
    "Indian/Comoro": [-11.68, 43.27],
    "America/St_Kitts": [17.3, -62.72],
    "Asia/Pyongyang": [39.02, 125.75],
    "Asia/Seoul": [37.55, 126.97],
    "Asia/Kuwait": [29.33, 47.98],
    "America/Cayman": [19.3, -81.38],
    "Asia/Almaty": [43.25, 76.95],
    "Asia/Qyzylorda": [44.8, 65.47],
    "Asia/Qostanay": [53.2, 63.62],
    "Asia/Aqtobe": [50.28, 57.17],
    "Asia/Aqtau": [44.52, 50.27],
    "Asia/Atyrau": [47.12, 51.93],
    "Asia/Oral": [51.22, 51.35],
    "Asia/Vientiane": [17.97, 102.6],
    "Asia/Beirut": [33.88, 35.5],
    "America/St_Lucia": [14.02, -61.0],
    "Europe/Vaduz": [47.15, 9.52],
    "Asia/Colombo": [6.93, 79.85],
    "Africa/Monrovia": [6.3, -10.78],
    "Africa/Maseru": [-29.47, 27.5],
    "Europe/Vilnius": [54.68, 25.32],
    "Europe/Luxembourg": [49.6, 6.15],
    "Europe/Riga": [56.95, 24.1],
    "Africa/Tripoli": [32.9, 13.18],
    "Africa/Casablanca": [33.65, -7.58],
    "Europe/Monaco": [43.7, 7.38],
    "Europe/Chisinau": [47.0, 28.83],
    "Europe/Podgorica": [42.43, 19.27],
    "America/Marigot": [18.07, -63.08],
    "Indian/Antananarivo": [-18.92, 47.52],
    "Pacific/Majuro": [7.15, 171.2],
    "Pacific/Kwajalein": [9.08, 167.33],
    "Europe/Skopje": [41.98, 21.43],
    "Africa/Bamako": [12.65, -8.0],
    "Asia/Yangon": [16.78, 96.17],
    "Asia/Ulaanbaatar": [47.92, 106.88],
    "Asia/Hovd": [48.02, 91.65],
    "Asia/Macau": [22.2, 113.54],
    "Pacific/Saipan": [15.2, 145.75],
    "America/Martinique": [14.6, -61.08],
    "Africa/Nouakchott": [18.1, -15.95],
    "America/Montserrat": [16.72, -62.22],
    "Europe/Malta": [35.9, 14.52],
    "Indian/Mauritius": [-20.17, 57.5],
    "Indian/Maldives": [4.17, 73.5],
    "Africa/Blantyre": [-15.78, 35.0],
    "America/Mexico_City": [19.4, -99.15],
    "America/Cancun": [21.08, -86.77],
    "America/Merida": [20.97, -89.62],
    "America/Monterrey": [25.67, -100.32],
    "America/Matamoros": [25.83, -97.5],
    "America/Chihuahua": [28.63, -106.08],
    "America/Ciudad_Juarez": [31.73, -106.48],
    "America/Ojinaga": [29.57, -104.42],
    "America/Mazatlan": [23.22, -106.42],
    "America/Bahia_Banderas": [20.8, -105.25],
    "America/Hermosillo": [29.07, -110.97],
    "America/Tijuana": [32.53, -117.02],
    "Asia/Kuala_Lumpur": [3.17, 101.7],
    "Asia/Kuching": [1.55, 110.33],
    "Africa/Maputo": [-25.97, 32.58],
    "Africa/Windhoek": [-22.57, 17.1],
    "Pacific/Noumea": [-22.27, 166.45],
    "Africa/Niamey": [13.52, 2.12],
    "Pacific/Norfolk": [-29.05, 167.97],
    "Africa/Lagos": [6.45, 3.4],
    "America/Managua": [12.15, -86.28],
    "Europe/Amsterdam": [52.37, 4.9],
    "Europe/Oslo": [59.92, 10.75],
    "Asia/Kathmandu": [27.72, 85.32],
    "Pacific/Nauru": [-0.52, 166.92],
    "Pacific/Niue": [-19.02, -169.92],
    "Pacific/Auckland": [-36.87, 174.77],
    "Pacific/Chatham": [-43.95, -176.55],
    "Asia/Muscat": [23.6, 58.58],
    "America/Panama": [8.97, -79.53],
    "America/Lima": [-12.05, -77.05],
    "Pacific/Tahiti": [-17.53, -149.57],
    "Pacific/Marquesas": [-9.0, -139.5],
    "Pacific/Gambier": [-23.13, -134.95],
    "Pacific/Port_Moresby": [-9.5, 147.17],
    "Pacific/Bougainville": [-6.22, 155.57],
    "Asia/Manila": [14.59, 120.97],
    "Asia/Karachi": [24.87, 67.05],
    "Europe/Warsaw": [52.25, 21.0],
    "America/Miquelon": [47.05, -56.33],
    "Pacific/Pitcairn": [-25.07, -130.08],
    "America/Puerto_Rico": [18.47, -66.11],
    "Asia/Gaza": [31.5, 34.47],
    "Asia/Hebron": [31.53, 35.09],
    "Europe/Lisbon": [38.72, -9.13],
    "Atlantic/Madeira": [32.63, -16.9],
    "Atlantic/Azores": [37.73, -25.67],
    "Pacific/Palau": [7.33, 134.48],
    "America/Asuncion": [-25.27, -57.67],
    "Asia/Qatar": [25.28, 51.53],
    "Indian/Reunion": [-20.87, 55.47],
    "Europe/Bucharest": [44.43, 26.1],
    "Europe/Belgrade": [44.83, 20.5],
    "Europe/Kaliningrad": [54.72, 20.5],
    "Europe/Moscow": [55.76, 37.62],
    "Europe/Simferopol": [44.95, 34.1],
    "Europe/Kirov": [58.6, 49.65],
    "Europe/Volgograd": [48.73, 44.42],
    "Europe/Astrakhan": [46.35, 48.05],
    "Europe/Saratov": [51.57, 46.03],
    "Europe/Ulyanovsk": [54.33, 48.4],
    "Europe/Samara": [53.2, 50.15],
    "Asia/Yekaterinburg": [56.85, 60.6],
    "Asia/Omsk": [55.0, 73.4],
    "Asia/Novosibirsk": [55.03, 82.92],
    "Asia/Barnaul": [53.37, 83.75],
    "Asia/Tomsk": [56.5, 84.97],
    "Asia/Novokuznetsk": [53.75, 87.12],
    "Asia/Krasnoyarsk": [56.02, 92.83],
    "Asia/Irkutsk": [52.27, 104.33],
    "Asia/Chita": [52.05, 113.47],
    "Asia/Yakutsk": [62.0, 129.67],
    "Asia/Khandyga": [62.66, 135.55],
    "Asia/Vladivostok": [43.17, 131.93],
    "Asia/Ust-Nera": [64.56, 143.23],
    "Asia/Magadan": [59.57, 150.8],
    "Asia/Sakhalin": [46.97, 142.7],
    "Asia/Srednekolymsk": [67.47, 153.72],
    "Asia/Kamchatka": [53.02, 158.65],
    "Asia/Anadyr": [64.75, 177.48],
    "Africa/Kigali": [-1.95, 30.07],
    "Asia/Riyadh": [24.63, 46.72],
    "Pacific/Guadalcanal": [-9.53, 160.2],
    "Indian/Mahe": [-4.67, 55.47],
    "Africa/Khartoum": [15.6, 32.53],
    "Europe/Stockholm": [59.33, 18.05],
    "Asia/Singapore": [1.28, 103.85],
    "Atlantic/St_Helena": [-15.92, -5.7],
    "Europe/Ljubljana": [46.05, 14.52],
    "Arctic/Longyearbyen": [78.0, 16.0],
    "Europe/Bratislava": [48.15, 17.12],
    "Africa/Freetown": [8.5, -13.25],
    "Europe/San_Marino": [43.92, 12.47],
    "Africa/Dakar": [14.67, -17.43],
    "Africa/Mogadishu": [2.07, 45.37],
    "America/Paramaribo": [5.83, -55.17],
    "Africa/Juba": [4.85, 31.62],
    "Africa/Sao_Tome": [0.33, 6.73],
    "America/El_Salvador": [13.7, -89.2],
    "America/Lower_Princes": [18.05, -63.05],
    "Asia/Damascus": [33.5, 36.3],
    "Africa/Mbabane": [-26.3, 31.1],
    "America/Grand_Turk": [21.47, -71.13],
    "Africa/Ndjamena": [12.12, 15.05],
    "Indian/Kerguelen": [-49.35, 70.22],
    "Africa/Lome": [6.13, 1.22],
    "Asia/Bangkok": [13.75, 100.52],
    "Asia/Dushanbe": [38.58, 68.8],
    "Pacific/Fakaofo": [-9.37, -171.23],
    "Asia/Dili": [-8.55, 125.58],
    "Asia/Ashgabat": [37.95, 58.38],
    "Africa/Tunis": [36.8, 10.18],
    "Pacific/Tongatapu": [-21.13, -175.2],
    "Europe/Istanbul": [41.02, 28.97],
    "America/Port_of_Spain": [10.65, -61.52],
    "Pacific/Funafuti": [-8.52, 179.22],
    "Asia/Taipei": [25.05, 121.5],
    "Africa/Dar_es_Salaam": [-6.8, 39.28],
    "Europe/Kyiv": [50.43, 30.52],
    "Africa/Kampala": [0.32, 32.42],
    "Pacific/Midway": [28.22, -177.37],
    "Pacific/Wake": [19.28, 166.62],
    "America/New_York": [40.71, -74.01],
    "America/Detroit": [42.33, -83.05],
    "America/Kentucky/Louisville": [38.25, -85.76],
    "America/Kentucky/Monticello": [36.83, -84.85],
    "America/Indiana/Indianapolis": [39.77, -86.16],
    "America/Indiana/Vincennes": [38.68, -87.53],
    "America/Indiana/Winamac": [41.05, -86.6],
    "America/Indiana/Marengo": [38.38, -86.34],
    "America/Indiana/Petersburg": [38.49, -87.28],
    "America/Indiana/Vevay": [38.75, -85.07],
    "America/Chicago": [41.85, -87.65],
    "America/Indiana/Tell_City": [37.95, -86.76],
    "America/Indiana/Knox": [41.3, -86.62],
    "America/Menominee": [45.11, -87.61],
    "America/North_Dakota/Center": [47.12, -101.3],
    "America/North_Dakota/New_Salem": [46.84, -101.41],
    "America/North_Dakota/Beulah": [47.26, -101.78],
    "America/Denver": [39.74, -104.98],
    "America/Boise": [43.61, -116.2],
    "America/Phoenix": [33.45, -112.07],
    "America/Los_Angeles": [34.05, -118.24],
    "America/Anchorage": [61.22, -149.9],
    "America/Juneau": [58.3, -134.42],
    "America/Sitka": [57.18, -135.3],
    "America/Metlakatla": [55.13, -131.58],
    "America/Yakutat": [59.55, -139.73],
    "America/Nome": [64.5, -165.41],
    "America/Adak": [51.88, -176.66],
    "Pacific/Honolulu": [21.31, -157.86],
    "America/Montevideo": [-34.91, -56.21],
    "Asia/Samarkand": [39.67, 66.8],
    "Asia/Tashkent": [41.33, 69.3],
    "Europe/Vatican": [41.9, 12.45],
    "America/St_Vincent": [13.15, -61.23],
    "America/Caracas": [10.5, -66.93],
    "America/Tortola": [18.45, -64.62],
    "America/St_Thomas": [18.35, -64.93],
    "Asia/Ho_Chi_Minh": [10.75, 106.67],
    "Pacific/Efate": [-17.67, 168.42],
    "Pacific/Wallis": [-13.3, -176.17],
    "Pacific/Apia": [-13.83, -171.73],
    "Asia/Aden": [12.75, 45.2],
    "Indian/Mayotte": [-12.78, 45.23],
    "Africa/Johannesburg": [-26.25, 28.0],
    "Africa/Lusaka": [-15.42, 28.28],
    "Africa/Harare": [-17.83, 31.05],
    "Asia/Calcutta": [22.53, 88.37],
    "Europe/Kiev": [50.43, 30.52],
    "America/Indianapolis": [39.77, -86.16],
    "Asia/Katmandu": [27.72, 85.32],
    "Asia/Rangoon": [16.78, 96.17],
    "Atlantic/Faeroe": [62.02, -6.77],
    "America/Godthab": [64.18, -51.73],
    "Asia/Saigon": [10.75, 106.67]
  };

  function deviceView() {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    const fallbackLon = wrap(-new Date().getTimezoneOffset() * RAD / 4) / RAD;
    const [lat,lon] = zoneCentres[zone] || [0,fallbackLon];
    return {zone, lat, lon, source:'设备时区', approximate:!zoneCentres[zone]};
  }

  async function lookupNetworkView() {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4200);
    try {
      const response = await fetch('https://get.geojs.io/v1/ip/geo.json', {
        credentials:'omit', referrerPolicy:'no-referrer', cache:'no-store', signal:controller.signal
      });
      if (!response.ok) return null;
      const data = await response.json();
      const zone = data.timezone;
      if (typeof zone !== 'string' || !zone || !String(data.latitude ?? '').trim() || !String(data.longitude ?? '').trim()) return null;
      // Validate the IANA identifier before allowing it into the clock or view.
      new Intl.DateTimeFormat('zh-CN', {timeZone:zone});
      const lat = Number(data.latitude), lon = Number(data.longitude);
      if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat)>90 || Math.abs(lon)>180) return null;
      return {zone, lat, lon, source:'IP 所在时区', approximate:false};
    } catch (_) {
      return null;
    } finally {
      clearTimeout(timeout);
    }
  }

  function clockFor(zone) {
    const clock = new Intl.DateTimeFormat('zh-CN', {timeZone:zone, hour:'2-digit', minute:'2-digit',hourCycle:'h23'});
    const dateParts = new Intl.DateTimeFormat('en-GB', {timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
    const zoneLabel = new Intl.DateTimeFormat('zh-CN',{timeZone:zone,timeZoneName:'long'});
    return date => {
      const p = Object.fromEntries(dateParts.formatToParts(date).map(t=>[t.type,t.value]));
      const delta = Math.round((Date.UTC(+p.year,+p.month-1,+p.day,+p.hour%24,+p.minute)-Math.floor(date.getTime()/60000)*60000)/60000);
      const offset = 'UTC'+(delta < 0 ? '−' : '+')+Math.floor(Math.abs(delta)/60)+(delta%60 ? ':'+String(Math.abs(delta)%60).padStart(2,'0') : '');
      const label = zone==='Asia/Shanghai' ? '北京时间' : zoneLabel.formatToParts(date).find(t=>t.type==='timeZoneName')?.value || zone;
      return label+' '+clock.format(date)+'（'+offset+'）';
    };
  }

  function mount(root) {
    const radiusScale=root.closest('.gl-earth') ? .411 : .439;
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
    let reduced=media.matches,active=null,hover=null,screen=[],gesture=null,tween=null;
    let inView=true,request=0,last=0,size=0,ratio=1,drawEarth=null,dirty=true;
    let interacted=false, loadingHd=false;
    let visitor=deviceView(), localClock=clockFor(visitor.zone);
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
      const xyz = vector(visitor.lon*RAD,visitor.lat*RAD);
      const s=xyz[0]*sun[0]+xyz[1]*sun[1]+xyz[2]*sun[2];
      const phase=s>0?'白昼':s>-.105?'晨昏':'夜间';
      const caption=localClock(date)+(visitor.approximate?'':' · '+phase);
      root.dataset.phase=phase;
      q('[data-gg-source]').textContent=visitor.source;
      if(caption!==lastCaption){dayCaption.textContent=caption;lastCaption=caption;}
    }
    const home={lon:visitor.lon*RAD,lat:visitor.lat*RAD,zoom:1};
    const camera={...home};
    const projectBasis=()=>{
      const sl=Math.sin(camera.lon),cl=Math.cos(camera.lon),sp=Math.sin(camera.lat),cp=Math.cos(camera.lat);
      const radius=radiusScale*size*camera.zoom;
      return ([x,y,z])=>{
        const front=x*sl+z*cl;
        return {x:size/2+radius*(x*cl-z*sl),y:size/2-radius*(y*cp-front*sp),z:y*sp+front*cp};
      };
    };
    function fly(lon,lat,zoom) {
      interacted=true;hover=null;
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
      interacted=true;reveal(p,neighbors);
      if(flyTo)fly(p.lon,p.lat,neighbors.length>1 || p.market==='cn'?Math.max(camera.zoom,5):2.25);
    }
    select.addEventListener('change',()=>{
      if(select.value)selectCity(byId.get(select.value));
      else {clear();fly(home.lon,home.lat,1);}
    });
    near.addEventListener('change',()=>{
      const nearby=Array.from(near.options).map(o=>byId.get(o.value));
      selectCity(byId.get(near.value),true,nearby);
    });
    q('.gg-close').addEventListener('click',()=>{clear();frame.focus({preventScroll:true});});
    const focusMarket=(id,city)=>{
      const cities=byMarket.get(id)||[];
      if(!cities.length){clear();fly(home.lon,home.lat,1);return;}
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
    q('[data-gg-action="home"]').onclick=()=>{clear();fly(home.lon,home.lat,1);};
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
      if(!passiveSwipe){frame.setPointerCapture(e.pointerId);interacted=true;tween=null;}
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
          frame.setPointerCapture(e.pointerId);interacted=true;tween=null;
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
      interacted=true;tween=null;
      camera.zoom=clamp(camera.zoom*Math.exp(clamp(-delta*.003,-1,1)),MIN_ZOOM,MAX_ZOOM);
      placeUnder(anchor,x,y);invalidate();
    },{passive:false});
    frame.addEventListener('keydown',e=>{
      const d=.18/camera.zoom;
      if(e.key==='+'||e.key==='=')zoomBy(1.55);
      else if(e.key==='-')zoomBy(1/1.55);
      else if(e.key==='Home'){clear();fly(home.lon,home.lat,1);}
      else if(e.key==='Escape'){clear();setTouchMode(false);}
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
      if(!loadingHd && drawEarth.installHd && (camera.zoom>1.15 || size*ratio>800) && !navigator.connection?.saveData && (navigator.deviceMemory||8)>=4){
        loadingHd=true;
        const detail=new Image();
        detail.onload=()=>{drawEarth.installHd(detail);lastTerrain='';invalidate();};
        detail.src=root.dataset.atlasHd;
      }
      const key=[camera.lon,camera.lat,camera.zoom,solarMinute].join(',');
      if(lastTerrain!==key && (!fallback||now-lastSoftwareTime>=33||!tween)){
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
        const strength=clamp(p.z*1.7,.55,1),r=chosen?3.1:close?1.04:(size<380?1.65:1.95);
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
      }
      if(dirty){paint(now);dirty=false;}
      if(tween)schedule();else last=0;
    }
    function resize(){
      const next=frame.clientWidth;
      if(!next || next===size)return;
      size=next;ratio=Math.min(2,devicePixelRatio||1);
      lights.width=lights.height=Math.round(size*ratio);lastTerrain='';invalidate();
    }
    // Even a stationary globe follows the physical Sun and local wall clock.
    window.setInterval(()=>{if(inView&&!document.hidden){updateClock();invalidate();}},30000);
    const asset=new Image();
    asset.onload=()=>{
      let surface=q('.gg-earth');
      try{drawEarth=gpuEarth(surface,asset,radiusScale);}catch(_){drawEarth=null;}
      if(!drawEarth){surface.replaceWith(surface=surface.cloneNode());drawEarth=softwareEarth(surface,asset,radiusScale);fallback=true;}
      if(!drawEarth)return;
      resize();invalidate();
    };
    asset.src=root.dataset.atlas;
    const updateClock=()=>{const date=new Date();sun=sunlight(date);daylightCaption(date);};
    updateClock();
    lookupNetworkView().then(location=>{
      if(!location)return;
      visitor=location; localClock=clockFor(visitor.zone);
      Object.assign(home,{lon:visitor.lon*RAD,lat:visitor.lat*RAD});
      if(!interacted)Object.assign(camera,home);
      updateClock();invalidate();
    });
    if('ResizeObserver'in window)new ResizeObserver(resize).observe(frame);
    else window.addEventListener('resize',resize);
    if('IntersectionObserver'in window)new IntersectionObserver(entries=>{
      inView=entries[0].isIntersecting;last=0;if(inView){resize();invalidate();}
    },{rootMargin:'36px'}).observe(root);
    document.addEventListener('visibilitychange',()=>{last=0;if(!document.hidden)invalidate();});
    const motionChanged=e=>{reduced=e.matches;invalidate();};
    if(media.addEventListener)media.addEventListener('change',motionChanged);else media.addListener(motionChanged);
    resize();
  }
  document.querySelectorAll('[data-local-earth]').forEach(mount);
})();
