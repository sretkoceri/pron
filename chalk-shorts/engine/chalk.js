// Chalk primitives: seeded noise, single-stroke handwriting, ribbon strokes, chalk-shaded meshes, dust.
// Everything is a pure function of time `t`, so any frame can be rendered on its own.
import * as THREE from 'three';

export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const lerp = (a, b, t) => a + (b - a) * t;
export function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// ---------- tiling noise texture: R fine tooth, G medium, B soft clouds, A streaks ----------
export function makeNoise(size = 512) {
  const layer = (cells, cellsY, seed) => {
    const r = rng(seed), g = new Float32Array(cells * cellsY).map(() => r());
    return (x, y) => {
      const u = (x / size) * cells, v = (y / size) * cellsY, i = Math.floor(u), j = Math.floor(v);
      let a = u - i, b = v - j; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b);
      const G = (p, q) => g[(((q % cellsY) + cellsY) % cellsY) * cells + (((p % cells) + cells) % cells)];
      return lerp(lerp(G(i, j), G(i + 1, j), a), lerp(G(i, j + 1), G(i + 1, j + 1), a), b);
    };
  };
  const oct = (c, cy, n, seed, gain) => {
    const L = [], W = []; let w = 1, s = 0;
    for (let k = 0; k < n; k++) { L.push(layer(c << k, cy << k, seed + k)); W.push(w); s += w; w *= gain; }
    return (x, y) => { let v = 0; for (let k = 0; k < n; k++) v += L[k](x, y) * W[k]; return v / s; };
  };
  const ch = [oct(128, 128, 2, 11, 0.9), oct(32, 32, 4, 21, 0.7), oct(4, 4, 6, 31, 0.55), oct(4, 64, 3, 41, 0.75)];
  const d = new Uint8Array(size * size * 4);
  ch.forEach((f, c) => {
    const v = new Float32Array(size * size); let lo = 1, hi = 0;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const q = f(x, y); v[y * size + x] = q; lo = Math.min(lo, q); hi = Math.max(hi, q); }
    for (let i = 0; i < v.length; i++) d[i * 4 + c] = ((v[i] - lo) / (hi - lo)) * 255;
  });
  const t = new THREE.DataTexture(d, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

// Shared uniforms. `uT` is film time; `uWater` the water level; `uSunEnd` where daylight dies.
export const U = {
  uT: { value: 0 }, uNoise: { value: null }, uWater: { value: -1e4 }, uSunEnd: { value: -2e4 }, uCam: { value: new THREE.Vector3() },
  uLamp: { value: new THREE.Vector4(0, -1e5, 0, 1) }, uLampOn: { value: 0 },
};

export const WATER_GLSL = /* glsl */`
uniform float uWater, uSunEnd; uniform vec3 uCam;
float daylight(float y){ return pow(clamp((y-uSunEnd)/(uWater-uSunEnd),0.,1.),1.7); }
vec3 waterCol(float y){
  float s=daylight(y);
  return mix(vec3(.0026,.0082,.0062), vec3(.013,.074,.063), s);
}`;

// ---------- handwriting ----------
let FONT = null;
export async function loadFont(url) { FONT = await (await fetch(url)).json(); }
export function textWidth(str, size, slant = 0.1) { let x = 0; for (const c of str) x += (FONT[c] || FONT[' '])[0]; return (x / 700) * size; }

function resample(pts, step) {
  // Catmull-Rom smoothing, then even spacing
  if (pts.length < 2) return pts;
  const P = [], n = pts.length;
  for (let i = 0; i < n - 1; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[i], c = pts[i + 1], d = pts[Math.min(n - 1, i + 2)];
    const len = Math.hypot(c[0] - b[0], c[1] - b[1], (c[2] || 0) - (b[2] || 0));
    const m = Math.max(1, Math.min(24, Math.ceil(len / step)));
    for (let k = 0; k < m; k++) {
      const t = k / m, t2 = t * t, t3 = t2 * t;
      P.push([0, 1, 2].map((q) => 0.5 * (2 * (b[q] || 0) + ((c[q] || 0) - (a[q] || 0)) * t + (2 * (a[q] || 0) - 5 * (b[q] || 0) + 4 * (c[q] || 0) - (d[q] || 0)) * t2 + (3 * (b[q] || 0) - (a[q] || 0) - 3 * (c[q] || 0) + (d[q] || 0)) * t3)));
    }
  }
  const e = pts[n - 1]; P.push([e[0], e[1], e[2] || 0]);
  return P;
}
function splitCorners(pts, cosMax = 0.55) {
  const out = [[pts[0]]];
  for (let i = 1; i < pts.length; i++) {
    out[out.length - 1].push(pts[i]);
    if (i < pts.length - 1) {
      const a = [0, 1, 2].map((q) => (pts[i][q] || 0) - (pts[i - 1][q] || 0)), b = [0, 1, 2].map((q) => (pts[i + 1][q] || 0) - (pts[i][q] || 0));
      const d = (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (Math.hypot(...a) * Math.hypot(...b) + 1e-9);
      if (d < cosMax) out.push([pts[i]]);
    }
  }
  return out;
}
const plen = (p) => { let s = 0; for (let i = 1; i < p.length; i++) s += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1], (p[i][2] || 0) - (p[i - 1][2] || 0)); return s; };

