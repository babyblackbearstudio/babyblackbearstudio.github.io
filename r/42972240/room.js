/* 貝比熊工作室的三個場景：書房、玻璃罩裡的遊戲區、抽屜裡的工具區。
   光影已事先算好存在貼圖裡，這裡只負責擺放、鏡頭、轉場，與少量會動的東西。
   座標：x 向右、y 向上、z 朝向觀眾。書房 1 單位約 1 公尺，桌面高度 = 0。 */
import * as T from '../../c/lib-88b95f2e72/three.module.min.js';
import { MeshoptDecoder as MESH } from '../../c/lib-88b95f2e72/meshopt_decoder.js';

const hero = document.getElementById('home'), canvas = document.getElementById('room');
const $ = id => document.getElementById(id);
const calm = matchMedia('(prefers-reduced-motion:reduce)');
const small = Math.min(screen.width, screen.height) < 700;
const words = window.SITE.words;
const V3 = (...a) => new T.Vector3(...a), clamp = T.MathUtils.clamp, lerp = T.MathUtils.lerp;
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/* 視角：看向哪裡(at)、從哪個方向看(dir)、一定要入鏡的寬高(box)、可左右轉多少(turn，弧度；lean 是中心偏移，書房往左轉太多時玻璃罩會擋住貝比熊的臉)。
   dist 固定時改用視野大小去配合畫面，鏡頭才不會退到場景外。
   roam 是自由探索時改用的數值（沒寫的沿用原本，轉動範圍自動放寬 1.25 倍）。 */
const TAN30 = Math.tan(15 * Math.PI / 180);
const VIEWS = {
  home:  { at: [-.03, .31, -.10], dir: [0, .15, 1], box: [1.16, 1.26], wide: [1.95, 1.44], turn: .34, lean: .08, roam: { box: [1.75, 1.7], wide: [2.7, 1.95], turn: .62, lean: .06, sway: .42 } },
  games: { at: [.1, 2.6, -4], dir: [0, .06, 13.2], dist: 13.2, box: [10.4, 5.4], wide: [11, 7.6], over: [14, 3.5], turn: .30, sway: .22, tilt: [-.06, .65, 1.1], low: 1.7 },
  tools: { at: [.1, 1.55, -2.6], dir: [0, 1.9, 11.2], dist: 11.4, box: [8.6, 4.6], wide: [9.6, 6.6], over: [11.5, 3.3], turn: .22 },
};
/* 進出時，書房鏡頭鑽進去的位置 */
const DIVE = {
  games: { at: V3(-.33, .27, .13), dir: V3(0, .12, 1).normalize(), d: .16 },
  tools: { at: V3(0, -.27, .62), dir: V3(0, 1, .30).normalize(), d: .12 },
};
const DOME = { x: -.33, z: .13, r: .243, h: .44 };
let gl;
try { gl = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: 'default' }); }
catch { gl = null; }                  // 不支援 3D：停在靜態圖，介面照常可用
window.PRELOAD.scene(gl && start());

