// The stage: classroom wall with a blackboard at z = 0, a flooded floor at y = WATER, open water beneath it,
// plus the chalk stick, eraser and the film finish (bloom, grain, vignette).
import * as THREE from 'three';
import { U, WATER_GLSL, chalkSolid, layoutText, rng } from './chalk.js';

export const BOARD = { w: 2.15, y0: -1.75, y1: 1.75 }; // half width, bottom, top

const ROOM_GLSL = /* glsl */`
uniform sampler2D uNoise,uGhost; uniform float uT,uDust; const float BW=${BOARD.w.toFixed(3)},B0=${BOARD.y0.toFixed(3)},B1=${BOARD.y1.toFixed(3)};
float sunMask(vec2 p){ // light through a paned window, raking down to the right
  vec2 q=vec2(p.x*.93-p.y*.10+.35, p.y+p.x*.36+.25); q.x+=.03*sin(uT*.13);
  float s=.045+.05*smoothstep(-1.,2.,p.x);
  vec2 c=vec2(q.x/1.42+.18,q.y/1.95+.30); vec2 f=abs(fract(c)-.5); float pane=smoothstep(.478,.478-s*.8,f.x)*smoothstep(.480,.480-s*.6,f.y);
  float win=smoothstep(-2.25,-2.1,q.x)*smoothstep(1.85,1.7,q.x)*smoothstep(-3.1,-2.9,q.y)*smoothstep(2.15,2.0,q.y);
  float leaf=texture2D(uNoise,p*.09+vec2(uT*.004,sin(uT*.35)*.006)).b; 
  return pane*win*mix(.45,1.,smoothstep(.33,.55,leaf));
}
vec3 wood(vec2 p,float vert){ vec2 q=vert>.5?p.yx:p; vec4 n=texture2D(uNoise,q*vec2(.35,1.6)); vec4 m=texture2D(uNoise,q*vec2(1.2,5.)); 
  return mix(vec3(.075,.034,.016),vec3(.180,.088,.041),n.a*.75+m.r*.25); }
vec3 room(vec2 p,float fine){
  float sun=sunMask(p); vec3 SUN=vec3(1.02,.79,.50); vec3 AMB=vec3(.135,.140,.122);
  vec3 L=AMB*(1.+.25*p.y*.4)+SUN*sun; vec3 col; vec4 n=texture2D(uNoise,p*.22),m=texture2D(uNoise,p*1.7);
  float ax=abs(p.x); float fr=.085;
  if(ax<BW&&p.y>B0&&p.y<B1){
    vec3 b=mix(vec3(.0185,.0350,.0245),vec3(.0300,.0500,.0360),n.b); 
    float smear=texture2D(uNoise,vec2(p.x*.10+p.y*.05,p.y*.30-p.x*.09)).a; float cloud=texture2D(uNoise,p*.13+.2).b;
    float powder=smoothstep(.35,.95,cloud)*.5+smear*cloud*.55; powder*=.7+.6*m.r;
    b+=vec3(.040,.047,.040)*powder*uDust;
    b+=vec3(.26,.26,.225)*texture2D(uGhost,vec2(p.x/(2.*BW)+.5,(p.y-B0)/(B1-B0))).r*(.35+.65*m.r)*.30;
    float ed=min(min(BW-ax,B1-p.y),1.); L*=mix(.35,1.,smoothstep(0.,.07,B1-p.y))*mix(.55,1.,smoothstep(0.,.05,BW-ax));
    col=b*L*1.15; col+=vec3(.012,.011,.008)*sun; 
  } else if(ax<BW+fr&&p.y>B0-fr&&p.y<B1+fr){
    bool side=ax>BW&&p.y>B0-.0; vec3 w=wood(p,side?1.:0.); 
    float e=side?(ax-BW)/fr:(p.y>B1?(p.y-B1)/fr:(B0-p.y)/fr); float bev=.75+.6*smoothstep(0.,.18,e)*smoothstep(1.,.75,e);
    col=w*L*bev*1.15;
  } else if(ax<BW+.02&&p.y<=B0-fr&&p.y>B0-fr-.045){ // ledge lip
    col=wood(p*1.3,0.)*(L*1.35+.02);
  } else {
    float cream=smoothstep(.548,.552,p.y);
    vec3 g=mix(vec3(.054,.090,.052),vec3(.076,.118,.067),n.b), c=mix(vec3(.38,.36,.29),vec3(.46,.43,.35),n.b);
    col=mix(g,c,cream); col*=.86+.22*n.g; float drip=texture2D(uNoise,vec2(p.x*.8,p.y*.045)).a; col*=.88+.2*drip;
    col*=mix(1.,.55,smoothstep(.03,.0,abs(p.y-.55))); 
    float sh=smoothstep(.30,0.,B0-fr-.045-p.y)*step(p.y,B0-fr-.04)*step(ax,BW+.05); L*=1.-.62*sh;
    float ss=smoothstep(.22,0.,ax-BW-fr)*step(B0-fr,p.y)*step(p.y,B1+fr); L*=1.-.35*ss;
    float base=step(p.y,uWater+.24); if(base>.5){ col=wood(p,0.)*.75; col*=.6+.5*smoothstep(uWater+.24,uWater+.2,p.y);} 
    float wet=smoothstep(uWater+.20,uWater+.02,p.y+.05*n.g); col*=1.-.5*wet;
    col*=L*1.02;
  }
  return col;
}`;