// Lay out text as pen strokes. (x, y) is the left end of the baseline; size is cap height.
export function layoutText(str, x, y, size, { slant = 0.12, z = 0, seed = 1, wobble = 0.012 } = {}) {
  const r = rng(seed * 977 + str.length), k = size / 700, out = []; let cx = x;
  for (const ch of str) {
    const [adv, polys] = FONT[ch] || FONT[' '];
    const dy = (r() - 0.5) * size * wobble * 4, sc = 1 + (r() - 0.5) * wobble * 4;
    for (const p of polys) out.push(p.map(([a, b]) => [cx + (a + b * slant) * k * sc, y + dy + b * k * sc, z]));
    cx += adv * k;
  }
  return out;
}

// ---------- strokes ----------
const strokeVS = /* glsl */`
attribute vec3 dir; attribute vec4 info; attribute vec3 info2; // info: side, along, time, width ; info2: seed, tOut, gain
varying vec4 vI; varying vec3 vI2; varying vec3 vW; uniform float uWide;
void main(){
  vec4 w=modelMatrix*vec4(position,1.); vec3 d=normalize(mat3(modelMatrix)*dir);
  vec3 v=normalize(cameraPosition-w.xyz); vec3 n=normalize(cross(d,v));
  w.xyz+=n*info.x*info.w*.5*uWide; vI=info; vI2=info2; vW=w.xyz;
  gl_Position=projectionMatrix*viewMatrix*w;
}`;
const strokeFS = /* glsl */`
precision highp float; varying vec4 vI; varying vec3 vI2; varying vec3 vW;
uniform sampler2D uNoise; uniform float uT,uWide,uGain,uGrain,uFog; ${WATER_GLSL}
void main(){
  if(vI.z>uT) discard;
  float v=abs(vI.x);
  vec2 g=vW.xy*uGrain+vI2.x;
  float a;
  if(uWide>1.5){ // powder halo
    float c=texture2D(uNoise,g*.35).g; a=pow(1.-v,2.2)*.10*smoothstep(.2,.8,c);
  } else {
    vec4 n=texture2D(uNoise,g), n2=texture2D(uNoise,g*.31+.37);
    float edge=1.-smoothstep(.58,1.,v+(n.g-.5)*.75);
    float tooth=smoothstep(.26,.60,n.r*.66+n2.g*.5-.16*v);
    a=edge*mix(.22,1.,tooth);
    a*=.86+.14*smoothstep(.0,.05,uT-vI.z);
  }
  if(vI2.y>0.){ float k=(uT-vI2.y)*3.+texture2D(uNoise,vW.xy*.8).a*.6; a*=mix(1.,.05,clamp(k,0.,1.))*(1.-smoothstep(.6,1.3,uT-vI2.y)); }
  float dist=distance(cameraPosition,vW);
  a*=uGain*vI2.z*exp(-dist*uFog);
  gl_FragColor=vec4(vI2.z<0.?vec3(.004,.008,.006):vec3(.80,.79,.73),clamp(abs(a),0.,1.));
}`;