async function start() {
  await MESH.ready;
  gl.outputColorSpace = T.LinearSRGBColorSpace;   // 貼圖已經是最終顏色，直接輸出
  gl.info.autoReset = false;
  const cam = new T.PerspectiveCamera(30, 1, .05, 90);
  // 手機：同名的 -s 小圖存在就改讀小圖（build/page.py 產生）
  const listed = new Set(window.ASSETS.map(a => a[0])), fit = name => { const s = name.replace(/(-n)?(\.\w+)$/, '-s$1$2'); return small && listed.has('assets/' + s) ? s : name; };
  const tex = async (name, mip = true) => {
    const t = new T.Texture(await window.PRELOAD.image('assets/' + fit(name))); t.needsUpdate = true;
    t.colorSpace = T.NoColorSpace; t.anisotropy = 4; if (!mip) { t.generateMipmaps = false; t.minFilter = T.LinearFilter; } return t;
  };
  const dot = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, '#fff'); r.addColorStop(.3, 'rgba(255,255,255,.45)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); return new T.CanvasTexture(c); })();
  const black = new T.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); black.needsUpdate = true;

  /* ---------- 共用的動態參數 ---------- */
  const U = { t: { value: 0 }, night: { value: 0 }, wind: { value: 0 }, gloss: { value: 0 }, air: { value: 0 }, yawn: { value: 0 }, view: { value: black }, ink: { value: 0 }, px: { value: new T.Vector3(.002, .002, 1000) }, ph: { value: 800 } };
  /* Blender 算好的書房光影（黃昏、夜晚各一張）：從算圖的鏡位投影到模型上；被擋住、背對那個鏡位的地方退回烘焙貼圖 */
  const EYES = {
    home: { n: 1.5, f: 10, crop: 0.325, m: [1,1.01644e-20,-0.000549943,0,-8.15787e-05,0.988936,-0.14834,0,0.000543858,0.14834,0.988936,0,-0.0277363,0.927428,4.01619,1], p: [1.91191,0,0,0,0,3.05905,0,0,-0.3,0,-1.35294,-1,0,0,-3.52941,0] },
    games: { n: 3, f: 90, crop: 0.225, m: [1,0,0,0,0,0.99999,-0.00454541,0,0,0.00454541,0.99999,0,0.1,2.66,9.19986,1], p: [.96,0,0,0,0,1.536,0,0,-0.12,0,-1.06897,-1,0,0,-6.2069,0] },
    tools: { n: 3, f: 40, crop: 0.225, m: [1,0,0,0,0,0.985914,-0.167253,0,0,0.167253,0.985914,0,0.1,3.45669,8.63942,1], p: [1.09649,0,0,0,0,1.75439,0,0,-0.12,0,-1.16216,-1,0,0,-6.48649,0] },
  };
  function eye(name) {
    const e = EYES[name], pv = new T.Matrix4().fromArray(e.m).invert(), pp = new T.Matrix4().fromArray(e.p), o = { u: { pm: { value: pp.clone().multiply(pv) }, pc: { value: new T.Vector3(e.m[12], e.m[13], e.m[14]) }, nf: { value: new T.Vector2(e.n, e.f) }, pd: { value: black }, pj: { value: black }, pjN: { value: black }, pk: { value: 0 }, pkN: { value: 0 }, pr: { value: new T.Vector4(0, 0, 1, 1) } } };
    // 從算圖鏡位量一次深度，之後就知道哪些面看得到
    const depth = () => {
      const rt = new T.WebGLRenderTarget(2048, 1280, { depthTexture: new T.DepthTexture(2048, 1280, T.UnsignedIntType), minFilter: T.NearestFilter, magFilter: T.NearestFilter }), c = new T.PerspectiveCamera(), sc = new T.Scene(), mt = new T.MeshBasicMaterial({ side: T.DoubleSide });
      c.matrixAutoUpdate = false; c.matrix.copy(pv).invert(); c.projectionMatrix.copy(pp); c.projectionMatrixInverse.copy(pp).invert(); c.updateMatrixWorld(true);
      for (const [g, z] of o.solid) { const m = new T.Mesh(g, mt); m.position.z = z; sc.add(m); }
      gl.setRenderTarget(rt); gl.render(sc, c); gl.setRenderTarget(null); o.u.pd.value = rt.depthTexture;
    };
    const load = async n => { const t = await tex('proj' + (name === 'home' ? '' : '_' + name) + (small ? '-s' : '') + (n ? '-n' : '') + '.webp'); if (small) o.u.pr.value.set(e.crop, 0, .65, 1); o.u[n ? 'pjN' : 'pj'].value = t; if (!n) depth(); gl.initTexture(t); const k = o.u[n ? 'pkN' : 'pk']; k.to = 1; if (n && U.night.value > .5) k.value = 1; wake(); };
    o.day = () => o.d ||= load(0).catch(() => {}); o.dark = () => o.n ||= load(1).catch(() => {}); o.solid = []; return o;
  }
  const EYE = { home: eye('home'), games: eye('games'), tools: eye('tools') };
  const NOISE = `float hash(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
    float vn(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);}`;
  const OCT = `vec3 oct(vec2 e){e=e*2.-1.;vec3 v=vec3(e,1.-abs(e.x)-abs(e.y));if(v.z<0.)v.xy=(1.-abs(v.yx))*vec2(v.x>=0.?1.:-1.,v.y>=0.?1.:-1.);return normalize(v);}`;
  /* 烤好光影的物件：黃昏／夜晚兩張貼圖混合，外加反光、微風、遠近霧氣 */
  function baked(map, o = {}) {
    const m = new T.ShaderMaterial({
      side: o.side ?? T.DoubleSide,
      defines: { ...(o.proj && { PROJ: 1 }), ...(o.sea && { SEA: 1 }), ...(o.felt && { FELT: 1 }), ...(o.cut && { CUT: o.cut.toFixed(1) }), ...(o.fog && { FOG: 1 }), ...(o.sway && { SWAY: o.sway.toFixed(4) }) },
      uniforms: { ...U, map: { value: map }, mapN: { value: black }, hasN: { value: 0 }, haze: { value: o.haze ?? 0 }, ...(o.proj && { ...o.proj.u, rest: { value: V3(0, 0, o.rest || 0) } }) },
      vertexShader: `attribute vec2 aN,aX;
        #ifdef PROJ
        uniform mat4 pm;uniform vec3 rest,pc;varying vec4 pq;varying float pf;
        #endif
        varying vec2 u;varying vec3 P,N;varying float g;uniform float t,wind;${OCT}
        void main(){u=uv;g=aX.y;vec3 p=position;
        #ifdef PROJ
        vec3 r0=position+rest;pq=pm*vec4(r0,1.);pf=dot(oct(aN),normalize(pc-r0));
        #endif
        #ifdef SWAY
        float w=aX.x*wind*SWAY;p.x+=w*(sin(t*1.15+p.x*2.+p.y*1.5)+.45*sin(t*2.6+p.x*5.+p.z*3.)+.5);p.z+=w*.5*sin(t*1.5+p.x*4.);
        #endif
        vec4 q=modelMatrix*vec4(p,1.);P=q.xyz;N=normalize(mat3(modelMatrix)*oct(aN));gl_Position=projectionMatrix*viewMatrix*q;}`,
      fragmentShader: `uniform sampler2D map,mapN,view;uniform float night,hasN,gloss,haze,t;varying vec2 u;varying vec3 P,N;varying float g;${NOISE}
        #ifdef PROJ
        uniform sampler2D pd,pj,pjN;uniform vec2 nf;uniform float pk,pkN;uniform vec4 pr;uniform vec3 pc;varying vec4 pq;varying float pf;
        float clr(vec2 q){float d=nf.x*nf.y/(nf.y-texture2D(pd,q).r*(nf.y-nf.x));return step(pq.w*.86,d);}
        float seen(vec2 q){float d=nf.x*nf.y/(nf.y-texture2D(pd,q).r*(nf.y-nf.x));return step(pq.w,d+(.0040*pq.w+.003)/max(abs(pf),.06));}
        #endif
        void main(){vec3 c=texture2D(map,u).rgb;
        #ifdef CUT
        if(P.z<CUT)discard;   // 桌面只留到遠山後面，俯瞰時山後才不會露出桌子
        #endif
        #ifdef FELT
        c*=.80+.27*vn(P*vec3(19.,26.,19.))+.17*vn(P.zxy*47.);   // 羊毛氈的毛流，轉到側面時才不會太平滑
        #endif
        vec3 n=night>0.?(hasN>.5?texture2D(mapN,u).rgb:c*vec3(.24,.30,.44)):c;
        #ifdef PROJ
        if(pk>0.){vec2 q=pq.xy/pq.w*.5+.5,e=smoothstep(vec2(0.),vec2(.06,.18),q)*smoothstep(vec2(1.),vec2(.95),q),s=(q-pr.xy)/pr.zw;float x=.0014,y=.0022;
          float w=e.x*e.y*smoothstep(0.,.03,s.x)*smoothstep(1.,.97,s.x)*smoothstep(.03,.10,abs(pf))*seen(q)*(seen(q+vec2(x,y))+seen(q+vec2(-x,y))+seen(q+vec2(x,-y))+seen(q-vec2(x,y)))*.25;w=smoothstep(.55,1.,w);
          if(w>0.&&pq.w>18.){float aw=smoothstep(.4,1.6,distance(cameraPosition,pc));if(aw>0.)w*=1.-aw*(1.-clr(q+vec2(.004,.006))*clr(q+vec2(-.004,.006))*clr(q+vec2(.004,-.006))*clr(q-vec2(.004,.006))*clr(q+vec2(0.,.003))*clr(q-vec2(0.,.003))*clr(q+vec2(0.,.009))*clr(q-vec2(0.,.009)));}   // 遠山：前景的邊緣不要印在山上，只有離開主鏡位才需要
          if(w>0.){c=mix(c,texture2D(pj,s).rgb,w*pk);n=night>0.?mix(n,texture2D(pjN,s).rgb,w*pkN):c;}}
        #endif
        c=mix(c,n,night);
        vec3 V=normalize(cameraPosition-P),M=normalize(N);if(dot(M,V)<0.)M=-M;float F=1.-max(0.,dot(M,V));
        #ifdef SEA
        if(gloss>0.&&g>.8){float a=vn(vec3(P.xz*vec2(1.1,3.2),t*.35)),b=vn(vec3(P.xz*vec2(5.,16.)+a*2.,t*.8));
          c+=gloss*(mix(vec3(.30,.25,.17),vec3(.12,.18,.30),night)*(a-.5)*.22+mix(vec3(1.,.86,.6),vec3(.7,.8,1.),night)*smoothstep(.80,.95,b)*(.10+.22*smoothstep(4.,-6.,P.z)));}
        #elif defined(FOG)
        if(gloss>0.)c+=gloss*smoothstep(.45,.9,g)*pow(F,3.)*mix(vec3(.5,.40,.26),vec3(.12,.18,.3),night);
        #endif
        #ifdef FOG
        float d=distance(cameraPosition,P);c=mix(c,mix(vec3(.80,.90,.96),vec3(.10,.17,.32),night),smoothstep(14.,40.,d)*.30);
        #endif
        c=mix(c,mix(vec3(.93,.80,.62),vec3(.10,.16,.29),night),haze);
        gl_FragColor=vec4(c,1.);}`,
    });
    return m;
  }

  /* 場景描線（ink 0–1 是比例，0 就完全不畫）：把模型翻面、沿法線往外推一點點，露出來的邊就是線。線色取自物件本身再壓深；遠的、小的東西線會變細 */
  const lines = [], showInk = m => { m.visible = state.ink > 0; if (m.visible && !m.geometry.attributes.aS) smooth(m.geometry); };
  function inked(mesh, wide, o = {}) {
    const g = mesh.geometry, b = mesh.material.uniforms, m = new T.Mesh(g, new T.ShaderMaterial({
      side: T.BackSide, defines: o.sway ? { SWAY: o.sway.toFixed(4) } : {}, uniforms: { ...U, map: b.map, mapN: b.mapN, hasN: b.hasN, wide: { value: wide }, haze: b.haze },
      vertexShader: `attribute vec3 aS;attribute vec2 aX;varying vec2 u;varying float far;uniform float t,wind,ink,wide;uniform vec3 px;
        void main(){u=uv;vec3 p=position;
        #ifdef SWAY
        float w=aX.x*wind*SWAY;p.x+=w*(sin(t*1.15+p.x*2.+p.y*1.5)+.45*sin(t*2.6+p.x*5.+p.z*3.)+.5);p.z+=w*.5*sin(t*1.5+p.x*4.);
        #endif
        vec4 q=projectionMatrix*modelViewMatrix*vec4(p,1.);vec3 n=mat3(modelViewMatrix)*aS;float l=min(1.7,wide*px.z/q.w)*mix(.45,2.,ink)*(.7+.5*smoothstep(-.6,.6,dot(n.xy,vec2(.5,-.8))));
        q.xy+=n.xy/max(length(n),.001)*px.xy*l*q.w;q.z+=.00025*q.w;far=q.w;gl_Position=q;}`,
      fragmentShader: `uniform sampler2D map,mapN;uniform float night,hasN,ink,haze;varying vec2 u;varying float far;void main(){vec3 c=texture2D(map,u,2.).rgb;c=mix(c,hasN>.5?texture2D(mapN,u,2.).rgb:c*.3,night);c=mix(c*.86,c*c*mix(.32,.30,night)+vec3(.035,.018,.012),smoothstep(0.,.7,ink)*.92+.08);
        ${o.fog ? 'c=mix(c,mix(vec3(.80,.90,.96),vec3(.10,.17,.32),night),smoothstep(12.,34.,far)*.6);' : ''}c=mix(c,mix(vec3(.93,.80,.62),vec3(.10,.16,.29),night),haze);gl_FragColor=vec4(c,1.);}` }));
    m.frustumCulled = m.visible = false; mesh.add(m); lines.push(m); if (state.ink > 0) showInk(m); return m;
  }
  // 同一個位置的頂點共用平均法線，硬邊的地方線才不會裂開
  function smooth(g) {
    const P = g.attributes.position.array, I = g.index.array, n = P.length / 3, id = new Uint32Array(n), map = new Map(), b = g.boundingBox || (g.computeBoundingBox(), g.boundingBox), k = 65535 / Math.max(b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z);
    for (let i = 0; i < n; i++) { const key = Math.round((P[i * 3] - b.min.x) * k) + Math.round((P[i * 3 + 1] - b.min.y) * k) * 65536 + Math.round((P[i * 3 + 2] - b.min.z) * k) * 4294967296; let j = map.get(key); if (j === undefined) map.set(key, j = i); id[i] = j; }
    const N = new Float32Array(n * 3);
    for (let i = 0; i < I.length; i += 3) {
      const a = id[I[i]], c = id[I[i + 1]], d = id[I[i + 2]], ux = P[c * 3] - P[a * 3], uy = P[c * 3 + 1] - P[a * 3 + 1], uz = P[c * 3 + 2] - P[a * 3 + 2], vx = P[d * 3] - P[a * 3], vy = P[d * 3 + 1] - P[a * 3 + 1], vz = P[d * 3 + 2] - P[a * 3 + 2];
      let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l;
      for (const q of [a, c, d]) { N[q * 3] += x; N[q * 3 + 1] += y; N[q * 3 + 2] += z; }
    }
    const out = new Int8Array(n * 4); for (let i = 0; i < n; i++) { const j = id[i] * 3, l = Math.hypot(N[j], N[j + 1], N[j + 2]) || 1; for (let q = 0; q < 3; q++) out[i * 4 + q] = N[j + q] / l * 127; }
    g.setAttribute('aS', new T.BufferAttribute(out, 4, true));
  }

  /* ---------- 貝比熊：卡通渲染 ----------
     原圖拆成六層、照輪廓吹成立體後貼回去。det 是細節圖：R 毛流細紋、G 落影與皺褶、B 筆觸與織紋。
     明暗兩階、交界帶一條濃色；毛流會撥動交界與頭頂高光；外輪廓用「翻面放大的殼」描線，粗細隨方向變。 */
  function makeToon(g, map, lidT, det) {
    const a = bytes(g);
    const n = g.n, q16 = new Uint16Array(a.buffer, 0, n * 4), pos = new Float32Array(n * 3), part = new Float32Array(n), geo = new T.BufferGeometry();
    for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) pos[i * 3 + k] = g.lo[k] + q16[i * 4 + k] / 65535 * (g.hi[k] - g.lo[k]); part[i] = q16[i * 4 + 3] / 1000; }
    geo.setAttribute('position', new T.BufferAttribute(pos, 3)); geo.setAttribute('part', new T.BufferAttribute(part, 1));
    geo.setAttribute('normal', new T.BufferAttribute(new Int8Array(a.buffer, n * 8, n * 4), 4, true)); geo.setAttribute('uv', new T.BufferAttribute(new Uint16Array(a.buffer, n * 12, n * 2), 2, true)); geo.setIndex(new T.BufferAttribute(new Uint16Array(a.buffer, n * 16, g.i), 1));
    const NK = V3(.006, .40, .07), u = { ...U, map: { value: map }, det: { value: det }, lidT: { value: lidT }, head: { value: new T.Matrix4() }, breath: { value: 0 }, blink: { value: 0 }, face: { value: new T.Vector2(...g.face) }, ear: { value: 0 }, gaze: { value: new T.Vector2() }, twist: { value: 0 }, paw: { value: new T.Vector2() }, lean: { value: 0 }, fx: { value: 0 }, fA: { value: black }, eyeK: { value: 0 }, mouK: { value: 0 }, mouS: { value: new T.Vector2(1, 1) }, brow: { value: new T.Vector4() }, blush: { value: 0 }, inkW: { value: 1 } };
    const VS = o => `attribute float part;uniform mat4 head;uniform float breath,ear,t,wind,inkW,twist,lean;uniform vec2 paw;varying vec2 u;varying vec3 N,P;varying float k;
      void main(){u=uv;k=part;vec3 p=position,n=normalize(normal.xyz);${o ? `float pen=mix(.62,1.18,smoothstep(-.7,.7,dot(n.xy,vec2(.5,-.86))))*(.90+.10*sin(p.x*61.+p.y*47.));p+=n*inkW*pen*(part>3.5?.0065:part>3.2?-.004:.0085);` : ''}
      if(part>.5&&part<3.5){float up=smoothstep(.93,1.02,p.y)*step(3.2,part);p.x+=up*(.010*sin(t*1.7)*(.4+wind)+.02*ear);if(part<3.2&&part!=2.)p.y+=ear*.012*smoothstep(.80,.95,p.y);p=(head*vec4(p,1.)).xyz;n=mat3(head)*n;}
      else{if(part>3.5){float a=paw.x,cs=cos(a),sn=sin(a);vec2 o=vec2(-.13,.20),z=p.xy-o;p.xy=o+vec2(cs*z.x-sn*z.y,sn*z.x+cs*z.y)+vec2(0.,paw.y);p.z+=paw.y*1.3;n.xy=vec2(cs*n.x-sn*n.y,sn*n.x+cs*n.y);}
        p.x-=lean*p.y*smoothstep(.0,.30,p.y);float w=smoothstep(.0,.5,p.y);p.y+=breath*.0055*w;p.xz*=1.+breath*.006*smoothstep(.6,.2,p.y);
        // 上半身跟著頭轉一部分，肩膀和脖子才接得上
        float a=twist*smoothstep(.02,.46,p.y),cs=cos(a),sn=sin(a);vec2 z=p.xz-vec2(.006,-.10);p.xz=vec2(.006,-.10)+vec2(cs*z.x+sn*z.y,cs*z.y-sn*z.x);n.xz=vec2(cs*n.x+sn*n.z,cs*n.z-sn*n.x);}
      vec4 q=modelMatrix*vec4(p,1.);P=q.xyz;N=normalize(mat3(modelMatrix)*n);gl_Position=projectionMatrix*viewMatrix*q;}`;
    const body = new T.Mesh(geo, new T.ShaderMaterial({ uniforms: u, vertexShader: VS(false), fragmentShader: `uniform sampler2D map,lidT,det,fA;uniform vec2 face,gaze,mouS;uniform vec4 brow;uniform float fx,eyeK,mouK,blush;
      vec4 cell(vec2 p,vec4 r){vec2 q=clamp(p,vec2(0.),r.zw);vec4 a=texture2D(fA,vec2((r.x+q.x)/1024.,1.-(r.y+q.y)/1980.));a.a*=step(length(p-q),.01);return a;}
      vec2 spin(vec2 p,vec2 o,float a){p-=o;return o+vec2(cos(a)*p.x+sin(a)*p.y,cos(a)*p.y-sin(a)*p.x);}uniform float night,blink,yawn,air,t;varying vec2 u;varying vec3 N,P;varying float k;
      void main(){vec2 S=vec2(1664.,820.);vec3 c,d=texture2D(det,u).rgb;float isHead=step(1.5,k)*step(k,2.5),tuft=step(3.2,k)*step(k,3.6),iris=0.,ringOk=1.;
      if(isHead>.5){vec2 i=vec2(u.x,1.-u.y)*S-face,m=vec2(455.,612.),e=i-m;ringOk=smoothstep(120.,190.,distance(i,vec2(470.,590.)));float f=smoothstep(1.,.30,length(e/vec2(66.,72.)));i=m+e*(1.-yawn*vec2(.12,.30)*f);
        // 眼珠跟著看的方向移動
        vec2 l1=(i-vec2(378.,497.))/vec2(40.,24.),l2=(i-vec2(597.,507.))/vec2(42.,24.);float w1=smoothstep(1.,.35,length(l1)),w2=smoothstep(1.,.35,length(l2));i-=gaze*(w1+w2);
        vec2 z=(i+face)/S;c=texture2D(map,vec2(z.x,1.-z.y)).rgb;float gl=dot(c,vec3(.333));iris=max(w1,w2)*smoothstep(.20,.30,gl)*smoothstep(.62,.50,gl);
        c+=iris*mix(vec3(.10,.065,.02),vec3(.12,.07,.02),night)*smoothstep(-.35,.6,max(l1.y*step(.01,w1),l2.y*step(.01,w2)));
        vec2 b=(vec2(u.x,1.-u.y)*S-face-vec2(300.,450.))/vec2(390.,95.);if(blink>.02&&b.x>0.&&b.x<1.&&b.y>0.&&b.y<1.){vec4 l=texture2D(lidT,vec2(b.x,1.-b.y));if(distance(i,vec2(470.,590.))>101.){float cut=blink>.95?1.:1.-smoothstep(blink*.62-.03,blink*.62+.03,b.y);c=mix(c,l.rgb,l.a*cut);iris*=1.-l.a*cut;}}
        // 換表情：先擦掉原本的眉眼口，再疊上選到的那一組
        if(fx>.5){vec2 h=vec2(u.x,1.-u.y)*S-face;vec4 a=cell((h-vec2(300.,350.))*2.,vec4(0.,0.,780.,620.));c=mix(c,a.rgb,a.a);iris=0.;
          if(blush>0.){vec2 k1=(h-vec2(350.,534.))/vec2(34.,15.),k2=(h-vec2(626.,550.))/vec2(36.,15.);float k=smoothstep(1.,.2,length(k1))+smoothstep(1.,.2,length(k2));c=mix(c,vec3(.78,.34,.27),k*blush*(.42+.16*step(.5,fract((h.x+h.y*.6)/13.))));}
          float R=step(495.,h.x);vec2 bo=mix(vec2(374.,371.),vec2(602.,379.),R),bv=mix(brow.xy,brow.zw,R),q=spin(h-vec2(0.,bv.x),bo,bv.y);a=cell((q-vec2(300.,342.))*2.,vec4(0.,1820.,780.,120.));c=mix(c,a.rgb,a.a*step(0.,(q.x-495.)*(R*2.-1.)));
          a=cell((h-gaze*.8-vec2(300.,440.))*2.,vec4(0.,620.+240.*(blink>.5?2.:eyeK),780.,239.));c=mix(c,a.rgb,a.a);
          q=(h-vec2(454.,604.))/mouS+vec2(454.,604.);a=cell((q-vec2(412.,562.))*2.,vec4(812.,216.*mouK,180.,200.));c=mix(c,a.rgb,a.a);}}
      else c=texture2D(map,u).rgb;
      vec3 n=normalize(N),V=normalize(cameraPosition-P);float lum=dot(c,vec3(.3,.59,.11)),dark=smoothstep(.42,.25,lum),fur=dark*(1.-iris),far=smoothstep(.0016,.0045,max(fwidth(u.x),fwidth(u.y))),hair=d.r-.5;
      vec3 L=normalize(mix(vec3(-.55,.50,.62),vec3(.78,.10,.45),night));
      float hl=dot(n,L)*.5+.5+hair*mix(.08*(1.-isHead),.30,dark)*(1.-far),w=fwidth(dot(n,L)*.5+.5)*.8+.008,th=mix(.40,.20,night),lit=smoothstep(th-w,th+w,hl),lit2=smoothstep(th-.17-w,th-.17+w,hl),band=(smoothstep(th-w-.07,th-w,hl)-lit*1.)*(1.-tuft);
      if(tuft>.5)lit=lit2=1.;lit*=1.-smoothstep(.38,.62,d.g+hair*.7*dark)*(tuft>.5?0.:1.);
      vec3 sh=mix(mix(vec3(.87,.71,.60),vec3(.72,.69,.82),dark),mix(vec3(.66,.47,.44),vec3(.40,.44,.66),dark),night);
      vec3 hi=mix(mix(vec3(1.05,1.01,.94),vec3(1.04,1.02,1.01),dark),vec3(1.02,.80,.58),night);
      c*=mix(sh*mix(vec3(.84,.82,.90),vec3(1.),lit2),hi,lit);c*=1.+max(0.,band)*mix(vec3(.10,-.02,-.10),vec3(.10,.08,.16),dark)*(1.-night*.5);
      c+=dark*mix(vec3(.006,.005,.005),vec3(.012,.018,.040),night);
      // 毛的筆觸、毯子的織紋
      float st=(d.b-.5)*(1.-far)*(1.-tuft);c+=fur*st*mix(vec3(.105,.10,.115),vec3(.10,.085,.09),night)*(.55+.6*lit);c*=1.+(1.-dark)*(1.-isHead)*st*.22;
      // 頭頂與耳朵的一圈毛光：位置跟著視線走，邊緣被毛流切成一撮一撮
      float ring=dot(normalize(vec3(n.x*.55,n.y,n.z)),normalize(vec3(mix(-.18,.30,night),.80,.62)+V*.25))+hair*.12,rg=smoothstep(.945,.955,ring)*smoothstep(.992,.982,ring);
      c+=ringOk*rg*fur*step(.5,k)*(1.-tuft)*mix(vec3(.075,.068,.062),vec3(.10,.06,.035),night)*(.35+.65*lit);
      float F=1.-max(0.,dot(n,V)),side=smoothstep(-.1,.35,mix(-n.x*.8+n.y*.7,n.x,night)),rw=fwidth(F)+.01,rf=F+hair*.10*dark,rim=smoothstep(.71-rw,.71+rw,rf)*side*(1.-tuft),rim2=smoothstep(.35,.95,rf)*side*(1.-tuft);
      c+=(rim+rim2*.35)*mix(mix(vec3(.13,.10,.04),vec3(.42,.29,.15),dark),mix(vec3(.16,.08,.02),vec3(.38,.20,.08),dark),night)*(.6+.4*air);
      gl_FragColor=vec4(c,1.);}` }));
    const line = new T.Mesh(geo, new T.ShaderMaterial({ side: T.BackSide, uniforms: u, vertexShader: VS(true), fragmentShader: `uniform float night;varying float k;void main(){vec3 c=k<.5?vec3(.23,.115,.065):k>3.5?vec3(.18,.10,.075):vec3(.095,.09,.10);gl_FragColor=vec4(c*mix(1.,.5,night),1.);}` }));
    const root = new T.Group(); root.add(line, body); body.frustumCulled = line.frustumCulled = false;
    const m = new T.Matrix4(), back = new T.Matrix4().makeTranslation(-NK.x, -NK.y, -NK.z), e = new T.Euler(), q = new T.Quaternion(), one = V3(1, 1, 1), at = V3(), eL = V3(-.157, .6033, .0899), eR = V3(.0723, .5909, .0941), a2 = V3(), b2 = V3(), front = V3(0, 0, 1), spin = new T.Quaternion(), LEVEL = -.012;
    // 轉頭、低頭時，兩眼連線在畫面上會跟著斜；原圖的頭本身也偏右下約 3 度。先量出目前的斜度，再補到 LEVEL，roll 才是真正看得到的歪頭角度
    const slant = (yaw, pitch) => { q.setFromEuler(e.set(pitch, yaw, 0, 'YXZ')); a2.copy(eL).sub(NK).applyQuaternion(q); b2.copy(eR).sub(NK).applyQuaternion(q); return Math.atan2(b2.y - a2.y, b2.x - a2.x); };
    return { root, u, set(o) { u.breath.value = o.breath; u.blink.value = o.blink; u.ear.value = o.ear; u.twist.value = o.yaw * .45; u.paw.value.set(o.paw || 0, o.lift || 0); const f = o.face; u.fx.value = f ? 1 : 0; if (f) { u.eyeK.value = f.eye; u.mouK.value = f.mouth; u.mouS.value.set(...(f.ms || [1, 1])); u.brow.value.set(...(f.brow || [0, 0, 0, 0])); u.blush.value = f.blush || 0; } u.gaze.value.set(o.gx ?? clamp(o.yaw * 16, -5, 5), clamp(o.pitch * 9, -1.5, 1.5)); const tilt = LEVEL + o.roll - slant(o.yaw, o.pitch), sway = o.roll * .30; u.lean.value = sway; q.setFromAxisAngle(front, tilt).multiply(spin.setFromEuler(e.set(o.pitch, o.yaw, 0, 'YXZ'))); at.copy(NK); at.x -= sway * NK.y; at.y += o.breath * .0055; m.compose(at, q, one).multiply(back); u.head.value.copy(m); } };
  }

  /* ---------- 書房 ---------- */
  const labelTex = (txt, w, h, bg, ink, px) => {
    const c = document.createElement('canvas'); c.width = 512; c.height = Math.round(512 * h / w); const g = c.getContext('2d'); if (bg) { g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height); }
    const size = Math.min(px, 440 / [...txt].length); g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `700 ${size}px "Bear Kai",serif`; g.fillText(txt, 256, c.height / 2 + size * .04);
    const t = new T.CanvasTexture(c); t.anisotropy = 4; return t;
  };
  const label = (...a) => new T.Mesh(new T.PlaneGeometry(a[1], a[2]), new T.ShaderMaterial({ uniforms: { map: { value: labelTex(...a) }, night: U.night }, vertexShader: `varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`, fragmentShader: `uniform sampler2D map;uniform float night;varying vec2 u;void main(){gl_FragColor=vec4(texture2D(map,u).rgb*mix(vec3(1.),vec3(.52,.44,.38),night),1.);}` }));
  const sprites = [];
  const glow = (scene, x, y, z, s, c, o, k = 1, kn = 1) => { const m = new T.Sprite(new T.SpriteMaterial({ map: dot, color: c, opacity: o, blending: T.AdditiveBlending, depthWrite: false, transparent: true })); m.position.set(x, y, z); m.scale.setScalar(s); m.renderOrder = 5; m.userData = { o, k, kn }; scene.add(m); sprites.push(m); return m; };
  const airy = [];   // 光線與灰塵，關掉時不畫
  /* 光裡的灰塵：中心會寫入深度，焦點內的灰塵清楚，焦點外的跟著景深變成柔光點 */
  const dust = (scene, n, lo, hi, size, op) => {
    const p = new Float32Array(n * 3), s = new Float32Array(n); for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) p[i * 3 + k] = Math.random(); s[i] = Math.random() * 6.28; }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(p, 3)); g.setAttribute('s', new T.BufferAttribute(s, 1));
    const m = new T.Points(g, new T.ShaderMaterial({ transparent: true, blending: T.AdditiveBlending, uniforms: { ...U, lo: { value: V3(...lo) }, box: { value: V3(...hi).sub(V3(...lo)) }, size: { value: size }, op: { value: op } },
      vertexShader: `attribute float s;uniform float t,ph,size;uniform vec3 lo,box;varying float k;void main(){vec3 q=fract(position+vec3(.018*sin(t*.3+s),t*(.006+.005*sin(s*3.)),.014*cos(t*.23+s*2.)));vec3 e=smoothstep(vec3(0.),vec3(.12),q)*smoothstep(vec3(1.),vec3(.88),q);
        k=e.x*e.y*e.z*(.45+.55*sin(t*.7+s*5.)*sin(t*.31+s));vec4 v=modelViewMatrix*vec4(lo+box*q,1.);gl_Position=projectionMatrix*v;gl_PointSize=clamp(size*(.6+.4*sin(s*7.))*projectionMatrix[1][1]*ph*.5/gl_Position.w,1.5,14.);}`,
      fragmentShader: `uniform float air,op,night;varying float k;void main(){float d=length(gl_PointCoord-.5)*2.,a=smoothstep(1.,.15,d)*max(k,0.)*air*op;if(a<.03)discard;gl_FragColor=vec4(vec3(1.,.90,.70)*a*(1.-.5*night),1.);}` }));
    m.frustumCulled = false; m.renderOrder = 7; scene.add(m); airy.push(m); return m;
  };
  /* 斜射的光束：一片片面向鏡頭的柔光 */
  const beams = (scene, list, dir, len, col, colN) => {
    const D = V3(...dir).normalize(), g = new T.BufferGeometry(), P = [], X = [], I = [];
    list.forEach(([x, y, z, w, a], i) => { for (const [s, e] of [[-1, 0], [1, 0], [-1, 1], [1, 1]]) { P.push(x + D.x * len * e, y + D.y * len * e, z + D.z * len * e); X.push(s, e, w, a); } I.push(i * 4, i * 4 + 1, i * 4 + 3, i * 4, i * 4 + 3, i * 4 + 2); });
    g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('q', new T.Float32BufferAttribute(X, 4)); g.setIndex(I);
    const m = new T.Mesh(g, new T.ShaderMaterial({
      uniforms: { ...U, D: { value: D }, col: { value: new T.Color(col) }, colN: { value: new T.Color(colN) } }, transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending,
      vertexShader: `attribute vec4 q;varying vec4 v;varying vec3 P;uniform vec3 D;void main(){v=q;vec3 s=normalize(cross(D,cameraPosition-position));P=position+s*q.x*q.z*(1.+.35*q.y);gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);}`,
      fragmentShader: `uniform float air,night,t;uniform vec3 col,colN;varying vec4 v;varying vec3 P;${NOISE}void main(){float a=(.45*pow(max(0.,1.-v.x*v.x),1.6)+.55*smoothstep(1.,.90,abs(v.x+.05*sin(v.y*9.))))*smoothstep(0.,.22,v.y)*smoothstep(1.,.45,v.y);
        a*=.72+.5*vn(P*vec3(3.,3.,3.)/max(1.,v.z*4.)+vec3(t*.05,-t*.03,t*.04));gl_FragColor=vec4(mix(col,colN,night)*a*v.w*air,1.);}`,
    })); m.frustumCulled = false; m.renderOrder = 6; scene.add(m); airy.push(m); return m;
  };
  const state = { bear: 1, time: 0, air: 1, gloss: 1, wind: 1, lens: 1, mood: 0, ink: .10 };   // ink：場景描線比例 0–1
  const INK = { win: .0042, desk: .0032, dome: .0012, drawer: .0032, cloud: .0012, near: .010, train: .010, boat: .008, items: .016, box: .012 };
  const parts = ['wall', 'win', 'desk', 'dome', 'drawer', 'cloud'];
  const [{ GEO }, { TOON }, view, bearT, blinkT, toonT, detT, ...maps] = await Promise.all([
    window.PRELOAD.module('geo.js'), window.PRELOAD.module('geo-bear.js'), tex('view.webp'), tex('bear.webp'), tex('blink.png'), tex('toon.webp'), tex('toon-d.webp'), ...parts.map(p => tex(`bake-${p}.webp`)),
    document.fonts.load('700 60px "Bear Kai"', words.plate + words.tag + words.stand).catch(() => {})]);
  U.view.value = view;
  const M = {};
  const home = { scene: new T.Scene(), clear: '#4c6d60', clearN: '#0d1620' };
  parts.forEach((p, i) => { M[p] = new T.Mesh(unpack(GEO[p]), baked(maps[i], { proj: p !== 'cloud' && EYE.home, rest: p === 'drawer' ? -.285 : 0, sway: p === 'win' ? .035 : p === 'desk' ? .012 : 0 })); M[p].userData.key = 'bake-' + p; home.scene.add(M[p]); if (INK[p]) inked(M[p], INK[p], { sway: p === 'win' ? .035 : p === 'desk' ? .012 : 0 }); });

  EYE.home.solid = parts.filter(p => p !== 'cloud').map(p => [M[p].geometry, p === 'drawer' ? -.285 : 0]);
  const out = new T.Mesh(new T.PlaneGeometry(4.6, 2.875), new T.ShaderMaterial({ uniforms: { ...U, map: { value: view } }, vertexShader: `varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `uniform sampler2D map;uniform float night,air,t;varying vec2 u;${NOISE}void main(){vec3 c=texture2D(map,u).rgb;
      if(night>0.){float l=dot(c,vec3(.3,.6,.1));vec3 n=vec3(l)*mix(vec3(.13,.20,.36),c,.25);vec2 q=u*vec2(320.,200.);float s=step(.9965,hash(vec3(floor(q),1.)))*smoothstep(.5,.1,length(fract(q)-.5))*smoothstep(.56,.75,u.y);n+=s*(.6+.4*sin(t*2.+q.x));
        float m=distance(u*vec2(1.6,1.),vec2(.33*1.6,.80));n+=vec3(1.,.95,.8)*(smoothstep(.030,.027,m)+.20*exp(-m*9.));c=mix(c,n,night);}gl_FragColor=vec4(c,1.);}` }));
  out.position.set(.1, .40, -3.4); home.scene.add(out);

  const bear = makeToon(TOON, toonT, blinkT, detT); bear.root.position.set(.055, -.05, -.56); home.scene.add(bear.root);
  // 原圖平面版，留著比較
  const flatU = { map: { value: bearT }, lid: { value: blinkT }, t: U.t, blink: { value: 0 }, night: U.night };
  const fg = new T.PlaneGeometry(.835, 1, 24, 28); fg.translate(0, .5, 0);
  const flat = new T.Mesh(fg, new T.ShaderMaterial({ uniforms: flatU, transparent: true,
    vertexShader: `uniform float t;varying vec2 u;void main(){u=uv;vec3 p=position;float a=length((uv-vec2(.53,.66))/vec2(.5,.36)),b=length((uv-vec2(.5,.1))/vec2(.62,.42));
      p.z+=.13*sqrt(max(0.,1.-a*a))+.09*sqrt(max(0.,1.-b*b))*smoothstep(.55,.2,uv.y);float br=sin(t*1.35);p.y*=1.+.007*br;p.x*=1.+.004*br*smoothstep(.6,.1,uv.y);p.x+=sin(t*.52)*.012*uv.y*uv.y;gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
    fragmentShader: `uniform sampler2D map,lid;uniform float blink,night;varying vec2 u;void main(){vec4 c=texture2D(map,u);if(c.a<.02)discard;vec2 q=(vec2(u.x*808.,(1.-u.y)*968.)-vec2(180.,338.))/vec2(390.,95.);
      if(q.x>0.&&q.x<1.&&q.y>0.&&q.y<1.){vec4 l=texture2D(lid,vec2(q.x,1.-q.y));c.rgb=mix(c.rgb,l.rgb,l.a*blink);}float side=smoothstep(.95,.05,u.x);
      c.rgb*=mix(vec3(.80,.74,.70),vec3(1.05,.99,.90),side*.65+.35*u.y);c.rgb*=mix(.72,1.,smoothstep(.0,.26,u.y))*mix(vec3(1.),vec3(.42,.42,.5),night);gl_FragColor=c;}` }));
  flat.position.set(.055, -.05, -.50); flat.renderOrder = 1; home.scene.add(flat);

  // 桌板與抽屜之間的縫：抽屜內側的貼圖是打開時的亮度，關著時不該透光
  const lip = new T.Mesh(new T.PlaneGeometry(1.29, .024), new T.MeshBasicMaterial({ color: '#2a180d' })); lip.position.set(0, -.061, .394); home.scene.add(lip);

  const glassMat = new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, uniforms: U,
    vertexShader: `varying vec3 n,v,w;void main(){vec4 p=modelViewMatrix*vec4(position,1.);n=normalMatrix*normal;v=-p.xyz;w=normalize(mat3(modelMatrix)*normal);gl_Position=projectionMatrix*p;}`,
    fragmentShader: `uniform float night;varying vec3 n,v,w;void main(){vec3 N=normalize(n),V=normalize(v);float f=1.-abs(dot(N,V));float a=.035+.62*pow(f,3.2);float az=atan(w.x,w.z),el=w.y;
      float s=smoothstep(.10,.03,abs(az+.86))*smoothstep(-.05,.0,el)*smoothstep(.86,.5,el);s+=.55*smoothstep(.035,.0,abs(az+.66))*smoothstep(-.05,.0,el)*smoothstep(.8,.45,el);s+=.25*smoothstep(.09,.0,abs(az-1.02))*smoothstep(-.05,.0,el)*smoothstep(.7,.3,el);
      a+=gl_FrontFacing?.42*s*(1.-.6*night):.0;gl_FragColor=vec4(mix(mix(vec3(1.,.93,.80),vec3(1.),s),vec3(.55,.66,.85),night*.8),clamp(a*(1.-.35*night),0.,.8));}` });
  const shine = new T.Scene();   // 桌上的玻璃罩等景深算完才疊上去，輪廓與反光清楚，後面失焦的東西也不會露出清楚的碎塊
  const glass = (into, x, y, z, r, h) => {
    const p = [], k = h - r * .92; p.push(new T.Vector2(r * 1.03, 0), new T.Vector2(r, .008));
    for (let i = 0; i <= 26; i++) { const a = i / 26 * Math.PI / 2; p.push(new T.Vector2(Math.max(1e-4, r * Math.cos(a)), k + r * .92 * Math.sin(a))); }
    const m = new T.Mesh(new T.LatheGeometry(p, 64), glassMat); m.position.set(x, y, z); m.renderOrder = 4;
    const knob = new T.Mesh(new T.SphereGeometry(r * .09, 20, 14), glassMat); knob.position.y = h + r * .07; m.add(knob); into.add(m); return m;
  };
  glass(shine, DOME.x, .046, DOME.z, DOME.r, DOME.h); glass(home.scene, 1.5, .962, -1.245, .103, .235);
  const plate = label(words.plate, .118, .028, '#f1dcab', '#4a2a12', 100); plate.position.set(-.33, .0178, .3995); home.scene.add(plate);
  const tag = label(words.tag, .146, .058, '#f1dcab', '#4a2a12', 130); tag.position.set(0, -.19, .7235); M.drawer.add(tag);

  /* 小火車：四節車廂沿高架橋開過村子，開到兩端就收進去 */
  const train = (() => {
    const R = [-0.4754,0.2637,-0.4512,0.2474,-0.4269,0.2323,-0.4027,0.2185,-0.3785,0.2065,-0.3542,0.1963,-0.33,0.1882,-0.3058,0.1823,-0.2815,0.1784,-0.2573,0.1764,-0.2331,0.1762,-0.2088,0.1775,-0.1846,0.1799,-0.1604,0.183], n = R.length / 2, D = [0]; for (let i = 1; i < n; i++) D.push(D[i - 1] + Math.hypot(R[i * 2] - R[i * 2 - 2], R[i * 2 + 1] - R[i * 2 - 1]));
    const L = D[n - 1], car = .040, gap = .0035, all = 4 * car + 3 * gap, at = s => { s = clamp(s, 0, L); let i = 1; while (i < n - 1 && D[i] < s) i++; const k = (s - D[i - 1]) / (D[i] - D[i - 1]); return [lerp(R[i * 2 - 2], R[i * 2], k), lerp(R[i * 2 - 1], R[i * 2 + 1], k)]; };
    // 每一層：半寬、下緣、上緣、顏色、暗面
    const Q = [[.0056, -.0050, .0060, [.36, .22, .14]], [.0040, -.0005, .0048, [1, .97, .90]], [.0043, -.0040, -.0005, [.93, .42, .10]], [.0046, .0010, .0031, [.22, .28, .33]]], P = [], C = [], I = [], S = [];
    const slab = (q, c, a, b) => { const m = 4, o = P.length / 3, [w, z0, z1, col] = Q[q]; for (let i = 0; i <= m; i++) for (const [y, z] of [[-w, z0], [w, z0], [w, z1], [-w, z1]]) { P.push(0, 0, 0); S.push([c, a + (b - a) * i / m, y, z, q]); const k = z === z1 ? 1 : y > 0 ? .92 : .74; C.push(col[0] * k, col[1] * k, col[2] * k); }
      for (let i = 0; i < m; i++) for (let k = 0; k < 4; k++) { const e = o + i * 4, j = (k + 1) % 4; I.push(e + k, e + j, e + 4 + j, e + k, e + 4 + j, e + 4 + k); } const e = o + m * 4; I.push(o, o + 2, o + 1, o, o + 3, o + 2, e, e + 1, e + 2, e, e + 2, e + 3); };
    for (let c = 0; c < 4; c++) { slab(0, c, -.0012, car + .0012); slab(1, c, 0, car); slab(2, c, 0, car); for (let i = 0; i < 5; i++) slab(3, c, car * (i + .18) / 5, car * (i + .82) / 5); }
    const g = new T.BufferGeometry(), pa = new T.Float32BufferAttribute(P, 3); g.setAttribute('position', pa); g.setAttribute('c', new T.Float32BufferAttribute(C, 3)); g.setAttribute('q', new T.Float32BufferAttribute(S.map(s => s[4]), 1)); g.setIndex(I);
    const m = new T.Mesh(g, new T.ShaderMaterial({ side: T.DoubleSide, uniforms: U, vertexShader: `attribute vec3 c;attribute float q;varying vec3 k;varying float w;void main(){k=c;w=step(2.5,q);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);if(q<.5)gl_Position.z+=.0009*gl_Position.w;}`, fragmentShader: `uniform float night;varying vec3 k;varying float w;void main(){gl_FragColor=vec4(mix(k,mix(k*vec3(.40,.44,.60),vec3(1.,.80,.42),w),night),1.);}` }));
    m.frustumCulled = false; m.visible = false; home.scene.add(m);
    return u => { m.visible = u > 0 && u < 1; if (!m.visible) return; const head = u * (L + all); for (let i = 0; i < S.length; i++) { const [c, a, y, z] = S[i], s = clamp(head - c * (car + gap) - car + a, 0, L), p = at(s), b = at(s + .004), d = at(s - .004), dx = b[0] - d[0], dz = b[1] - d[1], l = Math.hypot(dx, dz) || 1, on = head - c * (car + gap) > .001 && head - c * (car + gap) - car < L - .001 ? 1 : 0; pa.setXYZ(i, p[0] - dz / l * y * on, .0897 + z * on, p[1] + dx / l * y * on); } pa.needsUpdate = true; };
  })();

  const steam = new T.Mesh(new T.PlaneGeometry(.085, .2), new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: U, vertexShader: `varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `uniform float t,night;varying vec2 u;float w(float o){float x=.5+.16*sin(u.y*7.-t*1.1+o)*u.y+.07*sin(u.y*15.-t*1.7+o*2.);return smoothstep(.13*(.4+u.y),.0,abs(u.x-x));}
      void main(){float a=(w(0.)+.6*w(2.4))*smoothstep(0.,.18,u.y)*smoothstep(1.,.35,u.y);gl_FragColor=vec4(1.,.96,.88,a*mix(.26,.14,night));}` }));
  steam.position.set(.30, .185, .13); steam.renderOrder = 3; home.scene.add(steam);
  const beacon = glow(home.scene, -.171, .118, .204, .05, '#ffd58a', .7);
  glow(home.scene, .715, .465, -.03, .34, '#ffb45e', .34, 1, 2.2);
  const airGlow = [glow(home.scene, -.55, .72, -1.2, 1.9, '#ffd9a6', .12, 1, .0), glow(home.scene, .35, .75, -1.2, 1.4, '#ffe6c0', .06, 1, .0)];
  beams(home.scene, [[-1.55, 1.42, .55, .085, .30], [-1.22, 1.45, .50, .10, .36], [-.86, 1.47, .46, .085, .28], [-.42, 1.50, .40, .07, .18]], [.62, -.46, -.72], 2.6, '#ffd6a0', '#16233c');
  dust(home.scene, 70, [-1.4, .05, -.9], [1.0, 1.2, .55], .012, .9);
  home.step = dt => {
    M.cloud.position.set(.012 * Math.sin(U.t.value * .22), .004 * Math.sin(U.t.value * .6), .006 * Math.cos(U.t.value * .2));
    train(actT / 4.6); beacon.userData.o = .35 + .45 * Math.max(0, Math.sin(U.t.value * 1.6));
  };

  /* ---------- 遊戲區、工具區：開場時由 warm() 全部搭好 ---------- */
  const skyDome = (frag, r = 70) => { const m = new T.Mesh(new T.SphereGeometry(r, 48, 32), new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, uniforms: U, vertexShader: `varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`, fragmentShader: `uniform float night,t,air;varying vec3 d;${NOISE}void main(){vec3 n=normalize(d);vec3 c;${frag}gl_FragColor=vec4(c,1.);}` })); m.renderOrder = -10; return m; };
  // 不會變的天空先畫成一張環景圖，之後每格只要貼圖，不必重算水彩紋
  const paperSky = frag => {
    const rt = new T.WebGLRenderTarget(1536, 768, { depthBuffer: false, wrapS: T.RepeatWrapping }), sc = new T.Scene(); sc.add(new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({ depthTest: false, uniforms: { night: { value: 0 } }, vertexShader: `varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}`, fragmentShader: `uniform float night;varying vec2 u;${NOISE}void main(){float a=(u.x-.5)*6.2831853,b=(u.y-.5)*3.1415927;vec3 n=vec3(sin(a)*cos(b),sin(b),-cos(a)*cos(b)),c;${frag}gl_FragColor=vec4(c,1.);}` })));
    gl.setRenderTarget(rt); gl.render(sc, flatCam); gl.setRenderTarget(null);
    const m = skyDome(`float a=atan(n.x,-n.z);c=texture2D(sky,vec2(a/6.2831853+.5,asin(clamp(n.y,-1.,1.))/3.1415927+.5)).rgb;c=mix(c,c*vec3(.16,.22,.36),night);`); m.material.uniforms = { ...U, sky: { value: rt.texture } }; m.material.fragmentShader = 'uniform sampler2D sky;' + m.material.fragmentShader; return m;
  };
  const MOVING = ['train', 'boat', 'key'];   // 會動的東西不貼底圖
  async function loadZone(name, file, keys, opt) {
    const P = k => !MOVING.includes(k) && EYE[name];
    const [{ GEO }, ...ms] = await Promise.all([window.PRELOAD.module(file), ...keys.map(k => tex(`bake-${k}.webp`))]);
    const z = { scene: new T.Scene(), M: {} };
    keys.forEach((k, i) => { const m = new T.Mesh(unpack(GEO[k]), baked(ms[i], { ...opt(k), proj: P(k) })); m.userData.key = 'bake-' + k; m.frustumCulled = false; if (INK[k]) inked(m, INK[k], opt(k)); z.M[k] = m; z.scene.add(m); if (P(k)) EYE[name].solid.push([m.geometry, 0]); });
    return z;
  }
  const BUILD = {
    async games() {
      const [z, hang] = await Promise.all([loadZone('games', 'geo-games.js', ['far', 'near', 'land', 'green', 'out', 'table', 'train', 'boat', 'key'], k => ({ fog: 0, sea: k === 'far', felt: k === 'land', cut: k === 'table' ? -26 : 0, sway: k === 'green' ? .10 : 0 })), tex('hang.webp')]);
      z.clear = '#a9d0e8'; z.clearN = '#0f1c33'; const s = z.scene;
      // 天空是一張水彩染過的背景紙；視線往下看出桌面時接回木頭色
      s.add(paperSky(`float w=vn(n*3.2)*.5+vn(n*7.+3.)*.27+vn(n*15.)*.14+vn(n*31.)*.09,e=n.y+w*.20;c=mix(vec3(.953,.902,.812),vec3(.749,.867,.894),smoothstep(.10,.23,e));c=mix(c,vec3(.435,.690,.839),smoothstep(.23,.54,e));c*=.985+.03*vn(n*160.);c=mix(c,vec3(.55,.38,.25),smoothstep(-.26,-.40,n.y));c=mix(c,mix(vec3(.10,.17,.33),vec3(.04,.07,.15),smoothstep(-.02,.5,n.y)),night);`));
      const lamp = glow(s, 3.45, 2.22, -.62, 1.3, '#ffdc96', .8, 1, 1.6), sway = hung(s, hang);
      beams(s, [[-13, 13, -2, .9, .12], [-9.5, 13.6, -4, 1.2, .13], [-5, 14, -7, 1.0, .10]], [.80, -.62, -.42], 22, '#ffe3b0', '#1b2c4c'); dust(s, 70, [-6, .8, -4], [6, 5.5, 5], .062, .85);
      // 發條鑰匙跟著火車走，自己慢慢轉
      const { train, key, boat } = z.M, kb = key.geometry.boundingBox || (key.geometry.computeBoundingBox(), key.geometry.boundingBox), kc = kb.getCenter(V3()), wind = new T.Group(); wind.position.set(kc.x, 0, kc.z); key.position.set(-kc.x, 0, -kc.z); wind.add(key); train.add(wind);
      // 船底的影子
      for (const [x, y, w] of [[.35, -1.7, .95], [1.55, -3.7, .7], [3.3, 1.35, .85]]) { const m = new T.Mesh(new T.PlaneGeometry(w * 1.5, w * .62), new T.MeshBasicMaterial({ map: dot, color: '#0b4255', transparent: true, opacity: .55, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.position.set(x + .12, .012, y + .04); s.add(m); }
      z.step = dt => { const t = U.t.value; train.position.x = ((t * 1.3 + 29) % 58) - 29; wind.rotation.y = t * 1.6; boat.position.y = .02 * Math.sin(t * 1.1); boat.rotation.z = .006 * Math.sin(t * .9); lamp.userData.o = .30 + .5 * Math.max(0, Math.sin(t * 1.2)); sway(t); };
      return z;
    },
    async tools() {
      const z = await loadZone('tools', 'geo-tools.js', ['items', 'box'], () => ({ fog: 0 })); z.clear = '#5f8a78'; z.clearN = '#0c1019'; const s = z.scene;
      s.add(skyDome(`float e=n.y;c=mix(vec3(.30,.47,.40),vec3(.52,.68,.60),smoothstep(-.05,.6,e));c=mix(c,vec3(.93,.72,.50),smoothstep(-.10,-.20,e));c=mix(c,mix(vec3(.05,.05,.07),vec3(.30,.40,.62),smoothstep(.2,.9,e)),night);`));
      if (!window.SITE.tools.length) { const p = label(words.stand, .93, .155, '#f1dcab', '#4a2a12', 60); p.position.set(.15, .125, -.49); s.add(p); }   // 有工具上架後就不掛「準備中」
      const lens = new T.Mesh(new T.CircleGeometry(1.02, 48), new T.MeshBasicMaterial({ color: '#fff3da', transparent: true, opacity: .13, depthWrite: false, side: T.DoubleSide })); lens.position.set(6, 1.75, -2.3); lens.rotation.set(-.17, -.45, 0, 'YXZ'); s.add(lens);
      beams(s, [[2.3, 8.6, 1.9, 1.5, .22], [1.7, 8.8, 1.2, .8, .14]], [-.27, -1, -.50], 10, '#ffdcae', '#ffb867'); beams(s, [[5.5, 8, 3.5, .8, .14], [-.5, 8.4, 2.4, .7, .09]], [-.42, -.95, -.52], 10.5, '#ffdcae', '#243a5e'); dust(s, 90, [-5, .1, -6], [5, 6, 4], .058, .85);
      z.step = () => {}; return z;
    },
  };
  /* 用細線吊著的棉花雲與紙海鷗：去背圖貼在平面上，像鐘擺一樣輕輕晃。[x, y, z, 寬, 高, 圖上的位置, 兩條線離中心多遠, 晃的幅度] */
  const HANG = [[-6.6, 7.0, -14.5, .95, 0, 0], [-1.3, 8.1, -17.6, .62, 1, 0], [3.6, 7.5, -15, .72, 0, 1], [11.4, 7.3, -15.2, .95, 1, 1]].map(([x, y, z, s, i, j]) => [x + .05 * s, y + .2 * s, z, s * 5, s * 3.125, [i / 2, 1 - (j + 1) * .3125, .5, .3125], [-.8 * s, .8 * s], .010])
    .concat([[-.6, 4.7, -8.2, .34], [.55, 5.3, -8.8, .27], [-2, 5.5, -9.2, .24]].map(([x, y, z, s], i) => [x, y, z, s * 2.4, s * 1.5, [i * 340 / 1024, 1 - 900 / 1024, 320 / 1024, 200 / 1024], [0], .022]));
  function hung(scene, map) {
    const TOP = 26, cloth = new T.ShaderMaterial({ transparent: true, side: T.DoubleSide, uniforms: { ...U, map: { value: map } }, vertexShader: `varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`, fragmentShader: `uniform sampler2D map;uniform float night;varying vec2 u;void main(){vec4 c=texture2D(map,u);if(c.a<.04)discard;gl_FragColor=vec4(c.rgb*mix(vec3(1.),vec3(.28,.34,.50),night),c.a);}` });
    const cord = new T.MeshBasicMaterial({ color: '#f6efe0', side: T.DoubleSide }), list = HANG.map(([x, y, z, w, h, [u, v, a, b], cords, k], i) => {
      const g = new T.PlaneGeometry(w, h), q = g.attributes.uv, o = new T.Group(); for (let n = 0; n < q.count; n++) q.setXY(n, u + q.getX(n) * a, v + q.getY(n) * b);
      const m = new T.Mesh(g, cloth); m.position.y = y - TOP; m.renderOrder = 2; o.add(m);
      for (const c of cords) { const l = new T.Mesh(new T.PlaneGeometry(cords.length > 1 ? .036 : .016, TOP - y), cord); l.position.set(c, (y - TOP) / 2 + (cords.length > 1 ? .10 * w : .02), -.02); o.add(l); }
      o.position.set(x, TOP, z); scene.add(o); return [o, k, i * 1.7, .26 + .05 * (i % 3) + (cords.length < 2 ? .5 : 0)];
    });
    return t => { for (const [o, k, p, f] of list) { o.rotation.z = k * U.wind.value * Math.sin(t * f + p); } };
  }
  const Z = { home }, loading = {};
  const need = name => loading[name] ||= BUILD[name]().then(async z => { Z[name] = z; EYE[name].day(); if (nightOn) await dress(z.scene); z.step(0); gl.compile(z.scene, cam); return z; });

  /* ---------- 夜晚貼圖：打開才下載 ---------- */
  const nightTex = {}; let nightOn = false;
  async function dress(scene) {
    const jobs = []; scene.traverse(o => { const k = o.userData.key, u = o.material?.uniforms; if (k && u?.hasN) jobs.push((nightTex[k] ||= tex(k + '-n.webp').then(t => t)).then(t => { u.mapN.value = t; u.hasN.value = 1; }, () => {})); });
    for (const k in Z) if (Z[k].scene === scene) jobs.push(EYE[k].dark());
    await Promise.all(jobs);
  }

  /* ---------- 鏡頭 ---------- */
  let roam = false, pan = null, actT = 0, W = 1, H = 1, active = 'home', dpr = Math.min(devicePixelRatio || 1, 2), open = 0, openT = 0, yaw = 0, yawT = 0, tilt = 0, tiltT = 0;
  let talk = null; const say = $('say'), sayText = say.querySelector('p');
  const cur = { at: V3(), dir: V3(0, 0, 1), d: 3, cx: 0, cy: 0, tan: TAN30 };
  const copy = g => ({ at: g.at.clone(), dir: g.dir.clone(), d: g.d, cx: g.cx, cy: g.cy, tan: g.tan });
  const set = g => { cur.at.copy(g.at); cur.dir.copy(g.dir); cur.d = g.d; cur.cx = g.cx; cur.cy = g.cy; cur.tan = g.tan; };
  const blend = (a, b, e, k = e) => { cur.at.lerpVectors(a.at, b.at, k); cur.dir.lerpVectors(a.dir, b.dir, k).normalize(); cur.d = a.d * (b.d / a.d) ** e; cur.cx = lerp(a.cx, b.cx, e); cur.cy = lerp(a.cy, b.cy, e); cur.tan = lerp(a.tan, b.tan, e); };
  const sideways = () => W > H * 1.1 && (W >= 900 || H <= 520);
  // 文字以外、可以放主角的畫面範圍（用 offset 量，不受面板滑動動畫影響）
  const box = el => ({ l: el.offsetLeft, t: el.offsetTop, r: el.offsetLeft + el.offsetWidth, b: el.offsetTop + el.offsetHeight });
  const broad = p => p.r - p.l > W * .5;   // 面板橫跨大半個畫面：場景放在面板上方，用 VIEWS 的 over 拉近，左右可以裁切
  function freeRect(name) {
    if (roam) return [0, 0, W, H];
    if (name === 'home') { const a = box($('intro')), c = box($('card')); return sideways() ? [Math.max(a.r, c.r) + 10, 44, W - 10, H - 12] : [6, a.b + 4, W - 6, c.t - 6]; }
    const p = box($('zone-' + name)); return sideways() && !broad(p) ? [p.r + 10, 46, W - 10, H - 10] : [0, 46, W, p.t + 14];
  }
  function goal(name) {
    const v = roam ? { ...VIEWS[name], ...VIEWS[name].roam } : VIEWS[name], [x0, y0, x1, y1] = freeRect(name), [bw, bh] = !sideways() ? v.box : v.over && !roam && broad(box($('zone-' + name))) ? v.over : v.wide;
    const ppu = Math.min((x1 - x0) / bw, Math.max(120, y1 - y0) / bh), dir = V3(...v.dir).normalize();
    const at = V3(...v.at); if (v.low && !roam && !sideways()) at.y = v.low;   // 手機有清單時，畫面往下移，多露一點水面
    return { at, dir, d: v.dist ?? H / (2 * ppu * TAN30), tan: v.dist ? H / (2 * ppu * v.dist) : TAN30, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
  }
  /* 自由探索：收起所有文字與清單，鏡頭重新對準整個畫面，可轉的角度也放寬 */
  const wideOf = k => roam ? VIEWS[active].roam?.[k] ?? (VIEWS[active][k] || 0) * 1.25 : VIEWS[active][k] || 0;
  const turnOf = () => wideOf('turn'), swayOf = () => (wideOf('sway') || turnOf()) * DRIFT.reach;   // turn 是拖曳的範圍，sway 是自動來回轉的範圍；tilt 是 [最低, 最高, 拖曳靈敏度]
  /* 沒有拖曳時，鏡頭自己慢慢來回繞著場景轉；按住就停，放手後從停下的角度接著轉 */
  const DRIFT = { lap: 46, reach: .72, rise: .022, rest: 1.4 }, drift = { k: 0, p: 0, dy: -VIEWS.home.lean, dt: 0, at: 0, way: 1 };
  const lean = () => wideOf('lean'), riseOf = p => DRIFT.rise * Math.sin(p * 1.7);
  const level = () => { yawT = tiltT = 0; drift.p = drift.dt = 0; drift.dy = -lean(); };
  function letGo() { const a = swayOf(), y = yawT - lean(), q = Math.asin(clamp(y / a, -1, 1)); drift.p = drift.way > 0 ? q : Math.PI - q; drift.dy = y - a * Math.sin(drift.p); drift.dt = tiltT - riseOf(drift.p); drift.at = U.t.value + DRIFT.rest; drift.k = 0; }
  let aim = false; hero.addEventListener('pointerover', e => { aim = e.pointerType === 'mouse' && !!e.target.closest?.('.spot,.pin'); }); hero.addEventListener('pointerleave', () => { aim = false; });   // 游標停在標籤或觀察點上時先不轉，才好點
  function wander(dt) {
    const go = !(aim || down || pinch || tr || talk || calm.matches) && U.t.value >= drift.at; drift.k += ((go ? 1 : 0) - drift.k) * (1 - Math.exp(-dt * 1.4)); if (!go) return;
    drift.p += dt * drift.k * Math.PI * 2 / DRIFT.lap / Math.max(1, zoom.to); const f = Math.exp(-dt * .09 * drift.k); drift.dy *= f; drift.dt *= f;
    yawT = lean() + swayOf() * Math.sin(drift.p) + drift.dy; tiltT = riseOf(drift.p) + drift.dt;
  }
  function free(v, now) {
    if (v === roam) return; roam = v; hush(); unzoom(now); level(); hero.classList.toggle('roam', v); document.documentElement.classList.toggle('roaming', v); for (const o of spots) { o.el.disabled = !v; o.el.setAttribute('aria-hidden', !v); } if (v) scrollTo({ top: 0, behavior: 'instant' });
    const b = $('roam'); b.title = v ? words.show : words.roam; b.setAttribute('aria-label', b.title); zoomLimit();
    if (tr) { if (tr.phase === 'in') tr.b = goal(active); } else if (now || calm.matches) set(goal(active)); else pan = { a: copy(cur), b: goal(active), t: 0 }; wake();
  }
  const dive = name => ({ ...DIVE[name], cx: W / 2, cy: H / 2, tan: TAN30 });
  const arrive = (name, g) => { const s = copy(g); if (name === 'games') { s.at.y += 2.6; s.dir.y += .22; s.dir.normalize(); s.tan *= 1.35; } else { s.at.y += .4; s.dir.set(0, 1, .55).normalize(); s.d *= .9; s.tan *= 1.2; } return s; };

  /* ---------- 縮放：放大的是取景框，不是把鏡頭推進去，所以不會穿過物件，也看不到布景邊緣 ---------- */
  const ZOOM = { home: [1, 3], games: [.8, 3], tools: [.85, 2.8] };
  const zoom = { z: 1, to: 1, x: 0, y: 0, tx: 0, ty: 0 };   // x,y：取景中心離原本中心多遠（未縮放的畫面像素）
  function zoomLimit() {
    const [x0, y0, x1, y1] = freeRect(active), k = Math.max(0, 1 - 1 / zoom.to), w = (x1 - x0) / 2 * k, h = (y1 - y0) / 2 * k;
    zoom.tx = clamp(zoom.tx, -w, w); zoom.ty = clamp(zoom.ty, -h, h);
    const on = zoom.to > 1.02 || zoom.to < .98; hero.classList.toggle('zoomed', on); canvas.style.touchAction = roam || zoom.to > 1.02 || active !== 'home' ? 'none' : '';
  }
  // 讓 (sx,sy) 底下的東西留在原處，倍率變成 z
  function zoomAt(sx, sy, z, now) {
    const [lo, hi] = ZOOM[active], old = zoom.to; zoom.to = clamp(z, lo, hi); if (Math.abs(zoom.to - 1) < .03) zoom.to = 1;
    const k = 1 / old - 1 / zoom.to; zoom.tx += (sx - cur.cx) * k; zoom.ty += (sy - cur.cy) * k; zoomLimit();
    if (now) { zoom.z = zoom.to; zoom.x = zoom.tx; zoom.y = zoom.ty; } wake();
  }
  const unzoom = now => { zoom.to = 1; zoom.tx = zoom.ty = 0; if (now) zoom.z = 1, zoom.x = zoom.y = 0; zoomLimit(); wake(); };

  /* ---------- 轉場 ---------- */
  const veil = { k: { value: 0 }, mode: { value: 0 }, asp: { value: 1 }, c: { value: V3(.5, .5, 0) }, t: U.t, night: U.night };
  const vScene = new T.Scene(), flatCam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  vScene.add(new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, uniforms: veil, vertexShader: `varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader: `uniform float k,mode,asp,t,night;uniform vec3 c;varying vec2 u;${NOISE}void main(){vec2 p=(u-c.xy)*vec2(asp,1.);float r=length(p),a;vec3 col;
      if(mode<.5){float n=vn(vec3(p*2.6,t*.35))*.6+vn(vec3(p*6.5+3.,t*.5))*.28+vn(vec3(p*14.,t*.7))*.12;float e=k*1.9-.35;a=smoothstep(n+.28-r*.16,n-.22-r*.16,1.05-e);col=mix(vec3(.99,.93,.80),vec3(1.,.98,.92),n);col=mix(col,vec3(.16,.23,.38)+n*.14,night);}
      else{float R=(1.-k)*1.5*max(1.,asp);a=smoothstep(R-.16,R+.10,r);col=mix(vec3(.20,.12,.07),vec3(.32,.20,.11),smoothstep(R+.5,R,r));col*=mix(1.,.4,night);}
      if(k>.995)a=1.;gl_FragColor=vec4(col,clamp(a,0.,1.));}` })));
  let tr = null;
  const ease = e => e < .5 ? 4 * e ** 3 : 1 - ((-2 * e + 2) ** 3) / 2;
  function go(name, instant) {
    if (tr) { tr.done(); tr = null; }
    if (name === active) { settle(name); wake(); return Promise.resolve(); }
    hush(); unzoom(); level(); const from = active, via = name === 'home' ? from : name; if (name !== 'home') need(name).catch(() => {});
    return new Promise(done => {
      const quick = calm.matches || instant;
      veil.mode.value = via === 'tools' ? 1 : 0; veil.c.value.set(.5, .5, 0);
      tr = { name, from, done, quick, phase: 'out', t: 0, a: copy(cur), b: null, span: quick ? .2 : from === 'home' ? (via === 'tools' ? 1.55 : 1.35) : .75 };
      if (from === 'home') { tr.b = dive(name); if (name === 'tools') openT = 1; } else { tr.b = arrive(from, copy(cur)); }
      wake();
    });
  }
  function settle(name) { openT = 0; if (name === 'home') open = 0; set(goal(name)); veil.k.value = 0; }
  function runTransition(dt) {
    const q = tr; q.t += dt;
    if (q.phase === 'out') {
      const e = Math.min(1, q.t / q.span);
      if (!q.quick) { const hold = q.from === 'home' && q.name === 'tools' ? .22 : 0, f = clamp((e - hold) / (1 - hold), 0, 1); blend(q.a, q.b, q.from === 'home' ? f * f * (1.6 - .6 * f) : f * f, q.from === 'home' && q.name === 'tools' ? ss(0, .62, f) : undefined); }
      veil.k.value = q.quick ? e : ss(q.from === 'home' ? .52 : .25, 1, e);
      if (e < 1) return;
      if (q.name === 'home' || Z[q.name]) swap(q); else { q.phase = 'wait'; need(q.name).then(() => { if (tr === q) swap(q); }, () => { if (tr === q) { delete loading[q.name]; const d = q.done; tr = null; settle(active); d(); } }); }
    } else if (q.phase === 'in') {
      const e = Math.min(1, q.t / q.span); veil.k.value = 1 - ss(0, .72, e);
      if (!q.quick) blend(q.a, q.b, 1 - (1 - e) ** 3);
      if (!q.told && e > .45) { q.told = true; q.done(); }
      if (e >= 1) { if (!q.told) q.done(); tr = null; veil.k.value = 0; set(goal(active)); }
    }
  }
  function swap(q) {
    active = q.name; q.phase = 'in'; q.t = 0; const g = goal(active); q.b = g; q.span = q.quick ? .3 : 1.5;
    if (active === 'home') { open = q.from === 'tools' ? 1 : 0; openT = 0; q.a = dive(q.from); q.a.d *= 2.6; } else { openT = 0; q.a = arrive(active, g); }
    set(q.quick ? g : q.a); yaw = tilt = 0; unzoom(true);
  }

  function resize() {
    if (zoom.to !== 1) unzoom(true); W = hero.clientWidth; H = hero.clientHeight; gl.setPixelRatio(dpr); gl.setSize(W, H, false); veil.asp.value = W / H; lensSize();
    if (tr) { if (tr.phase === 'in') tr.b = goal(active); } else if (pan) pan.b = goal(active); else set(goal(active)); draw();
  }

  /* ---------- 手勢：單指／滑鼠拖曳轉視角（放大後改成平移）、雙指或滾輪縮放 ---------- */
  let down = null, pinch = null; const look = { x: 0, y: 0, until: 0 }, fingers = new Map();
  const grab = () => { const [a, b] = [...fingers.values()], r = canvas.getBoundingClientRect(); return { x: (a.x + b.x) / 2 - r.left, y: (a.y + b.y) / 2 - r.top, d: Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)) }; };
  // 手指剛好落在標籤或觀察點上時，一樣要能縮放，所以掛在整個主場景上
  const mine = e => e.target === canvas || e.target.closest?.('.spot,.pin');
  hero.addEventListener('pointerdown', e => {
    if (!mine(e)) return; fingers.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (e.target === canvas) canvas.setPointerCapture(e.pointerId);
    if (fingers.size === 2 && !tr) { pinch = grab(); down = null; return; }
    if (fingers.size === 1 && e.target === canvas) down = { x: e.clientX, y: e.clientY, yaw: yawT, tilt: tiltT, tx: zoom.tx, ty: zoom.ty, moved: false };
  });
  hero.addEventListener('pointermove', e => {
    if (!mine(e)) return; const ox = e.clientX - canvas.getBoundingClientRect().left, oy = e.clientY - canvas.getBoundingClientRect().top, f = fingers.get(e.pointerId); if (f) { f.x = e.clientX; f.y = e.clientY; }
    if (pinch && fingers.size === 2) {
      if (tr) return; const g = grab(); zoom.tx -= (g.x - pinch.x) / zoom.to; zoom.ty -= (g.y - pinch.y) / zoom.to; zoomAt(g.x, g.y, zoom.to * g.d / pinch.d, true); pinch = g; return;
    }
    const t = turnOf(); look.x = ox / W; look.y = oy / H; look.until = U.t.value + 3;
    if (down) {
      const dx = e.clientX - down.x, dy = e.clientY - down.y; if (Math.hypot(dx, dy) > 6) down.moved = true;
      if (zoom.to > 1.02) { zoom.tx = down.tx - dx / zoom.to; zoom.ty = down.ty - dy / zoom.to; zoomLimit(); } else if (down.moved) { const y = clamp(down.yaw - dx / W * 2.6 * t, lean() - t, lean() + t); if (y !== yawT) drift.way = Math.sign(y - yawT); yawT = y; if (roam || active !== 'home' || e.pointerType === 'mouse') { const [lo, hi, g] = VIEWS[active].tilt || [-.06, .12, .30]; tiltT = clamp(down.tilt + dy / H * g, lo, hi); } }
    }
    wake();
  });
  const lift = e => { const had = fingers.delete(e.pointerId); if (fingers.size < 2) pinch = null; if (had && !fingers.size) letGo(); };
  // 兩指時不要讓瀏覽器拿去捲動或放大整頁
  for (const n of ['touchstart', 'touchmove']) hero.addEventListener(n, e => { if (e.touches.length > 1 && mine(e) && e.cancelable) e.preventDefault(); }, { passive: false });
  hero.addEventListener('gesturestart', e => e.preventDefault());
  let pageMoved = -1e4, lastZoom = -1e4; addEventListener('scroll', e => { pageMoved = e.timeStamp; }, { passive: true });
  hero.addEventListener('wheel', e => {
    if (e.target.closest('.zone,.card,.review,.say-box')) return; const now = e.timeStamp, out = e.deltaY > 0;
    if (active === 'home' && !e.ctrlKey && (scrollY > 4 || now - pageMoved < 250)) return;           // 正在捲動整頁
    if (out && zoom.to <= ZOOM[active][0] + .001) { if (now - lastZoom < 260) { lastZoom = now; e.preventDefault(); } return; }   // 已縮到底：放手後再滾就是捲頁
    e.preventDefault(); lastZoom = now; if (tr) return; const r = canvas.getBoundingClientRect(), d = e.deltaY * (e.deltaMode === 1 ? 18 : e.deltaMode === 2 ? H : 1);
    zoomAt(e.clientX - r.left, e.clientY - r.top, zoom.to * Math.exp(-clamp(d, -140, 140) * (e.ctrlKey ? .010 : .0021)));
  }, { passive: false });
  addEventListener('keydown', e => { if (e.ctrlKey || e.metaKey || e.altKey || tr || !seen || /INPUT|TEXTAREA/.test(e.target.tagName)) return; if (e.key === '+' || e.key === '=') zoomAt(cur.cx, cur.cy, zoom.to * 1.3); else if (e.key === '-') zoomAt(cur.cx, cur.cy, zoom.to / 1.3); else if (e.key === '0') unzoom(); });
  $('roam').addEventListener('click', () => free(!roam));
  addEventListener('keydown', e => { if (e.key === 'Escape' && roam && !talk) { e.stopImmediatePropagation(); free(false); $('roam').focus({ preventScroll: true }); } }, true);

  /* ---------- 觀察點：平常只是一個不能點的小亮點，提醒那裡有東西；自由探索時才換成放大鏡，點了有一句小對白，再點換下一句。文字在 data.js 的 spots，位置在這裡 ---------- */
  const SPOT = {
    home: { window: [.62, .72, -1.3], cup: [.30, .10, .13], paper: [.10, .02, .27] },
    games: { light: [3.45, 1.62, -.5], bridge: [-1.57, 1.5, -5.6], boat: [.35, .34, -1.7] },
    tools: { tape: [-2.85, 1.35, -1.2], button: [2.52, .51, -2.1], ruler: [2.81, 3.07, -6.7] },
  };
  const spots = Object.entries(window.SITE.spots || {}).flatMap(([scene, list]) => list.filter(q => SPOT[scene][q.id] && q.lines.length).map(q => {
    const el = document.createElement('button'); el.type = 'button'; el.className = 'spot'; el.hidden = true; el.dataset.id = q.id; el.setAttribute('aria-label', q.name); el.innerHTML = '<svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="14" cy="14" r="6.6"/><path d="M19 19l5.6 5.6"/></svg><svg class="glint" viewBox="0 0 32 32" aria-hidden="true"><path d="M16 1C17 11.5 20.5 15 31 16 20.5 17 17 20.5 16 31 15 20.5 11.5 17 1 16 11.5 15 15 11.5 16 1z"/></svg>'; el.disabled = true; el.setAttribute('aria-hidden', 'true'); $('spots').append(el);
    const o = { scene, el, lines: q.lines, i: -1, p: V3(...SPOT[scene][q.id]), x: 0, y: 0, ok: false };
    el.addEventListener('click', () => { if (talk === o && o.i === o.lines.length - 1) return hush(); if (talk !== o) { hush(); o.i = -1; } o.i++; talk = o; window.UI.phrase(sayText, o.lines[o.i]); say.dataset.more = o.i < o.lines.length - 1; say.hidden = false; el.classList.add('on', 'seen'); look.x = o.x / W; look.y = o.y / H; look.until = U.t.value + 6; wake(); });
    return o;
  }));
  /* ---------- 點擊貝比熊的漫畫氣泡：跟著牠的頭，放在右側。嚇一跳是爆炸框、抖毛是雲朵框、打招呼是圓框 ---------- */
  const bark = $('bark'), barkText = bark.querySelector('p'), said = {}; let barking = null, barkT = 0;
  function balloon(kind, w, h, tx, ty) {
    const c = [w / 2, h / 2], at = (a, r) => { const x = Math.cos(a), y = Math.sin(a), q = .74; return [c[0] + Math.sign(x) * Math.abs(x) ** q * w / 2 * r, c[1] + Math.sign(y) * Math.abs(y) ** q * h / 2 * r]; }, f = p => p.map(v => v.toFixed(1)).join(' ');
    let d = ''; const n = kind === 'startle' ? 34 : kind === 'shake' ? 12 : 60;
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2, r = kind === 'startle' ? (i % 2 ? .98 : 1.16 + .10 * Math.sin(i * 5.3)) : 1, p = at(a, r);
      if (kind === 'shake' && i) { const b = at((i - 1) / n * Math.PI * 2, 1), l = Math.hypot(p[0] - b[0], p[1] - b[1]) * .56; d += `A${l.toFixed(1)} ${l.toFixed(1)} 0 0 1 ${f(p)}`; } else d += (i ? 'L' : 'M') + f(p);
    }
    if (kind === 'shake') { const p = at(0, 1), b = at(-1 / n * Math.PI * 2, 1), l = Math.hypot(p[0] - b[0], p[1] - b[1]) * .56; d += `A${l.toFixed(1)} ${l.toFixed(1)} 0 0 1 ${f(p)}`; }
    const a = Math.atan2(ty - c[1], tx - c[0]), u = at(a - .30, .86), v = at(a + .30, .86);      // 尾巴指向嘴邊
    return d + `ZM${f(u)}Q${f([(u[0] + tx) / 2, (u[1] + ty) / 2 + 3])} ${f([tx, ty])}Q${f([(v[0] + tx) / 2, (v[1] + ty) / 2 + 3])} ${f(v)}Z`;
  }
  function speak(kind) {
    const L = window.SITE.barks?.[kind]; if (!L?.length) return; hush(); clearTimeout(barkT);
    let i = Math.floor(Math.random() * L.length); if (i === said[kind]) i = (i + 1) % L.length; said[kind] = i;
    barkText.replaceChildren(...L[i].split(/(?<=[，。！？])/).map(t => Object.assign(document.createElement('span'), { className: 'ph', textContent: t }))); barkText.style.padding = kind === 'startle' ? '14px 20px' : kind === 'shake' ? '14px 22px' : '12px 24px';
    bark.hidden = false; bark.classList.remove('off', 'pop'); barking = { kind, w: bark.offsetWidth, h: bark.offsetHeight, d: '' }; placeBark(); void bark.offsetWidth; bark.classList.add('pop');
    barkT = setTimeout(() => { bark.classList.add('off'); barkT = setTimeout(mute, 240); }, 3200);
  }
  function mute() { clearTimeout(barkT); barking = null; bark.hidden = true; }
  function placeBark() {
    if (!barking) return; if (tr || active !== 'home') return mute();
    pv.set(.055, .60, -.50).project(cam); const x = (pv.x + 1) / 2 * W, y = (1 - pv.y) / 2 * H, u = H / (2 * cur.tan * cam.position.distanceTo(pv.set(.055, .60, -.50))) * zoom.z, { kind, w, h } = barking;
    const m = kind === 'startle' ? 8 + w * .13 : 14, X = clamp(x + .33 * u, m, W - w - m), Y = clamp(y - .22 * u - h / 2, Math.min(roam ? 14 : freeRect('home')[1] + 10, y - 60), H - h - 14), tx = Math.min(x + .19 * u, X + w * .3) - X, ty = clamp(y - .01 * u - Y, h * .35, h + 26);
    bark.style.transform = `translate(${X.toFixed(1)}px,${Y.toFixed(1)}px)`; const d = balloon(kind, w, h, Math.round(tx), Math.round(ty)); if (d !== barking.d) { barking.d = d; for (const p of bark.querySelectorAll('path')) p.setAttribute('d', d); bark.style.setProperty('--ox', `${tx.toFixed(0)}px`); bark.style.setProperty('--oy', `${ty.toFixed(0)}px`); }
  }
  function hush() { if (barking) mute(); if (!talk) return; talk.el.classList.remove('on'); talk = null; say.hidden = true; }
  say.addEventListener('click', () => talk?.el.click());
  addEventListener('keydown', e => { if (e.key === 'Escape' && talk) { e.stopImmediatePropagation(); const b = talk.el; hush(); b.focus({ preventScroll: true }); } }, true);
  function placeSpots() {
    placeBark();
    const [x0, y0, x1, y1] = freeRect(active);
    for (const o of spots) {
      let ok = o.scene === active && !tr; if (ok) { pv.copy(o.p).project(cam); o.x = (pv.x + 1) / 2 * W; o.y = (1 - pv.y) / 2 * H; ok = pv.z < 1 && o.x > x0 + 14 && o.x < x1 - 14 && o.y > y0 + 8 && o.y < y1 - 10; }
      if (ok !== o.ok) { o.ok = ok; o.el.hidden = !ok; if (!ok && talk === o) hush(); }
      if (ok) o.el.style.transform = `translate(${o.x.toFixed(1)}px,${o.y.toFixed(1)}px) translate(-50%,-50%)`;
    }
    if (talk) { const w = say.offsetWidth, h = say.offsetHeight, x = clamp(talk.x, w / 2 + 10, W - w / 2 - 10), up = talk.y - h - 27 > 50; say.classList.toggle('below', !up); say.style.setProperty('--tail', `${clamp(talk.x - x + w / 2, 18, w - 18).toFixed(1)}px`); say.style.transform = `translate(${(x - w / 2).toFixed(1)}px,${(up ? talk.y - h - 25 : talk.y + 25).toFixed(1)}px)`; }
  }

  const ray = new T.Raycaster(), hits = [
    [new T.Box3(V3(-.6, 0, -.14), V3(-.06, .5, .41)), 'games'], [new T.Box3(V3(-.64, -.33, .3), V3(.64, -.06, .5)), 'tools'], [new T.Box3(V3(-.28, .22, -1), V3(.38, .92, -.40)), 'bear']];
  canvas.addEventListener('pointerup', e => {
    if (down && !down.moved && talk) hush();
    else if (down && !down.moved && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 8 && active === 'home' && !tr) {
      const r = canvas.getBoundingClientRect(); ray.setFromCamera(new T.Vector2((e.clientX - r.left) / W * 2 - 1, 1 - (e.clientY - r.top) / H * 2), cam);
      const h = hits.find(([b]) => ray.ray.intersectsBox(b)); if (h) { if (h[1] === 'bear') poke(); else if (!roam) $('pin-' + h[1]).click(); }   // 自由探索時點玻璃罩、工具櫃不跳轉，要先關掉自由探索
      look.x = e.offsetX / W; look.y = e.offsetY / H; look.until = U.t.value + 3;
    }
    down = null;
  });
  canvas.addEventListener('pointercancel', () => { down = null; });
  for (const n of ['pointerup', 'pointercancel']) hero.addEventListener(n, lift);

  const PIN = { games: [-.33, .55, .13], tools: [.0, -.085, .47] }, pv = V3();
  const pins = Object.entries(PIN).map(([k, p]) => { const el = $('pin-' + k); return { k, p, el, w: el.offsetWidth }; });
  function placePins() {
    if (active !== 'home') return; const [x0, y0, x1, y1] = freeRect('home');
    for (const q of pins) {
      pv.set(...q.p).project(cam); const px = (pv.x + 1) / 2 * W, py = (1 - pv.y) / 2 * H, off = zoom.z > 1.02 && (px < x0 || px > x1 || py < y0 || py > y1); if (off !== q.off) { q.off = off; q.el.style.visibility = off ? 'hidden' : ''; }
      let x = (pv.x + 1) / 2 * W, y = (1 - pv.y) / 2 * H; const g = q.k === 'games';
      x = Math.min(Math.max(x, x0 + q.w * (g ? .7 : .5) + 10), x1 - q.w / 2 - 10); y = clamp(y, y0 + 20, y1 - 22);
      if (!g && y1 - y0 < 300) x = x1 - q.w / 2 - 14;   // 畫面很矮時靠右放，不壓到玻璃罩
      q.el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(${g ? -70 : -50}%,-50%)`;
    }
  }

  /* ---------- 微縮模型的淺景深：焦點前後各一層模糊，在四分之一尺寸上算；清楚的東西不會暈進模糊的背景 ---------- */
  let rtA, soft = []; const quad = new T.Mesh(new T.PlaneGeometry(2, 2)), qScene = new T.Scene(); qScene.add(quad); quad.frustumCulled = false;
  const nf = { value: new T.Vector2() }, focus = { value: V3() }, reach = { value: new T.Vector4() }, sharp = { value: null }, depthT = { value: null };
  const pass = (u, f) => new T.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: u, vertexShader: `varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}`, fragmentShader: f });
  // x：背景失焦程度、y：前景失焦程度（0–1）
  const COC = `uniform sampler2D a,z;uniform vec2 nf;uniform vec3 f;uniform vec4 r;varying vec2 u;vec2 coc(vec2 p){float d=nf.x*nf.y/(nf.y-texture2D(z,p).r*(nf.y-nf.x))-f.x;return vec2(smoothstep(r.x,r.y,d),smoothstep(r.z,r.w,-d));}`;
  const lensU = { a: sharp, z: depthT, nf, f: focus, r: reach };
  const pickM = pass({ ...lensU, px: { value: new T.Vector2() }, near: { value: 0 } }, `${COC}uniform vec2 px;uniform float near;void main(){vec4 o=vec4(0.);for(int i=0;i<4;i++){vec2 p=u+px*(vec2(i<2?-1.:1.,(i==0||i==2)?-1.:1.));vec2 c=coc(p);float w=near>.5?c.y:c.x;o+=vec4(texture2D(a,p).rgb*w,w)*.25;}gl_FragColor=o;}`);
  const blurM = pass({ a: { value: null }, d: { value: new T.Vector2() } }, `uniform sampler2D a;uniform vec2 d;varying vec2 u;void main(){vec4 c=texture2D(a,u);float w=1.;for(int i=1;i<6;i++){float x=float(i),k=exp(-x*x*.09);c+=(texture2D(a,u+d*x)+texture2D(a,u-d*x))*k;w+=2.*k;}gl_FragColor=c/w;}`);
  const lensM = pass({ ...lensU, bf: { value: null }, bn: { value: null }, asp: veil.asp }, `${COC}uniform sampler2D bf,bn;uniform float asp;
    void main(){vec2 c=coc(u);vec3 o=texture2D(a,u).rgb;vec4 l=texture2D(bf,u),n=texture2D(bn,u);if(l.a>.004)o=mix(o,l.rgb/l.a,smoothstep(0.,.55,c.x));if(n.a>.004)o=mix(o,n.rgb/n.a,clamp(max(smoothstep(0.,.55,c.y),n.a*1.5),0.,1.));
    vec2 p=(u-.5)*vec2(min(asp,1.25),1.);o*=1.-.16*smoothstep(.36,.90,length(p));gl_FragColor=vec4(o,1.);}`);
  function lensSize() {
    if (!state.lens) return; const w = Math.round(W * dpr), h = Math.round(H * dpr); if (rtA && rtA.width === w && rtA.height === h) return;
    rtA?.dispose(); for (const t of soft) t.dispose(); rtA = new T.WebGLRenderTarget(w, h, { samples: 4, depthTexture: new T.DepthTexture(w, h) });
    soft = [0, 1, 2].map(() => new T.WebGLRenderTarget(Math.max(1, w >> 2), Math.max(1, h >> 2), { depthBuffer: false })); sharp.value = rtA.texture; depthT.value = rtA.depthTexture;
  }
  // 焦距以場景單位計：far 從哪裡開始糊、到哪裡最糊；near 是焦點前方
  const LENS = { home: { at: [-.05, .30, -.10], r: [.62, 1.9, .62, 1.5], k: .0125 }, games: { at: [0, 2.0, -3], r: [3.5, 24, 3.6, 11], k: .0058 }, tools: { at: [.15, .4, -2.4], r: [1.7, 7.5, 2.2, 7.5], k: .0095 } };
  const fv = V3();
  function lens() {
    const L = LENS[active], full = pass2 => { quad.material = pass2; gl.render(qScene, flatCam); }, [sf, sn, tmp] = soft;
    nf.value.set(cam.near, cam.far); focus.value.x = -fv.set(...L.at).applyMatrix4(cam.matrixWorldInverse).z; reach.value.set(...L.r); pickM.uniforms.px.value.set(1 / rtA.width, 1 / rtA.height);
    for (const [i, t] of [sf, sn].entries()) {
      pickM.uniforms.near.value = i; gl.setRenderTarget(t); full(pickM); const s = L.k * (i ? .8 : 1) / 2.4 * Math.sqrt(zoom.z);   // 模糊半徑跟著畫面高度走，手機電腦看起來一致
      blurM.uniforms.a.value = t.texture; blurM.uniforms.d.value.set(s * H / W, 0); gl.setRenderTarget(tmp); full(blurM); blurM.uniforms.a.value = tmp.texture; blurM.uniforms.d.value.set(0, s); gl.setRenderTarget(t); full(blurM);
    }
    lensM.uniforms.bf.value = sf.texture; lensM.uniforms.bn.value = sn.texture; gl.setRenderTarget(null); full(lensM);
  }

  /* ---------- 打光：最後疊一層光。主光源附近偏暖變亮，離得遠的地方偏冷變暗，第二光源補另一個顏色 ---------- */
  const mood = { a: { value: V3() }, b: { value: V3() }, k: { value: 1 }, asp: veil.asp, night: U.night, t: U.t, ca: { value: V3() }, cb: { value: V3() }, cd: { value: V3() } };
  const LIGHT = {   // a 主光、b 副光：位置、半徑；顏色以 .5 為不變
    home: { a: [-.42, .95, -1.3, 1.05], b: [.55, .30, .1, .55], day: [[.60, .535, .47], [.57, .50, .44], [.40, .41, .47]], aN: [.62, .28, .10, .62], bN: [-.25, .95, -1.3, .75], dark: [[.92, .63, .38], [.46, .56, .78], [.33, .36, .50]] },
    games: { a: [-5, 7.5, -12, 1.15], b: [3.5, 2.3, -.6, .40], day: [[.525, .51, .505], [.58, .51, .45], [.45, .46, .52]], aN: [3.5, 2.3, -.6, .50], bN: [-4, 6, -12, .9], dark: [[.80, .62, .42], [.48, .56, .74], [.36, .40, .54]] },
    tools: { a: [.15, .5, -1.6, .80], b: [2.2, 5, -4, .9], day: [[.56, .535, .50], [.53, .51, .47], [.40, .41, .47]], aN: [.15, .4, -1.6, .62], bN: [-5, 5, -4, .8], dark: [[.80, .62, .42], [.44, .52, .70], [.34, .37, .50]] },
  };
  const moodM = new T.ShaderMaterial({ depthTest: false, depthWrite: false, transparent: true, blending: T.CustomBlending, blendEquation: T.AddEquation, blendSrc: T.DstColorFactor, blendDst: T.SrcColorFactor, uniforms: mood, vertexShader: `varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader: `uniform vec3 a,b,ca,cb,cd;uniform float k,asp,t,night;varying vec2 u;void main(){vec2 s=vec2(asp,1.)/max(1.,asp*.8);float da=length((u-a.xy)*s)/a.z,db=length((u-b.xy)*s)/b.z,fl=1.+night*.035*sin(t*7.)*sin(t*3.1);
      vec3 c=mix(cd,ca,exp(-da*da*2.2)*fl);c=mix(c,cb,.75*exp(-db*db*2.6));c+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.99,78.23)))*43758.5)-.5)*.006;gl_FragColor=vec4(mix(vec3(.5),c,k),1.);}` });
  const moodS = new T.Scene(), moodQ = new T.Mesh(new T.PlaneGeometry(2, 2), moodM); moodQ.frustumCulled = false; moodS.add(moodQ);
  const mv = V3(), mw = V3();
  function light() {
    const L = LIGHT[active], n = U.night.value, z = zoom.z;
    for (const [u, d, e] of [['a', L.a, L.aN], ['b', L.b, L.bN]]) { mv.set(d[0], d[1], d[2]).project(cam); mw.set(e[0], e[1], e[2]).project(cam); mood[u].value.set(lerp(mv.x, mw.x, n) / 2 + .5, lerp(mv.y, mw.y, n) / 2 + .5, lerp(d[3], e[3], n) * z); }
    ['ca', 'cb', 'cd'].forEach((c, i) => mood[c].value.set(...L.day[i]).lerp(mv.set(...L.dark[i]), n));
    gl.autoClear = false; gl.render(moodS, flatCam); gl.autoClear = true;
  }

  /* ---------- 可切換的畫面設定 ---------- */
  const want = { ink: 0, night: 0, air: 1, gloss: 1, wind: 1 };
  function apply(o, now) {
    Object.assign(state, o); const hr = new Date().getHours(), dark = state.time === 1 || (state.time === 2 && (hr >= 18 || hr < 6));
    want.air = state.air; want.gloss = state.gloss; want.wind = state.wind; want.ink = state.ink; lines.forEach(showInk); mood.k.value = state.mood; flat.visible = state.bear === 0; bear.root.visible = state.bear > 0; 
    if (dark !== nightOn) { nightOn = dark; want.night = dark ? want.night : 0; if (dark) Promise.all(Object.values(Z).map(z => dress(z.scene))).then(() => { if (nightOn) { want.night = 1; if (now) U.night.value = 1; wake(); } }); }
    if (now) for (const k in want) U[k].value = want[k];
    lensSize(); wake();
  }

  /* ---------- 每一格 ---------- */
  const ax = V3(0, 1, 0), dir = V3(), clock = new T.Clock(), hc = V3(); let nextBlink = 2.5, yawnT = -9, hx = 0, hy = 0, act = 1;
  // 沒人理牠時的一段戲（秒, 值）：看小火車開過村子，打個哈欠，轉過來看你，再回去看村子
  const ACT = 17, KEY = { yaw: [0, -.13, 3.8, -.04, 4.6, -.02, 5.6, .02, 7.2, .02, 8.1, .07, 9.6, .07, 11, -.06, 14, -.11], pitch: [0, .055, 3.8, .06, 4.7, .05, 5.5, -.07, 6.6, -.075, 7.5, .03, 8.2, 0, 9.6, 0, 11, .04], roll: [0, .012, 3.8, 0, 5.5, -.012, 6.6, -.008, 7.6, 0, 8.4, -.015, 9.6, -.012, 11, .004], gx: [0, -5, 3.7, -1, 4.6, 0, 7.6, 0, 8, 1.5, 9.6, 1.5, 11, -2] };
  const key = (K, t) => { const n = K.length; for (let i = 0; i < n; i += 2) { const a = K[i], b = i + 2 < n ? K[i + 2] : ACT, v = i + 2 < n ? K[i + 3] : K[1]; if (t <= b) return K[i + 1] + (v - K[i + 1]) * ss(0, 1, (t - a) / (b - a)); } return K[1]; };
  /* 新動作試做：每一組是一段幾秒的小戲。眼：0 睜眼 1 睜大 2 閉眼 3 笑眼 4 想睡；嘴：0 哈欠 1 閉嘴 2 笑開 3 小圓 4 抿嘴 */
  let gest = null; const TAU = Math.PI * 2, bump = (t, c, r = .13) => Math.max(0, 1 - Math.abs(t - c) / r), env = (t, a, b, c, d) => ss(a, b, t) * (1 - ss(c, d, t));
  const GEST = {
    nod: { span: 3.6, f: t => { const k = env(t, .5, .8, 2.2, 2.7); return { yaw: .06, pitch: .02 + .13 * k * Math.max(0, Math.sin((t - .55) * TAU * 1.15)), roll: -.01, face: { eye: 3, mouth: 1, brow: [-5, -.05, -5, .05], blush: .35 } }; } },
    startle: { span: 4, f: t => { const k = t < .25 ? 0 : Math.exp(-(t - .25) * 2.2), j = Math.sin((t - .25) * 22) * k; return { yaw: t < 1.5 ? .04 : .13 * Math.sin((t - 1.5) * 2.5), pitch: -.10 * (.35 + .65 * k) + .03 * j, roll: .02 * j, gx: t < 1.5 ? 0 : 5 * Math.sin((t - 1.5) * 2.5), breath: 1.6 * k + .5, ear: .9 + j * .5, face: { eye: 1, mouth: 3, ms: [1 + .25 * k, 1 + .35 * k], brow: [-15, -.10, -15, .10] } }; } },
    doze: { span: 5.6, f: t => { const d = ss(.4, 3.3, t) * (1 - ss(3.35, 3.55, t)), up = env(t, 3.4, 3.55, 4.2, 4.9), n = .035 * Math.sin(t * 3.4) * d; return { yaw: -.04, pitch: .17 * d + n - .07 * up, roll: .045 * d - .01 * up, breath: 1.1 * Math.sin(t * 2), ear: up * .8 - d * .4, blink: t > 4.35 && t < 4.5 ? 1 : 0, face: up > .3 ? { eye: 1, mouth: 3, brow: [-13, -.08, -13, .08] } : { eye: t < 1.1 || t > 3.4 ? 4 : 2, mouth: t < 1.1 ? 4 : 3, ms: t > 1.1 && t < 3.4 ? [.7, .55 + .25 * Math.sin(t * 4)] : [1, 1], brow: [3, .06, 3, -.06] } }; } },
    puzzle: { span: 3.8, f: t => { const k = env(t, .3, .8, 1.7, 2.1), k2 = env(t, 1.8, 2.3, 3.1, 3.6); return { yaw: .05 + .03 * k - .05 * k2, pitch: .01, roll: .085 * k - .065 * k2, gx: 3 * k - 3 * k2, ear: .5 * bump(t, .7, .2) + .5 * bump(t, 2.2, .2), blink: bump(t, 1.95, .1), face: { eye: 0, mouth: 4, brow: k2 > .1 ? [5, .16, -14, .06] : [-14, -.06, 5, -.16] } }; } },
    hum: { span: 5, f: t => { const b = t * TAU * .8, q = Math.sin(b); return { yaw: .09 * q, pitch: .03 + .045 * Math.abs(Math.cos(b)), roll: -.05 * q, breath: 1.2 * Math.cos(b * 2), ear: .35 * Math.abs(q), face: { eye: 3, mouth: 2, ms: [1, .72 + .28 * Math.abs(Math.sin(b))], brow: [-5 - 4 * Math.abs(q), -.04, -5 - 4 * Math.abs(q), .04], blush: .45 } }; } },
    smell: { span: 5, f: t => { const a = env(t, .2, .9, 3.2, 3.8), sn = a * Math.max(0, Math.sin((t - .9) * TAU * 1.5)) * (t < 2.6 ? 1 : 0), h = ss(2.7, 3.3, t); return { yaw: .11 * a + .03, pitch: .09 * a - .035 * sn - .09 * h, roll: -.03 * a, breath: 1.8 * sn + 1.6 * h, ear: sn * .3, face: { eye: h > .5 ? 3 : 2, mouth: 1, ms: [1 + .10 * h, 1], brow: [-6 * h - 5 * sn, -.05, -6 * h - 5 * sn, .05], blush: .55 * h } }; } },
    shake: { span: 3.4, f: t => { const k = env(t, .35, .55, 1.0, 1.9), q = Math.sin((t - .3) * TAU * 4.2); return { yaw: .15 * k * q, pitch: .07 * k, roll: .04 * k * Math.sin((t - .3) * TAU * 4.2 - .9), breath: 1.2 * k, ear: k * 1.3 * Math.cos((t - .3) * TAU * 4.2), face: t < 1.75 ? { eye: 2, mouth: 4, brow: [6, .14, 6, -.14] } : { eye: 0, mouth: 1, brow: [-3, 0, -3, 0] } }; } },
    wave: { span: 4.4, f: t => { const k = env(t, .3, .7, 3.4, 3.9); return { yaw: .07, pitch: -.02, roll: .03 * k + .01 * Math.sin(t * 5), breath: .5 * Math.sin(t * 5), ear: .3 * k, paw: k * (.42 + .30 * Math.sin((t - .5) * TAU * 1.6)), lift: .11 * k, face: { eye: t > 1.6 && t < 2.9 ? 3 : 0, mouth: 2, ms: [1, .85 + .15 * Math.sin(t * 7)], brow: [-8, -.05, -8, .05], blush: .4 } }; } },
  };
  // 平常輪流做 IDLE（點頭排在牠轉過來看你的時候，其餘排在看回村子之後）；點貝比熊時從 POKE 隨機挑，不連續重複
  const IDLE = ['nod', 'puzzle', 'hum', 'doze', 'smell'], POKE = ['startle', 'shake', 'wave'];
  let faceIn, faceOk = false, bag = [], poked = '', last = null, yk = 1;
  const loadFace = () => faceIn ||= tex('face.webp').then(t => { bear.u.fA.value = t; faceOk = true; }).catch(e => { faceIn = null; throw e; });
  const play = async n => { await loadFace(); gest = { def: GEST[n], n, t: 0, from: last }; wake(); };
  const deal = () => { if (!bag.length) { const prev = bag.prev; bag = [...IDLE].sort(() => Math.random() - .5); if (bag[0] === prev) bag.push(bag.shift()); } return bag[0]; };
  function poke() {
    if (!bear.root.visible) { yawnT = 0; return; }                    // 平面原圖只會打哈欠
    if (gest && POKE.includes(gest.n)) return;                         // 正在回應時，等牠做完
    const c = POKE.filter(n => n !== poked); poked = c[Math.floor(Math.random() * c.length)]; if (!calm.matches) play(poked).catch(() => { yawnT = 0; }); speak(poked);
  }
  function bearStep(dt) {
    const t = U.t.value, watching = t < look.until;
    // 沒人理牠時，自己慢慢看看村子、看看窗外、打瞌睡
    const idle = Math.sin(t * .23), tx = watching ? clamp((look.x - .5) * 1.1, -.5, .5) : -.16 + .22 * idle, ty = watching ? clamp((look.y - .42) * .7, -.25, .35) : .10 + .10 * Math.sin(t * .31 + 1);
    const k = 1 - Math.exp(-dt * 2.2); hx += (tx * .55 - hx) * k; hy += (ty * .40 - hy) * k;
    act += ((watching ? 0 : 1) - act) * (1 - Math.exp(-dt * 2.6)); const was = actT; actT = (actT + dt) % ACT; if (was < 4.5 && actT >= 4.5 && act > .6 && yawnT < 0) yawnT = 0;
    if (yawnT >= 0) yawnT += dt; if (yawnT > 3) yawnT = -9;
    if (faceOk && !gest && act > .6 && active === 'home' && !tr && bear.root.visible) { const n = deal(), at = n === 'nod' ? 8.4 : 11.2; if (was < at && actT >= at) { bag.prev = bag.shift(); play(n); } }
    yk = clamp(yk + (gest ? -dt * 6 : dt * 3), 0, 1); if (gest && yk === 0) yawnT = -9;
    const yn = yawnT > 0 ? yk * ss(0, .9, yawnT) * (1 - ss(1.9, 2.9, yawnT)) : 0; U.yawn.value = yn + .06 * Math.sin(t * 1.35);
    nextBlink -= dt; let bl = 0; if (nextBlink < 0) { const q = -nextBlink / .30; bl = Math.min(1, Math.sin(Math.min(1, q) * Math.PI) * 1.35); if (q >= 1) nextBlink = Math.random() < .22 ? .12 : 2.2 + Math.random() * 3.6; }
    const shut = Math.max(bl, ss(.35, .75, yn)); flatU.blink.value = bl > .4 ? 1 : 0; const tw = Math.sin(t * .9) > .97 ? Math.sin(t * 40) : 0;
    const mix = (a, b) => a + (b - a) * act, yw = mix(hx, key(KEY.yaw, actT)), py = mix(hy * .8, key(KEY.pitch, actT)) - (actT > 4.5 && actT < 7.6 ? (1 - act) * yn * .10 : 0);
    let pose = { yaw: clamp(yw, -.16, .16), gx: mix(clamp(hx * 16, -5, 5), key(KEY.gx, actT)), pitch: py + .010 * Math.sin(t * .8), roll: mix(-hx * .04, key(KEY.roll, actT)) + .005 * Math.sin(t * .37), breath: Math.sin(t * 1.35) + yn * 1.4, blink: shut, ear: tw };
    if (gest) {
      gest.t += dt; const { def, t: gt } = gest, o = def.f(gt), w = ss(0, .35, gt) * (1 - ss(def.span - .45, def.span, gt)), m = (a, b) => a + (b - a) * w, sw = Math.max(bump(gt, .22), bump(gt, def.span - .30));
      pose = { yaw: m(pose.yaw, o.yaw || 0), pitch: m(pose.pitch, o.pitch || 0), roll: m(pose.roll, o.roll || 0), gx: m(pose.gx, o.gx || 0), breath: m(pose.breath, pose.breath * .6 + (o.breath || 0)), ear: m(pose.ear, o.ear || 0), paw: (o.paw || 0) * w, lift: (o.lift || 0) * w, blink: Math.max(sw, o.blink || 0), face: gt > .22 && gt < def.span - .30 ? o.face : null };
      if (gest.from && gt < .35) { const q = ss(0, .35, gt); for (const k of ['yaw', 'pitch', 'roll', 'gx', 'breath', 'ear', 'paw', 'lift']) pose[k] = lerp(gest.from[k] || 0, pose[k] || 0, q); }
      if (gt >= def.span) gest = null;
    }
    last = pose; bear.set(pose);
  }
  function step(dt) {
    U.t.value += dt; if (tr) { pan = null; runTransition(dt); } else if (cur.d === 3) set(goal(active)); else if (pan) { pan.t = Math.min(1, pan.t + dt / .8); blend(pan.a, pan.b, ss(0, 1, pan.t)); if (pan.t >= 1) pan = null; }
    wander(dt); const k = 1 - Math.exp(-dt * 5); yaw += (yawT - yaw) * k; tilt += (tiltT - tilt) * k; open += (openT - open) * (1 - Math.exp(-dt * 4.2));
    const kz = 1 - Math.exp(-dt * 11); zoom.z *= (zoom.to / zoom.z) ** kz; zoom.x += (zoom.tx - zoom.x) * kz; zoom.y += (zoom.ty - zoom.y) * kz;
    for (const k in EYE) for (const q of [EYE[k].u.pk, EYE[k].u.pkN]) if (q.to) q.value = Math.min(1, q.value + dt * 1.6);
    for (const q in want) U[q].value += (want[q] - U[q].value) * (1 - Math.exp(-dt * 3.2));
    airGlow.forEach(s => { s.userData.k = U.air.value; }); for (const m of airy) m.visible = U.air.value > .01; for (const s of sprites) s.material.opacity = s.userData.o * lerp(s.userData.k, s.userData.kn, U.night.value);
    if (!calm.matches || dt === 0) bearStep(dt); Z[active].step(calm.matches ? 0 : dt);
  }
  const cA = new T.Color(), cB = new T.Color();
  function draw() {
    const z = Z[active]; M.drawer.position.z = -.285 * (1 - open);
    dir.copy(cur.dir).applyAxisAngle(ax, yaw); dir.y += tilt * (active === 'home' ? 1 : .4); dir.normalize();
    cam.fov = Math.atan(cur.tan) * 360 / Math.PI; cam.aspect = W / H; cam.near = active === 'home' ? .04 : .3; cam.far = active === 'home' ? 30 : 90;
    cam.position.copy(cur.at).addScaledVector(dir, cur.d); cam.up.set(0, 1, 0); cam.lookAt(cur.at); const iz = 1 / zoom.z; cam.setViewOffset(W, H, W / 2 + zoom.x - cur.cx * iz, H / 2 + zoom.y - cur.cy * iz, W * iz, H * iz); cam.updateMatrixWorld();
    U.px.value.set(2 / W, 2 / H, H / (2 * cur.tan) * zoom.z); U.ph.value = H * dpr;
    // 貝比熊大致面向鏡頭，換角度看時頭和身體不會前後錯開
    bear.root.rotation.y = flat.rotation.y = .94 * Math.atan2(cam.position.x - .055, cam.position.z + .56);
    steam.quaternion.copy(cam.quaternion); gl.setClearColor(cA.set(z.clear).lerp(cB.set(z.clearN), U.night.value)); gl.info.reset(); gl.autoClear = true;
    if (state.lens && rtA) {
      gl.setRenderTarget(rtA); gl.render(z.scene, cam); lens();
    } else { gl.setRenderTarget(null); gl.render(z.scene, cam); }
    if (active === 'home') { gl.autoClear = false; gl.render(shine, cam); gl.autoClear = true; }
    if (mood.k.value > .01) light();
    if (veil.k.value > .001) { gl.autoClear = false; gl.render(vScene, flatCam); gl.autoClear = true; }
    placePins(); placeSpots(); bear.u.inkW.value = zoom.z ** -.35;
  }
  /* 只在看得到的時候畫；太慢就自動降解析度 */
  let on = false, hold = !window.PRELOAD.open, seen = true, slow = 0, until = 0, fps = 60, told = 0, halt = false;
  const wake = () => { until = performance.now() + 2500; if (!on && seen && !halt && !hold && !document.hidden) { on = true; clock.getDelta(); requestAnimationFrame(loop); } };
  function loop(now) {
    if (halt || !seen || document.hidden || (calm.matches && !tr && now > until)) { on = false; return; }
    const raw = clock.getDelta(); step(Math.min(raw, .05)); draw();
    if (raw > .001 && raw < .5) fps += (1 / raw - fps) * .06; if (now - told > 700) { told = now; window.REVIEW?.fps(fps, dpr); }
    slow = raw > .046 && raw < .3 && !tr ? slow + 1 : Math.max(0, slow - .5);
    if (slow > 40) { slow = 0; if (dpr > 1) { dpr = Math.max(1, dpr - .25); resize(); } else if (state.lens) apply({ lens: 0 }); }
    requestAnimationFrame(loop);
  }
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (seen) wake(); }).observe(hero);
  document.addEventListener('visibilitychange', wake);
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); halt = true; canvas.classList.remove('on'); hero.classList.remove('live'); window.STAGE = null; });
  new ResizeObserver(resize).observe(hero);
  document.fonts.ready.then(() => { for (const q of pins) q.w = q.el.offsetWidth; resize(); });
  window.STAGE = { go, look: apply };
  apply(window.LOOK || {}, true); set(goal('home')); step(0); resize();
  const first = window.UI.now; if (first !== 'home') { await need(first); active = first; set(goal(first)); draw(); }
  canvas.classList.add('on'); hero.classList.add('live'); wake();
  // 開場前把每個場景搭好、各畫一次，之後進出不必再等；BUILD 裡新增的場景會自動算進來。預讀取停住而提早開門時，先讓畫面動起來
  addEventListener('preload-open', () => { hold = false; wake(); }, { once: true });
  const probe = new T.WebGLRenderTarget(8, 8), rooms = ['home', ...Object.keys(BUILD)];
  for (const [i, name] of rooms.entries()) {
    try {
      if (name !== 'home') await need(name); await EYE[name].day(); if (nightOn) await dress(Z[name].scene);
      if (hold) { gl.setRenderTarget(probe); gl.render(Z[name].scene, cam); gl.setRenderTarget(null); }
    } catch (e) { delete loading[name]; console.warn(e); }
    window.PRELOAD.built((i + 1) / rooms.length); await new Promise(r => setTimeout(r));
  }
  probe.dispose(); await loadFace().catch(() => {}); if (hold) { step(0); draw(); }
  window.__room = { EYE, GEST, play, poke, speak, DRIFT, drift, gest: () => gest && [gest.n, gest.t], loadFace, set free(v) { free(v, true); }, act: v => { actT = v; act = 1; look.until = 0; }, turn: v => { yaw = yawT = v; drift.at = 1e9; }, tip: v => { tilt = tiltT = v; drift.at = 1e9; }, cam2: () => [yawT, tiltT, yaw], zoom, zoomAt, unzoom, spots, Z, T, bear, step, draw, need, apply, U, cam, stop: () => { halt = true; }, info: () => ({ ...gl.info.render }), tr: () => tr && [tr.phase, tr.t, veil.k.value], snap: async (name, o) => { if (name !== 'home') await need(name); await EYE[name].day(); EYE[name].u.pk.value = 1; tr = null; active = name; if (o) { apply(o, true); if (nightOn) { await dress(Z[name].scene); want.night = U.night.value = 1; } } settle(name); yaw = yawT = 0; step(0); draw(); } };
}