const bgFS = /* glsl */`
precision highp float; varying vec2 vUv; uniform mat4 uInvPV; uniform float uSmear; ${WATER_GLSL} ${ROOM_GLSL}
vec2 rip(vec2 p,float k){ float e=.01; vec2 a=p*.16+uT*vec2(.010,.016),b=p*.37-uT*vec2(.021,.013);
  #define HH(q) (texture2D(uNoise,q).b)
  float h=HH(a)+.4*HH(b),hx=HH(a+vec2(e,0.))+.4*HH(b+vec2(e,0.)),hy=HH(a+vec2(0.,e))+.4*HH(b+vec2(0.,e)); return vec2(hx-h,hy-h)*k; }
float caust(vec2 p){ float a=texture2D(uNoise,p*.11+uT*.012).b,b=texture2D(uNoise,p*.13-uT*.014+.3).b; return pow(1.-abs(a-b)*3.2>0.?1.-abs(a-b)*3.2:0.,5.); }
void main(){
  vec4 f=uInvPV*vec4(vUv*2.-1.,1.,1.); vec3 d=normalize(f.xyz/f.w-uCam); vec3 lens=uCam+d*.45;
  float wl=uWater+.035*sin(lens.x*5.+uT*2.1)+.02*sin(lens.x*11.-uT*3.);
  vec3 col;
  if(lens.y>wl){
    float tw=-uCam.z/min(d.z,-1e-4); vec3 W=uCam+d*tw;
    if(W.y>uWater) col=room(W.xy,1.);
    else {
      float t=(uWater-uCam.y)/min(d.y,-1e-4); vec3 P=uCam+d*t; vec2 r=rip(P.xz,1.6);
      vec3 N=normalize(vec3(r.x,1.,r.y)); vec3 R=reflect(d,N); vec2 q=P.xy+R.xy*(P.z/max(-R.z,.05)); q.y=max(q.y,uWater+.02);
      float F=.06+.94*pow(1.-clamp(dot(-d,N),0.,1.),3.); col=mix(vec3(.010,.040,.034),room(q,0.),clamp(F*1.05,0.,.9));
      float s=sunMask(vec2(P.x-P.z*.35,uWater+P.z*.4)); col+=vec3(1.2,.95,.6)*s*pow(caust(P.xz*1.4),1.5)*.15;
      col*=mix(.45,1.,smoothstep(0.,.12,P.z));
    }
  } else {
    float y=uCam.y+d.y*5.; col=waterCol(y); float s=daylight(uCam.y);
    // blackboard smears that make the deep feel drawn
    vec2 p=uCam.xy+d.xy/max(-d.z,.2)*9.; float sm=texture2D(uNoise,vec2(p.x*.035+p.y*.02,p.y*.07-p.x*.03)).a*texture2D(uNoise,p*.045).b;
    col+=vec3(.030,.036,.031)*pow(sm,1.5)*uSmear;
    if(d.y>0.02){ float t=(uWater-uCam.y)/d.y; if(t>0.){ vec3 P=uCam+d*t; float c=caust(P.xz*1.1); float glow=exp(-length(P.xz-vec2(-.8,1.))*.16);
      col+=(vec3(.10,.30,.26)*glow+vec3(.8,.95,.75)*c*glow*.9)*exp(-t*.17)*smoothstep(.02,.35,d.y); } }
    // sun shafts
    vec2 o=vec2(-1.6,uWater+3.2); vec2 v=p*vec2(.55,1.)-o; float an=atan(v.x,-v.y); 
    float ray=texture2D(uNoise,vec2(an*.55+uT*.004,.13)).g*texture2D(uNoise,vec2(an*1.7-uT*.007,.6)).g;
    col+=vec3(.26,.52,.40)*pow(ray,2.)*1.35*pow(s,1.3)*smoothstep(1.3,.1,abs(an));
    float line=smoothstep(.035,.0,abs(lens.y-wl)); col=mix(col,vec3(.16,.30,.26),line*.6);
  }
  gl_FragColor=vec4(col,1.);
}`;