export class Strokes {
  // list of {pts, t0, t1, width, tOut, gain}
  constructor(list, { gain = 1, halo = true, grain = 2.2, fog = 0, additive = false } = {}) {
    const pos = [], dir = [], info = [], info2 = [], idx = []; let base = 0, sid = 0;
    for (const s of list) {
      const total = plen(s.pts) || 1e-6; let acc = 0;
      for (const seg0 of splitCorners(s.pts)) {
        const L = plen(seg0); if (seg0.length < 2) continue;
        const seg = resample(seg0, s.step || s.width * 0.8), hw = s.width * 0.35, m = seg.length;
        const ext = (a, b) => { const l = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) || 1; return [0, 1, 2].map((q) => a[q] + ((a[q] - b[q]) / l) * hw); };
        seg[0] = ext(seg[0], seg[1]); seg[m - 1] = ext(seg[m - 1], seg[m - 2]);
        let al = 0; const sd = (sid++ * 0.618) % 7;
        for (let i = 0; i < m; i++) {
          if (i) al += Math.hypot(...[0, 1, 2].map((q) => seg[i][q] - seg[i - 1][q]));
          const p = seg[Math.max(0, i - 1)], n = seg[Math.min(m - 1, i + 1)], d = [0, 1, 2].map((q) => n[q] - p[q]);
          const f = clamp((acc + Math.min(al, L)) / total), tt = s.timeAt ? s.timeAt(seg[i]) : lerp(s.t0, s.t1, f);
          const tOut = typeof s.tOut === 'function' ? s.tOut(seg[i]) : s.tOut || -1;
          for (const sg of [-1, 1]) { pos.push(...seg[i]); dir.push(...d); info.push(sg, al, tt, s.width * (s.taper ? s.taper(f) : 1)); info2.push(sd, tOut, s.gain ?? 1); }
          if (i) idx.push(base - 2, base - 1, base, base - 1, base + 1, base);
          base += 2;
        }
        acc += L;
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('dir', new THREE.Float32BufferAttribute(dir, 3));
    g.setAttribute('info', new THREE.Float32BufferAttribute(info, 4)); g.setAttribute('info2', new THREE.Float32BufferAttribute(info2, 3));
    g.setIndex(idx);
    this.group = new THREE.Group(); this.uGain = { value: gain };
    for (const wide of halo ? [5, 1] : [1]) {
      const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
        vertexShader: strokeVS, fragmentShader: strokeFS, transparent: true, depthWrite: false, side: THREE.DoubleSide,
        blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
        uniforms: { ...U, uWide: { value: wide }, uGain: this.uGain, uGrain: { value: grain }, uFog: { value: fog } },
      }));
      m.frustumCulled = false; m.renderOrder = 5; this.group.add(m);
    }
    this.geometry = g;
  }
}