/* 模型資料由 build/slim.mjs 壓過，解回原本的排列；沒壓過的（d）也讀得懂 */
function bytes(g) {
  const un = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)); if (g.d) return un(g.d);
  const n = g.n, third = g.face ? 4 : 2, size = g.b === 4 ? 4 : 2, io = Math.ceil(n * (12 + third) / 4) * 4, a = new Uint8Array(io + g.i * size), [p, q, r, idx] = g.s.map(un), t = new Uint8Array(n * 4);
  MESH.decodeVertexBuffer(a.subarray(0, n * 8), n, 8, p); MESH.decodeVertexBuffer(a.subarray(n * 8, n * 12), n, 4, q); MESH.decodeVertexBuffer(t, n, 4, r);
  for (let i = 0; i < n; i++) for (let k = 0; k < third; k++) a[n * 12 + i * third + k] = t[i * 4 + k];
  MESH.decodeIndexBuffer(a.subarray(io), g.i, size, idx); return a;
}

function unpack(g) {
  const a = bytes(g);
  const n = g.n, q = new Uint16Array(a.buffer, 0, n * 4), u = new Uint16Array(a.buffer, n * 8, n * 2), I = new (g.b === 4 ? Uint32Array : Uint16Array)(a.buffer, Math.ceil(n * 14 / 4) * 4, g.i);
  const p = new Float32Array(n * 3), x = new Uint8Array(n * 2);
  for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) p[i * 3 + k] = g.lo[k] + q[i * 4 + k] / 65535 * (g.hi[k] - g.lo[k]); x[i * 2] = a[i * 8 + 6]; x[i * 2 + 1] = a[i * 8 + 7]; }
  const b = new T.BufferGeometry();
  b.setAttribute('position', new T.BufferAttribute(p, 3)); b.setAttribute('uv', new T.BufferAttribute(u, 2, true)); b.setAttribute('aN', new T.BufferAttribute(new Uint8Array(a.buffer, n * 12, n * 2), 2, true)); b.setAttribute('aX', new T.BufferAttribute(x, 2, true)); b.setIndex(new T.BufferAttribute(I, 1));
  return b;
}