const fsQuad = `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,1.,1.); }`;

export class Stage {
  constructor(renderer, W, H) {
    this.r = renderer; this.W = W; this.H = H; this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(38, W / H, 0.03, 120);
    renderer.autoClear = false;
    const ghost = this.ghostTexture();
    this.bg = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ vertexShader: fsQuad, fragmentShader: bgFS, depthWrite: false, depthTest: false,
      uniforms: { ...U, uGhost: { value: ghost }, uInvPV: { value: new THREE.Matrix4() }, uDust: { value: 1 }, uSmear: { value: 1 } } }));
    this.bg.frustumCulled = false; this.bg.renderOrder = -10; this.scene.add(this.bg);
    const hf = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
    this.rt = new THREE.WebGLRenderTarget(W, H, { ...hf, samples: 4 });
    this.acc = new THREE.WebGLRenderTarget(W, H, { ...hf, depthBuffer: false });
    this.b = [0, 1].map(() => new THREE.WebGLRenderTarget(W >> 2, H >> 2, { ...hf, depthBuffer: false }));
    this.b2 = [0, 1].map(() => new THREE.WebGLRenderTarget(W >> 4, H >> 4, { ...hf, depthBuffer: false }));
    this.fsScene = new THREE.Scene(); this.fsCam = new THREE.Camera(); this.fsMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.fsMesh.frustumCulled = false; this.fsScene.add(this.fsMesh);
    const M = (fs, u, ex = {}) => new THREE.ShaderMaterial({ vertexShader: fsQuad, fragmentShader: 'precision highp float; varying vec2 vUv;' + fs, uniforms: u, depthTest: false, depthWrite: false, ...ex });
    this.mAdd = M(`uniform sampler2D a; uniform float k; void main(){ gl_FragColor=vec4(texture2D(a,vUv).rgb*k,1.); }`, { a: { value: null }, k: { value: 1 } }, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation, transparent: true });
    this.mBlur = M(`uniform sampler2D a; uniform vec2 d; uniform float th; void main(){ vec3 s=vec3(0.); float w=0.; for(int i=-6;i<=6;i++){ float g=exp(-float(i*i)/14.); s+=max(texture2D(a,vUv+d*float(i)).rgb-th,0.)*g; w+=g; } gl_FragColor=vec4(s/w,1.); }`, { a: { value: null }, d: { value: new THREE.Vector2() }, th: { value: 0 } });
    this.mFin = M(`uniform sampler2D a,b,c,uNoise; uniform vec2 res; uniform float uT,uFade;
      vec3 tm(vec3 x){ x*=1.18; return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
      void main(){ vec2 q=vUv-.5; vec2 e=q*dot(q,q)*.0035; vec3 s=vec3(texture2D(a,vUv+e).r,texture2D(a,vUv).g,texture2D(a,vUv-e).b);
        s+=texture2D(b,vUv).rgb*.20+texture2D(c,vUv).rgb*.34; float v=1.-dot(q*vec2(1.05,.92),q*vec2(1.05,.92))*1.15; s*=mix(.35,1.,clamp(v,0.,1.));
        s=pow(tm(s),vec3(1./2.2)); s=mix(s,s*s*(3.-2.*s),.22);
        vec2 j=vec2(fract(sin(floor(uT*30.)*12.989)*43758.5),fract(sin(floor(uT*30.)*78.23)*12543.1));
        float g=texture2D(uNoise,vUv*res/512.*.9+j).r+texture2D(uNoise,vUv*res/512.*1.31-j.yx).r-1.; s+=g*.030*(1.-s.g*.6);
        gl_FragColor=vec4(s*uFade,1.); }`, { a: { value: null }, b: { value: null }, c: { value: null }, uNoise: U.uNoise, uT: U.uT, res: { value: new THREE.Vector2(W, H) }, uFade: { value: 1 } });
    this.stick = this.makeStick(); this.scene.add(this.stick); this.eraser = this.makeEraser(); this.scene.add(this.eraser);
  }
  ghostTexture() { // half-erased lessons
    const c = document.createElement('canvas'); c.width = 1024; c.height = Math.round((1024 * (BOARD.y1 - BOARD.y0)) / (2 * BOARD.w)); const g = c.getContext('2d'), k = 1024 / (2 * BOARD.w), r = rng(4);
    g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height); g.lineCap = g.lineJoin = 'round'; g.filter = 'blur(2.2px)';
    for (const [s, x, y, z, a] of [['7 x 8 = 56', -1.9, 1.15, 0.16, 0.5], ['a + b', 1.05, 1.3, 0.2, 0.4], ['h = 4,000 m ?', 0.35, -0.35, 0.13, 0.45], ['oceans', -1.7, -0.9, 0.2, 0.42], ['y = 2x + 1', 0.6, -1.35, 0.17, 0.5], ['1 atm / 10 m', -0.75, -1.4, 0.12, 0.45], ['9.81', -1.95, 0.2, 0.15, 0.35]]) {
      g.strokeStyle = `rgba(255,255,255,${a})`; g.lineWidth = 0.022 * k;
      for (const p of layoutText(s, x, y, z)) { g.beginPath(); p.forEach(([px, py], i) => g[i ? 'lineTo' : 'moveTo']((px + BOARD.w) * k, (BOARD.y1 - py) * k)); g.stroke(); }
    }
    g.filter = 'blur(9px)'; for (let i = 0; i < 26; i++) { g.strokeStyle = `rgba(${r() > 0.45 ? '0,0,0,.4' : '255,255,255,.055'})`; g.lineWidth = 40 + r() * 50; const x = r() * 1024, y = r() * c.height; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 150, y - 60 - r() * 60, x + 260 + r() * 160, y + (r() - 0.5) * 120); g.stroke(); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; t.anisotropy = 4; return t;
  }
  lit(color, o = {}) { // simple lit surface that shares the room's light
    return new THREE.ShaderMaterial({ side: THREE.DoubleSide, transparent: !!o.alpha, depthWrite: !o.alpha, uniforms: { ...U, uC: { value: new THREE.Vector3(...color) }, uA: { value: o.alpha || 1 }, uGrain: { value: o.grain || 3 } },
      vertexShader: `varying vec3 vN,vW,vO; void main(){ vO=position; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vN=normalize(mat3(modelMatrix)*normal); gl_Position=projectionMatrix*viewMatrix*w; }`,
      fragmentShader: `precision highp float; varying vec3 vN,vW,vO; uniform sampler2D uNoise; uniform vec3 uC; uniform float uA,uGrain,uT; ${WATER_GLSL}
        void main(){ vec3 N=normalize(vN); if(dot(N,cameraPosition-vW)<0.) N=-N; float up=step(uWater,vW.y); vec3 L=normalize(vec3(-.55,.62,.56)); float d=max(dot(N,L),0.);
          float n=texture2D(uNoise,vO.xy*uGrain+vO.z*uGrain).a; float day=mix(.42+.45*daylight(vW.y),1.,up);
          vec3 c=uC*(.72+.5*n)*(vec3(.15,.16,.15)+vec3(1.02,.76,.46)*d*mix(.6,1.,up))*mix(1.,1.05,up)*day; 
          if(up<.5&&uCam.y>uWater) discard;
          gl_FragColor=vec4(c,uA); }` });
  }
  makeStick() {
    const g = new THREE.Group(), len = 0.42, rad = 0.034, geo = new THREE.CylinderGeometry(rad, rad * 0.93, len, 28, 6); geo.translate(0, len / 2, 0);
    const p = geo.attributes.position, r = rng(3); for (let i = 0; i < p.count; i++) if (p.getY(i) < 0.01) p.setY(i, r() * 0.008);
    geo.computeVertexNormals(); const body = new THREE.Mesh(geo, this.lit([0.62, 0.63, 0.60], { grain: 5 })); g.add(body); g.body = body; body.renderOrder = 9;
    // shadow thrown on the board
    const sg = new THREE.PlaneGeometry(1, 1); sg.translate(0, 0.5, 0);
    g.shadow = new THREE.Mesh(sg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uK: { value: 1 } }, vertexShader: `varying vec2 v; void main(){ v=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: `varying vec2 v; uniform float uK; void main(){ float s=.12+.28*v.y; float a=smoothstep(1.,1.-s*2.,abs(v.x*2.-1.))*smoothstep(0.,.03,v.y)*smoothstep(1.,.8,v.y); gl_FragColor=vec4(0.,0.,0.,a*uK*.62); }` }));
    g.shadow.renderOrder = 4; this.scene.add(g.shadow); return g;
  }
  makeEraser() {
    const g = new THREE.Group(), a = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.24, 0.09), this.lit([0.05, 0.05, 0.055])), b = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.26, 0.09), this.lit([0.19, 0.105, 0.055], { grain: 2 }));
    a.position.z = 0.045; b.position.z = 0.135; g.add(a, b); g.visible = false; return g;
  }
  placeStick(tip, t) {
    const s = this.stick; s.visible = s.shadow.visible = !!tip && tip.show !== false; if (!s.visible) return;
    const lift = tip.on ? 0 : Math.min(0.10, tip.idle * 0.5), [x, y, z] = tip.p, wob = Math.sin(t * 23) * 0.02;
    s.position.set(x, y, z + 0.012 + lift); const dir = new THREE.Vector3(0.62 + wob, -0.52 + wob, 0.62).normalize();
    s.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir); const k = tip.scale || 1; s.scale.setScalar(k);
    const under = y < U.uWater.value; s.shadow.visible = !under; s.shadow.position.set(x + lift * 0.9, y - lift * 0.9, 0.003); s.shadow.rotation.z = -Math.PI / 2 - 0.52; s.shadow.scale.set(0.085 * k, 0.62 * k, 1);
  }
  pass(mat, target) { this.fsMesh.material = mat; this.r.setRenderTarget(target); this.r.render(this.fsScene, this.fsCam); }
  // `pose(t)` updates the whole world for time t. samples > 1 averages sub-frames for motion blur.
  render(t, pose, samples, shutter = 0.5 / 30) {
    const r = this.r; r.setRenderTarget(this.acc); r.setClearColor(0, 1); r.clear();
    for (let i = 0; i < samples; i++) {
      const ti = t + (samples > 1 ? ((i + 0.5) / samples - 0.5) * shutter : 0);
      U.uT.value = ti; pose(ti, t); this.camera.updateMatrixWorld(); U.uCam.value.copy(this.camera.position);
      this.bg.material.uniforms.uInvPV.value.copy(this.camera.projectionMatrix).multiply(this.camera.matrixWorldInverse).invert();
      r.setRenderTarget(this.rt); r.clear(); r.render(this.scene, this.camera);
      this.mAdd.uniforms.a.value = this.rt.texture; this.mAdd.uniforms.k.value = 1 / samples; this.pass(this.mAdd, this.acc);
    }
    U.uT.value = t; const B = this.mBlur.uniforms, go = (src, dst, dx, dy, th) => { B.a.value = src.texture; B.d.value.set(dx, dy); B.th.value = th; this.pass(this.mBlur, dst); };
    const w = this.W >> 2, h = this.H >> 2, w2 = this.W >> 4, h2 = this.H >> 4;
    go(this.acc, this.b[0], 1 / w, 0, 0.42); go(this.b[0], this.b[1], 0, 1 / h, 0); go(this.b[1], this.b2[0], 1.3 / w2, 0, 0); go(this.b2[0], this.b2[1], 0, 1.3 / h2, 0);
    const F = this.mFin.uniforms; F.a.value = this.acc.texture; F.b.value = this.b[1].texture; F.c.value = this.b2[1].texture; this.pass(this.mFin, null);
  }
}

// A wooden school chair, front to camera, seat at y = 0.
export function schoolChair(stage) {
  const g = new THREE.Group(), w = stage.lit([0.215, 0.112, 0.052], { grain: 1.5 }), add = (a, b, c, x, y, z, rx = 0) => { const m = new THREE.Mesh(new THREE.BoxGeometry(a, b, c), w); m.position.set(x, y, z); m.rotation.x = rx; g.add(m); };
  add(0.62, 0.045, 0.58, 0, 0, 0); for (const x of [-0.27, 0.27]) { add(0.05, 1.45, 0.05, x, 0.0, -0.27, -0.05); add(0.05, 0.72, 0.05, x, -0.36, 0.25); }
  add(0.56, 0.16, 0.03, 0, 0.62, -0.31, -0.05); add(0.56, 0.10, 0.03, 0, 0.36, -0.295, -0.05); add(0.5, 0.04, 0.03, 0, -0.35, 0.25); return g;
}
export { chalkSolid };