// The pen: turns text and lines into timed strokes and remembers where the tip is, for the chalk stick, dust and sound.
export class Pen {
  constructor() { this.list = []; this.moves = []; }
  // Write polylines between t0 and t1; pen lifts take a share of the time.
  write(polys, t0, t1, width, opt = {}) {
    const LIFT = opt.lift ?? 0.35; let total = 0, prev = null; const segs = [];
    for (const p of polys) {
      const hop = prev ? Math.hypot(p[0][0] - prev[0], p[0][1] - prev[1]) * LIFT : 0, L = Math.max(plen(p), width * 0.6);
      segs.push([p, hop, L]); total += hop + L; prev = p[p.length - 1];
    }
    let a = 0;
    for (const [p, hop, L] of segs) {
      a += hop; const s0 = lerp(t0, t1, a / total); a += L; const s1 = lerp(t0, t1, a / total);
      this.list.push({ pts: p, t0: s0, t1: s1, width, ...opt }); this.moves.push({ pts: p, t0: s0, t1: s1, L });
    }
    return this;
  }
  text(str, x, y, size, t0, t1, opt = {}) { return this.write(layoutText(str, x, y, size, opt), t0, t1, opt.width || size * 0.115, opt); }
  finish() { this.moves.sort((a, b) => a.t0 - b.t0); return this; }
  // tip position at time t; `on` is contact
  tip(t) {
    const M = this.moves; if (!M.length || t < M[0].t0 - 0.6) return null;
    let i = M.findIndex((m) => m.t1 >= t); if (i < 0) { const l = M[M.length - 1]; return { p: l.pts[l.pts.length - 1], on: false, idle: t - l.t1 }; }
    const m = M[i];
    if (t >= m.t0) {
      let want = ((t - m.t0) / (m.t1 - m.t0)) * plen(m.pts);
      for (let k = 1; k < m.pts.length; k++) {
        const a = m.pts[k - 1], b = m.pts[k], l = Math.hypot(b[0] - a[0], b[1] - a[1], (b[2] || 0) - (a[2] || 0));
        if (want <= l) return { p: [0, 1, 2].map((q) => lerp(a[q] || 0, b[q] || 0, want / (l || 1))), on: true, idle: 0 }; want -= l;
      }
      return { p: m.pts[m.pts.length - 1], on: true, idle: 0 };
    }
    if (!i) return { p: m.pts[0], on: false, idle: m.t0 - t };
    const q = M[i - 1], a = q.pts[q.pts.length - 1], b = m.pts[0], gap = m.t0 - q.t1, f = smooth(0, 1, gap > 0.8 ? (t - (m.t0 - 0.8)) / 0.8 : (t - q.t1) / gap);
    return { p: [0, 1, 2].map((k) => lerp(a[k] || 0, b[k] || 0, f)), on: false, idle: Math.min(t - q.t1, m.t0 - t) };
  }
}

// ---------- chalk-shaded solids ----------
const solidVS = /* glsl */`
varying vec3 vO,vN,vW; uniform float uT; uniform vec4 uSwim; // amp, freq, speed, axis scale
void main(){
  vec3 p=position,n=normal;
  if(uSwim.x!=0.){ float k=smoothstep(.1,1.,(p.x*uSwim.w)+.5); float a=uSwim.x*k*k*sin(p.x*uSwim.y-uT*uSwim.z);
    #ifdef SWIM_Z
    p.z+=a;
    #else
    p.y+=a;
    #endif
  }
  vO=position; vec4 w=modelMatrix*vec4(p,1.); vW=w.xyz; vN=normalize(mat3(modelMatrix)*n);
  gl_Position=projectionMatrix*viewMatrix*w;
}`;
const solidFS = /* glsl */`
precision highp float; varying vec3 vO,vN,vW; uniform sampler2D uNoise;
uniform float uT,uReveal,uScale,uGain,uFog,uAmb,uLampOn; uniform vec3 uLight,uAxis; uniform vec4 uLamp; uniform float uRim; ${WATER_GLSL}
void main(){
  vec3 N=normalize(vN),V=normalize(cameraPosition-vW); if(dot(N,V)<0.) N=-N;
  vec3 b=pow(abs(N),vec3(3.)); b/=b.x+b.y+b.z; vec3 o=vO*uScale;
  vec4 h=texture2D(uNoise,o.zy)*b.x+texture2D(uNoise,o.xz)*b.y+texture2D(uNoise,o.xy)*b.z;
  vec4 c=texture2D(uNoise,o.zy*.23)*b.x+texture2D(uNoise,o.xz*.23)*b.y+texture2D(uNoise,o.xy*.23)*b.z;
  float r=dot(vO,uAxis)+.5+(c.g-.5)*.35; if(r>uReveal) discard;
  float l=clamp(dot(N,normalize(uLight))*.55+.45,0.,1.); l=pow(l,2.6);
  float rim=pow(1.-abs(dot(N,V)),2.6)*uRim;
  if(uLampOn>0.){ float q=distance(vW,uLamp.xyz)/uLamp.w; l=l*.25+uLampOn*1.5*exp(-q*q*2.2)*(.55+.45*N.y); }
  vec3 o2=o*2.7; vec4 h2=texture2D(uNoise,o2.yz)*b.x+texture2D(uNoise,o2.zx)*b.y+texture2D(uNoise,o2.yx)*b.z; float grit=h.a*.30+h2.a*.28+h2.r*.27+c.g*.25;
  float k=smoothstep(grit-.24,grit+.42,l*.98+rim*.40);
  float lum=uAmb+k*(.10+.50*l)+rim*.16*(.4+.6*h2.r);
  lum+=smoothstep(.12,0.,uReveal-r)*.7*step(uReveal,1.4);
  vec3 bg=waterCol(vW.y); float f=exp(-distance(cameraPosition,vW)*uFog);
  gl_FragColor=vec4(mix(bg,bg*.6+vec3(.80,.80,.745)*lum*uGain,f),1.);
}`;
export function chalkSolid(geo, o = {}) {
  geo.computeBoundingBox(); const bb = geo.boundingBox, s = new THREE.Vector3(); bb.getSize(s);
  const ax = o.axis || new THREE.Vector3(1, 0, 0); // reveal runs along this axis, normalised to 0..1
  const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    vertexShader: solidVS, fragmentShader: solidFS, side: THREE.DoubleSide, defines: o.swimZ ? { SWIM_Z: 1 } : {},
    uniforms: { ...U, uReveal: { value: 2 }, uScale: { value: o.scale || 0.9 }, uGain: { value: o.gain ?? 1 }, uFog: { value: o.fog ?? 0.02 }, uAmb: { value: o.amb ?? 0.03 },
      uLight: { value: o.light || new THREE.Vector3(-0.5, 0.8, 0.5) }, uAxis: { value: ax }, uSwim: { value: o.swim || new THREE.Vector4() }, uRim: { value: o.rim ?? 1 }, uLampOn: { value: 0 } },
  }));
  m.frustumCulled = false; return m;
}

// Naive surface nets: turns a signed distance function into a smooth mesh.
export function sdfMesh(f, lo, hi, cell) {
  const n = lo.map((a, i) => Math.ceil((hi[i] - a) / cell) + 1), [X, Y, Z] = n, v = new Float32Array(X * Y * Z), id = (i, j, k) => (k * Y + j) * X + i;
  for (let k = 0; k < Z; k++) for (let j = 0; j < Y; j++) for (let i = 0; i < X; i++) v[id(i, j, k)] = f(lo[0] + i * cell, lo[1] + j * cell, lo[2] + k * cell);
  const vi = new Int32Array(X * Y * Z).fill(-1), P = [], N = [], I = [];
  const C = []; for (let c = 0; c < 8; c++) C.push([c & 1, (c >> 1) & 1, c >> 2]);
  const E = []; for (let a = 0; a < 8; a++) for (const b of [1, 2, 4]) if (!(a & b)) E.push([a, a | b]);
  for (let k = 0; k < Z - 1; k++) for (let j = 0; j < Y - 1; j++) for (let i = 0; i < X - 1; i++) {
    const q = C.map(([a, b, c]) => v[id(i + a, j + b, k + c)]); let s = [0, 0, 0], m = 0;
    for (const [a, b] of E) if (q[a] < 0 !== q[b] < 0) { const t = q[a] / (q[a] - q[b]); for (let d = 0; d < 3; d++) s[d] += lerp(C[a][d], C[b][d], t); m++; }
    if (!m) continue;
    const p = [i, j, k].map((g, d) => lo[d] + (g + s[d] / m) * cell), e = cell * 0.5;
    const g = [f(p[0] + e, p[1], p[2]) - f(p[0] - e, p[1], p[2]), f(p[0], p[1] + e, p[2]) - f(p[0], p[1] - e, p[2]), f(p[0], p[1], p[2] + e) - f(p[0], p[1], p[2] - e)], l = Math.hypot(...g) || 1;
    vi[id(i, j, k)] = P.length / 3; P.push(...p); N.push(...g.map((x) => x / l));
  }
  const quad = (a, b, c, d) => { if (a >= 0 && b >= 0 && c >= 0 && d >= 0) I.push(a, b, c, a, c, d); };
  for (let k = 1; k < Z - 1; k++) for (let j = 1; j < Y - 1; j++) for (let i = 1; i < X - 1; i++) {
    const s = v[id(i, j, k)] < 0;
    if (s !== v[id(i + 1, j, k)] < 0) quad(vi[id(i, j - 1, k - 1)], vi[id(i, j, k - 1)], vi[id(i, j, k)], vi[id(i, j - 1, k)]);
    if (s !== v[id(i, j + 1, k)] < 0) quad(vi[id(i - 1, j, k - 1)], vi[id(i, j, k - 1)], vi[id(i, j, k)], vi[id(i - 1, j, k)]);
    if (s !== v[id(i, j, k + 1)] < 0) quad(vi[id(i - 1, j - 1, k)], vi[id(i, j - 1, k)], vi[id(i, j, k)], vi[id(i - 1, j, k)]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setIndex(I);
  return g;
}
export const sd = {
  cone(p, a, b, r1, r2) { // round cone / capsule, cheap version
    const ba = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], pa = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
    const h = clamp((pa[0] * ba[0] + pa[1] * ba[1] + pa[2] * ba[2]) / (ba[0] ** 2 + ba[1] ** 2 + ba[2] ** 2));
    return Math.hypot(pa[0] - ba[0] * h, pa[1] - ba[1] * h, pa[2] - ba[2] * h) - lerp(r1, r2, h);
  },
  ell(p, c, r) { const k0 = Math.hypot((p[0] - c[0]) / r[0], (p[1] - c[1]) / r[1], (p[2] - c[2]) / r[2]); const k1 = Math.hypot((p[0] - c[0]) / r[0] ** 2, (p[1] - c[1]) / r[1] ** 2, (p[2] - c[2]) / r[2] ** 2); return k1 < 1e-9 ? -Math.min(...r) : (k0 * (k0 - 1)) / k1; },
  smin(a, b, k) { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; },
};

// Points that swirl in and settle on a surface while it is being revealed.
export function assembleDust(geo, count, t0, dur, { spread = 1.6, size = 0.012, axis = new THREE.Vector3(1, 0, 0), seed = 5 } = {}) {
  const r = rng(seed), P = geo.attributes.position, pos = [], off = [], tm = [];
  for (let i = 0; i < count; i++) {
    const k = Math.floor(r() * P.count), p = [P.getX(k), P.getY(k), P.getZ(k)]; pos.push(...p.map((v) => v + (r() - 0.5) * size * 3));
    const a = r() * 6.283, h = r() * 2 - 1, q = spread * (0.3 + r()); off.push(Math.cos(a) * q, h * q * 0.7 + q * 0.3, Math.sin(a) * q * 0.6);
    tm.push(t0 + dur * clamp(axis.dot(new THREE.Vector3(...p)) + 0.5 + (r() - 0.5) * 0.3) - 0.1, 0.5 + r() * 0.8, r());
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('off', new THREE.Float32BufferAttribute(off, 3)); g.setAttribute('tm', new THREE.Float32BufferAttribute(tm, 3));
  const m = new THREE.Points(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { ...U, uSize: { value: size } },
    vertexShader: `attribute vec3 off,tm; uniform float uT,uSize; varying float vA;
    void main(){ float k=clamp((uT-tm.x+tm.y)/tm.y,0.,1.); float e=1.-pow(1.-k,3.); float s=(1.-e);
      vec3 o=off; float a=s*3.; o.xz=mat2(cos(a),-sin(a),sin(a),cos(a))*o.xz; vec4 w=modelMatrix*vec4(position+o*s,1.);
      vA=smoothstep(0.,.25,k)*(1.-smoothstep(.0,.7,uT-tm.x))*(.4+.6*tm.z); vec4 mv=viewMatrix*w; gl_Position=projectionMatrix*mv;
      gl_PointSize=clamp(uSize*(.5+tm.z)*projectionMatrix[1][1]*960./-mv.z,1.,14.); if(vA<=0.) gl_Position=vec4(9.,9.,9.,1.); }`,
    fragmentShader: `precision highp float; varying float vA; void main(){ float d=length(gl_PointCoord-.5); gl_FragColor=vec4(.86,.85,.79,vA*smoothstep(.5,.2,d)); }`,
  }));
  m.frustumCulled = false; m.renderOrder = 6; return m;
}

// Crumbs falling from the chalk tip.
export function tipDust(pen, tEnd, rate = 90, size = 0.007) {
  const r = rng(77), pos = [], vel = [], tm = [];
  for (let t = 0; t < tEnd; t += 1 / rate) {
    const q = pen.tip(t); if (!q || !q.on) continue;
    pos.push(...q.p.map((v, i) => v + (r() - 0.5) * 0.012 + (i === 2 ? 0.01 : 0))); vel.push((r() - 0.5) * 0.35, (r() - 0.3) * 0.25, r() * 0.25); tm.push(t, 0.5 + r() * 1.1, r());
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('vel', new THREE.Float32BufferAttribute(vel, 3)); g.setAttribute('tm', new THREE.Float32BufferAttribute(tm, 3));
  const m = new THREE.Points(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { ...U, uSize: { value: size } },
    vertexShader: `attribute vec3 vel,tm; uniform float uT,uSize,uWater; varying float vA;
    void main(){ float a=uT-tm.x; float g=position.y<uWater?.12:1.5; vec3 p=position+vel*a*(position.y<uWater?.6:1.)-vec3(0.,g*a*a,0.);
      vA=(a>0.&&a<tm.y)?(1.-a/tm.y)*(.35+.65*tm.z):0.; vec4 mv=viewMatrix*vec4(p,1.); gl_Position=vA>0.?projectionMatrix*mv:vec4(9.,9.,9.,1.);
      gl_PointSize=clamp(uSize*(.4+tm.z)*projectionMatrix[1][1]*960./-mv.z,1.,22.); }`,
    fragmentShader: `precision highp float; varying float vA; void main(){ float d=length(gl_PointCoord-.5); gl_FragColor=vec4(.88,.86,.78,vA*smoothstep(.5,.25,d)); }`,
  }));
  m.frustumCulled = false; m.renderOrder = 7; return m;
}

// Drifting motes in a box that wraps around the camera.
export function motes(count = 2600, box = 14) {
  const r = rng(9), p = [], s = []; for (let i = 0; i < count; i++) { p.push(r() * box, r() * box, r() * box); s.push(r(), r() * 6.28); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('s', new THREE.Float32BufferAttribute(s, 2));
  const m = new THREE.Points(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { ...U, uBox: { value: box } },
    vertexShader: `attribute vec2 s; uniform float uT,uBox,uWater; varying float vA;
    void main(){ vec3 q=position+vec3(sin(uT*.3+s.y)*.2,-uT*.10*(.5+s.x),cos(uT*.23+s.y)*.2); vec3 c=cameraPosition-vec3(0.,0.,uBox*.45);
      q=mod(q-c+uBox*.5,uBox)-uBox*.5+c; vec4 mv=viewMatrix*vec4(q,1.); gl_Position=projectionMatrix*mv; float d=-mv.z;
      vA=(.10+.5*s.x*s.x)*smoothstep(.4,1.6,d)*exp(-d*.10); if(q.y>uWater-.05) vA=0.; gl_PointSize=clamp((.006+.012*s.x)*projectionMatrix[1][1]*960./d,1.,16.); }`,
    fragmentShader: `precision highp float; varying float vA; void main(){ float d=length(gl_PointCoord-.5); gl_FragColor=vec4(.75,.80,.74,vA*smoothstep(.5,.1,d)); }`,
  }));
  m.frustumCulled = false; m.renderOrder = 8; return m;
}
