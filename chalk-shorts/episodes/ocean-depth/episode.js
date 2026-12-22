// "How deep is the ocean?" - one chalk line, from a classroom blackboard to the bottom of the sea.
import * as THREE from 'three';
import { U, makeNoise, loadFont, Pen, Strokes, layoutText, textWidth, chalkSolid, assembleDust, tipDust, motes, clamp, smooth, lerp, rng } from '../../engine/chalk.js';
import { Stage, schoolChair, BOARD } from '../../engine/stage.js';
import * as M from './models.js';

export const DURATION = 54.2;
const WATER = -3.6, LX = -0.98; // water level, x of the depth line
// film time, y of the chalk tip on the depth line
const TAPE = [[2.55, -0.42], [4.3, WATER], [6.1, -8.6], [9.9, -8.6], [11.2, -16.4], [14.6, -16.4], [16.0, -24], [20.2, -24], [21.6, -33], [26.0, -33], [27.6, -43], [31.5, -43], [32.8, -49.5], [37.0, -49.5], [38.5, -61.45]];
// y -> real depth in metres; the scale is stretched so every stop gets room
const DEPTH = [[WATER, 0], [-8.6, 332], [-16.4, 1000], [-24, 2992], [-33, 3800], [-43, 8336], [-49.5, 8849], [-61.45, 10935]];
// time, camera x y z, look offset x y
const CAM = [
  [0, -0.70, 1.02, 1.15, 0, 0], [0.6, -0.45, 0.98, 2.2, 0, 0], [1.15, -0.04, 0.70, 4.7, 0, 0], [2.3, 0.0, 0.18, 5.3, 0, 0], [3.0, 0.0, -0.35, 5.6, 0, 0], [4.35, 0.02, -2.75, 6.3, 0, -0.55], [5.0, 0, -4.3, 6.2, 0, 0], [6.25, 0, -9.45, 6.15, 0, 0], [9.8, 0.05, -9.62, 5.85, 0, 0],
  [11.3, 0, -17.2, 6.1, 0, 0], [14.5, 0, -17.35, 5.9, 0, 0], [16.1, 0, -24.95, 6.4, 0, 0], [20.1, 0.05, -25.15, 6.1, 0, 0], [21.8, 0, -34.15, 7.6, 0, 0], [25.9, 0.15, -34.3, 7.0, 0, 0],
  [27.7, 0, -43.95, 5.9, 0, 0], [31.4, 0, -44.1, 5.6, 0, 0], [33.0, 0, -49.45, 6.9, 0, 0.1], [36.9, 0, -49.6, 6.5, 0, 0.1], [38.7, 0, -60.45, 6.3, 0, 0], [41.2, 0, -60.35, 6.6, 0, 0], [43.6, 2.35, -56.6, 20.5, 0, -1.6], [47.1, 2.45, -56.5, 21.5, 0, -1.6],
  [49.2, 0, 0.12, 5.35, 0, 0], [52.3, 0, 0.10, 5.1, 0, 0], [53.3, -0.1, 0.3, 4.2, 0, 0], [54.2, -0.70, 1.02, 1.15, 0, 0],
];

function pchip(K, c) { // monotone cubic: settles at stops without overshooting
  const n = K.length, h = [], s = [], m = []; for (let i = 0; i < n - 1; i++) { h.push(K[i + 1][0] - K[i][0]); s.push((K[i + 1][c] - K[i][c]) / h[i]); }
  m.push(0); for (let i = 1; i < n - 1; i++) m.push(s[i - 1] * s[i] <= 0 ? 0 : (3 * (h[i - 1] + h[i])) / ((2 * h[i] + h[i - 1]) / s[i - 1] + (h[i] + 2 * h[i - 1]) / s[i])); m.push(0);
  return (t) => { t = clamp(t, K[0][0], K[n - 1][0]); let i = 0; while (i < n - 2 && t > K[i + 1][0]) i++; const x = (t - K[i][0]) / h[i], a = x * x * (3 - 2 * x), b = x * (1 - x) * (1 - x), d = x * x * (x - 1); return K[i][c] * (1 - a) + K[i + 1][c] * a + h[i] * (m[i] * b + m[i + 1] * d); };
}
const tapeY = pchip(TAPE, 1), cam = [1, 2, 3, 4, 5].map((c) => pchip(CAM, c));
const tapeT = (() => { const T = []; for (let t = TAPE[0][0]; t <= 38.5; t += 0.01) T.push([tapeY(t), t]); return (y) => { let a = 0, b = T.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (T[m][0] > y) a = m; else b = m; } return T[a][1]; }; })();
const depthAt = (y) => { for (let i = 1; i < DEPTH.length; i++) if (y >= DEPTH[i][0]) return lerp(DEPTH[i - 1][1], DEPTH[i][1], clamp((y - DEPTH[i - 1][0]) / (DEPTH[i][0] - DEPTH[i - 1][0]))); return 10935; };
const commas = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, ',');

export async function create({ W, H }) {
  await loadFont(new URL('../../fonts/ems-tech.json', import.meta.url));
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true }); renderer.setSize(W, H, false); renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  U.uNoise.value = makeNoise(); U.uWater.value = WATER; U.uSunEnd.value = -16.9;
  const st = new Stage(renderer, W, H), sc = st.scene, pen = new Pen(), cues = [], cue = (type, t, o = {}) => cues.push({ type, t, ...o });

  // ---- script -------------------------------------------------------------
  const wipe0 = 52.15, wipeY = [[1.0, 0], [0.45, 0.42], [-0.12, 0.84]]; // eraser passes: row centre, delay
  const wipeAt = ([x, y]) => { let b = 0; wipeY.forEach(([r], i) => { if (Math.abs(y - r) < Math.abs(y - wipeY[b][0])) b = i; }); const f = clamp((x + 1.15) / 2.3); return wipe0 + wipeY[b][1] + 0.40 * (b % 2 ? 1 - f : f); };
  const q = { width: 0.037 };
  pen.text('How deep', -0.90, 0.86, 0.265, 0.0, 1.05, { ...q, seed: 1, tOut: 44 }); pen.text('is the', -0.90, 0.38, 0.265, 1.12, 1.6, { ...q, seed: 2, tOut: 44 }); pen.text('ocean?', -0.90, -0.10, 0.265, 1.66, 2.3, { ...q, seed: 3, tOut: 44 });
  const stop = (y, head, lines, t, { s = 1, below = false, size = 0.27, sub = 0.142, gap = 0.27, x = -0.76 } = {}) => {
    const yt = below ? y - 0.42 * s : y + 0.10 * s; pen.write([[[LX, y, 0], [LX + 0.17 * s, y + 0.004, 0]]], t, t + 0.12, 0.03 * s);
    pen.text(head, x, yt, size * s, t + 0.22, t + 0.95, { width: 0.036 * s, seed: Math.round(-y) }); let k = t + 1.05;
    lines.forEach((l, i) => { const d = 0.30 + l.length * 0.040; pen.text(l, x, (below ? yt - 0.30 * s : y - 0.25 * s) - i * gap * s, sub * s, k, k + d, { width: 0.0215 * s, seed: i + 7 }); k += d + 0.08; }); cue('stop', t, { depth: head }); return k;
  };
  stop(-8.6, '332 m', ['the deepest', 'scuba dive'], 6.15);
  stop(-16.4, '1,000 m', ['the last sunlight', 'ends here'], 11.2);
  stop(-24, '2,992 m', ['a whale dived', 'on one breath'], 16.0);
  stop(-33, '3,800 m', ['the Titanic'], 21.7, { s: 1.18, x: -0.78 });
  stop(-43, '8,336 m', ['the deepest fish', 'ever filmed'], 27.65);
  stop(-49.5, '8,849 m', ['Everest fits,', '2 km to spare'], 32.9, { below: true });
  pen.text('10,935 m', -0.76, -59.15, 0.27, 38.95, 39.75, { width: 0.036, seed: 61 }); pen.text('the bottom', -0.76, -59.47, 0.142, 39.85, 40.5, { width: 0.0215, seed: 62 }); cue('bottom', 38.5);
  // last fact, written huge because the camera is far away
  const big = new Pen(), B = (s, y, z, a, b) => big.text(s, -0.25, y, z, a, b, { width: z * 0.13, seed: Math.round(-y), z: 0 });
  B("we've seen less than", -53.25, 0.42, 42.5, 43.5); B('0.001%', -54.95, 1.05, 43.65, 44.6); B('of the deep seafloor', -56.0, 0.42, 44.75, 45.75); cue('fact', 43.4);
  pen.text('The rest', -0.90, 0.86, 0.265, 49.15, 49.8, { ...q, seed: 4, tOut: wipeAt }); pen.text('is still', -0.90, 0.38, 0.265, 49.86, 50.4, { ...q, seed: 5, tOut: wipeAt }); pen.text('blank.', -0.90, -0.10, 0.265, 50.46, 51.05, { ...q, seed: 6, tOut: wipeAt });
  // depth line, revealed by tip position
  const jx = (y) => LX + 0.006 * Math.sin(y * 3.1) + 0.004 * Math.sin(y * 7.7), tape = []; for (let y = TAPE[0][1]; y > -61.45; y -= 1.5) { const P = []; for (let k = 0; k <= 10; k++) { const yy = Math.max(-61.45, y - k * 0.151); P.push([jx(yy), yy, 0]); } tape.push({ pts: P, width: 0.034, step: 0.12, timeAt: (p) => (p[1] > TAPE[0][1] ? 2.55 : tapeT(p[1])), t0: 0, t1: 1, gain: 1 }); }
  for (let y = WATER - 0.6; y > -61; y -= 0.6) tape.push({ pts: [[LX, y, 0], [LX + (Math.round((WATER - y) / 0.6) % 5 ? 0.055 : 0.1), y, 0]], width: 0.016, t0: tapeT(y), t1: tapeT(y) + 0.06, gain: 0.8 });
  for (let t = 2.55; t < 38.5; t += 0.05) { const a = tapeY(t), b = tapeY(t + 0.05); if (a - b > 0.004) pen.moves.push({ pts: [[LX, a, 0], [LX, b, 0]], t0: t, t1: t + 0.05, L: a - b, tape: true }); }
  pen.finish(); big.finish();
  // waterline sketched on the wall where the line goes in
  const swell = []; for (const [dx, dy, l] of [[-0.75, 0.0, 0.5], [0.1, 0.015, 0.62], [0.55, -0.02, 0.5]]) { const P = []; for (let i = 0; i <= 14; i++) P.push([LX + dx + (l * i) / 14 + 0.3, WATER + 0.06 + dy + 0.022 * Math.sin(i * 1.35), 0.004]); swell.push({ pts: P, t0: 3.9, t1: 4.3, width: 0.018, gain: 0.8 }); }
  // the sun that goes out at 1,000 m
  const sun = [], sx = 0.12, sy = -18.0; { const P = []; for (let i = 0; i <= 40; i++) { const a = 1.6 + (i / 40) * 6.5; P.push([sx + 0.36 * Math.cos(a) * (1 + 0.01 * i / 40), sy + 0.36 * Math.sin(a), 0]); } const out = (p) => 13.5 + 0.45 * clamp((p[0] - sx + 0.7) / 1.4); sun.push({ pts: P, t0: 11.9, t1: 12.35, width: 0.03, tOut: out }); for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.283 + 0.13, r1 = i % 2 ? 0.68 : 0.76; sun.push({ pts: [[sx + 0.46 * Math.cos(a), sy + 0.46 * Math.sin(a), 0], [sx + r1 * Math.cos(a), sy + r1 * Math.sin(a), 0]], t0: 12.35 + i * 0.03, t1: 12.42 + i * 0.03, width: 0.026, tOut: out }); } } cue('sunout', 13.5);
  const board = new Strokes(pen.list), S = [board, new Strokes(tape), new Strokes(swell), new Strokes(sun), new Strokes(big.list, { grain: 0.62 })]; S.forEach((s) => sc.add(s.group));
  sc.add(tipDust(pen, DURATION)); sc.add(tipDust(big, DURATION, 60, 0.03)); const mo = motes(); sc.add(mo);

  // ---- props --------------------------------------------------------------
  const chair = schoolChair(st); chair.position.set(0.62, WATER + 0.28, 1.05); chair.rotation.set(0.06, -0.5, -0.10); sc.add(chair);
  const AX = (l) => new THREE.Vector3(1 / l, 0, 0), AY = (l) => new THREE.Vector3(0, -1 / l, 0), actors = [];
  const actor = (geo, t0, dur, hide, o = {}) => { const m = o.mesh || chalkSolid(geo, o), g = new THREE.Group(); g.add(m); const d = o.dust === 0 ? null : assembleDust(geo, o.dust || 5200, t0, dur, { axis: o.axis, spread: o.spread || 1.3, size: o.dsize || 0.011 }); if (d) g.add(d); sc.add(g); const a = { g, m, t0, dur, hide, solids: [m] }; actors.push(a); return a; };
  const di = actor(M.diver(), 6.0, 1.3, 12.5, { axis: AY(2.3), scale: 1.1, fog: 0.012, light: new THREE.Vector3(-0.35, 0.95, 0.45) });
  di.g.add(new Strokes(M.diverMarks(7.0), { halo: false, grain: 3 }).group);
  const wg = M.whale(), wh = actor(wg, 16.1, 1.6, 22, { axis: AX(3.0), scale: 0.8, fog: 0.012, swim: new THREE.Vector4(0.13, 1.5, 2.3, 0.34), light: new THREE.Vector3(-0.3, 1, 0.5) }); const wm = new Strokes(M.whaleMarks(17.2), { halo: false, grain: 3 }); wh.g.add(wm.group);
  const fi = actor(M.snailfish(), 27.7, 1.3, 32.9, { axis: AX(1.9), scale: 1.2, fog: 0.012, swimZ: true, swim: new THREE.Vector4(0.16, 4.2, 5.2, 0.55), amb: 0.10, rim: 1.5, light: new THREE.Vector3(-0.6, 0.7, 0.8) }); fi.g.add(new Strokes(M.snailMarks(28.7), { halo: false, grain: 3 }).group);
  const ti = M.titanic(22.0); sc.add(ti.group); const tg = ti.group; tg.position.set(1.30, -37.16, -3.75); tg.rotation.set(0, 0.93, 0.065); tg.scale.setScalar(1.24); tg.add(assembleDust(ti.geo, 9000, 21.6, 1.9, { axis: ti.axis, spread: 1.6, size: 0.013 })); actors.push({ g: tg, t0: 21.6, dur: 1.9, hide: 29, solids: ti.solids });
  const ev = actor(M.everest(), 32.0, 1.3, 39.4, { axis: new THREE.Vector3(0, -1 / 11, 0), scale: 0.33, fog: 0.018, amb: 0.015, light: new THREE.Vector3(-0.9, -0.15, 0.5), dust: 9000, dsize: 0.03, spread: 2.5 }); ev.g.position.set(0.5, -49.5, -6.2); ev.g.rotation.y = 0.5; ev.shift = 0.5;
  const dim = (geo, y, o) => { const m = chalkSolid(geo, { scale: 0.32, gain: 0.42, amb: 0.012, fog: 0.05, rim: 0.4, axis: new THREE.Vector3(), ...o }); m.position.y = y; sc.add(m); return m; };
  const she = dim(M.shelf(), -36.75, { gain: 0.55, light: new THREE.Vector3(-0.6, 0.55, 0.6) });
  const floor = dim(M.abyss(), -61.5, { gain: 1.5, fog: 0.028, scale: 0.4, light: new THREE.Vector3(-0.8, 0.5, 0.3), amb: 0.006 });
  const su = actor(M.sub(), 38.6, 1.2, 60, { axis: AX(1.7), scale: 1.3, fog: 0.02, light: new THREE.Vector3(-0.4, 1, 0.5) });
  // light cone under the submersible
  const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.62, 1, 40, 1, true).translate(0, -0.5, 0), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { k: { value: 0 } },
    vertexShader: 'varying vec3 n,v; varying float h; void main(){ h=-position.y; vec4 w=modelMatrix*vec4(position,1.); n=normalize(mat3(modelMatrix)*normal); v=normalize(cameraPosition-w.xyz); gl_Position=projectionMatrix*viewMatrix*w; }', fragmentShader: 'varying vec3 n,v; varying float h; uniform float k; void main(){ float f=pow(abs(dot(normalize(n),v)),1.6); gl_FragColor=vec4(vec3(1.,.95,.78)*f*k*pow(1.-h*.85,1.6)*.38,1.); }' })); sc.add(cone); cone.renderOrder = 3;
  // breath
  const bub = (() => { const r = rng(6), p = []; for (let i = 0; i < 60; i++) p.push(Math.floor(i / 10) * 0.95 + r() * 0.35, r(), r()); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    const m = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { ...U }, vertexShader: `uniform float uT; varying float a; void main(){ float t=uT-6.4-position.x; vec3 q=vec3(.0+.10*sin(t*3.+position.y*9.)*min(t,1.)+(position.z-.5)*.16*min(t*2.,1.),-9.62+t*1.05,.2); a=step(0.,t)*smoothstep(2.6,1.4,t)*smoothstep(0.,.1,t); vec4 mv=viewMatrix*vec4(q,1.); gl_Position=a>0.?projectionMatrix*mv:vec4(9.); gl_PointSize=(.022+.05*position.y*position.y)*(1.+t*.3)*projectionMatrix[1][1]*${(H / 2).toFixed(1)}/-mv.z; }`,
      fragmentShader: 'varying float a; void main(){ vec2 c=gl_PointCoord-.5; float d=length(c); float r=smoothstep(.5,.44,d)*smoothstep(.30,.42,d); r+=.8*smoothstep(.10,.04,length(c-vec2(-.15,-.16))); gl_FragColor=vec4(.86,.87,.80,r*a*.8); }' })); m.frustumCulled = false; m.renderOrder = 6; sc.add(m); return m; })();
  // running depth counter that rides beside the chalk while it falls
  let counter = null;
  function pose(t, tf = t) {
    const h = 0.006, hx = Math.sin(t * 1.7) * h + Math.sin(t * 0.9 + 1) * h, hy = Math.sin(t * 1.3 + 2) * h, z = cam[2](t); let y = cam[1](t);
    const shake = 0.05 * Math.exp(-Math.max(0, t - 38.5) * 5) * (t > 38.5 ? 1 : 0); y += Math.sin(t * 70) * shake;
    st.camera.position.set(cam[0](t) + hx * z * 0.3, y + hy * z * 0.3, z); st.camera.lookAt(cam[0](t) + cam[3](t), y + cam[4](t), 0); st.camera.rotation.z += Math.sin(t * 0.6) * 0.004;
    const tip = pen.tip(t), tb = big.tip(t); st.placeStick(t > 42.0 && t < 46.4 && tb ? { ...tb, scale: 3.6 } : tip && t < 41.5 ? tip : t > 48.6 && t < 51.6 ? tip : t > 53.7 ? { p: pen.moves[0].pts[0], on: false, idle: (DURATION - t) + 0.001 } : null, t);
    const er = st.eraser; er.visible = t > 51.75 && t < 53.75; if (er.visible) { const k = t - wipe0; let r = clamp(Math.floor(k / 0.42), 0, 2), f = clamp((k - r * 0.42) / 0.40), dir = r % 2 ? 1 - f : f, inn = smooth(-0.4, 0, k), outt = smooth(1.24, 1.55, k); er.position.set(lerp(-1.15, 1.15, dir) - (1 - inn) * 1.2 + outt * 1.6, lerp(wipeY[r][0], wipeY[Math.min(2, r + 1)][0], smooth(0.85, 1, f) * (k < 1.2 ? 1 : 0)) + 0.06, (1 - inn) * 0.5 + outt * 0.6); er.rotation.z = 0.16 * Math.sin(k * 9); er.scale.set(0.52, 2.0, 1); }
    const above = y > WATER - 0.4; chair.visible = y > -8; mo.visible = !above || y < WATER + 0.6; bub.visible = t > 6 && t < 12;
    for (const a of actors) { a.g.visible = t > a.t0 - 0.9 && (t < a.hide || (t > 47.2 && t < 49.2)); const e = clamp((t - a.t0) / a.dur); for (const m of a.solids) m.material.uniforms.uReveal.value = e >= 1 ? 2 : lerp(-0.25, 1.25, e) + (a.shift || 0) * 0; }
    di.g.position.set(-0.06, -10.02 + 0.025 * Math.sin(t * 1.3), 0.02); di.g.rotation.z = 0.025 * Math.sin(t * 1.1);
    const k = t - 16.1; wh.g.position.set(0.40 - k * 0.095, -25.72 - k * 0.075 + 0.05 * Math.sin(k * 1.15), -0.7); wh.g.rotation.set(0.10, -0.42 - 0.04 * k, 0.16 + 0.03 * Math.sin(k * 1.15)); wh.g.scale.setScalar(0.76);
    const j = t - 27.7; fi.g.position.set(0.12 - j * 0.045, -44.55 + 0.04 * Math.sin(j * 1.4), 0); fi.g.rotation.set(0.05, -0.38 + 0.10 * Math.sin(j * 0.6), 0.04 * Math.sin(j)); fi.g.scale.setScalar(0.88);
    ev.g.rotation.y = 0.5 + (t - 32) * 0.018; const v = t > 20 && t < 49; she.visible = v && y > -47 && y < -26; floor.visible = v && y < -48;
    const arrive = smooth(38.6, 40.4, t); su.g.position.set(0.30 + 0.04 * Math.sin(t * 0.5), -60.45 - 0.12 * arrive + 0.02 * Math.sin(t * 1.2), -0.55); su.g.rotation.set(0.05, -0.42, 0.02 * Math.sin(t * 0.8));
    const on = (t > 39.7 && t < 39.8) || (t > 39.9) ? smooth(39.9, 40.3, t) * 0.7 + 0.3 : 0, lx = su.g.position.x - 0.06, lk = on * (t < 49 ? 1 : 0); U.uLamp.value.set(lx, -61.45, -0.45, 0.85); floor.material.uniforms.uLampOn.value = 0.0001 + lk * 1.25; cone.position.set(lx, su.g.position.y - 0.13, -0.53); cone.scale.set(1.15, 0.95, 1.15); cone.material.uniforms.k.value = lk; cone.visible = lk > 0;
    if (counter) { sc.remove(counter.group); counter.geometry.dispose(); counter.group.children.forEach((c) => c.material.dispose()); counter = null; }
    const vel = (tapeY(t - 0.02) - tapeY(t + 0.02)) / 0.04, ty = tapeY(t); const from = TAPE.reduce((y, k) => (k[0] <= t ? k[1] : y), 0), clear = smooth(1.35, 1.9, from - ty); // wait until the last caption is behind us
    if (vel > 0.35 && clear > 0 && ty < WATER - 0.3 && t < 38.5) { const str = commas(Math.round(depthAt(tapeY(tf)))) + ' m'; counter = new Strokes(layoutText(str, LX + 0.26, ty + 0.16, 0.17, { seed: 5, wobble: 0 }).map((p) => ({ pts: p, t0: -1, t1: -1, width: 0.024 })), { gain: smooth(0.35, 1.6, vel) * clear * 0.95, halo: false }); sc.add(counter.group); }
  }
  const speed = (t) => Math.hypot(cam[0](t + 0.01) - cam[0](t - 0.01), cam[1](t + 0.01) - cam[1](t - 0.01), cam[2](t + 0.01) - cam[2](t - 0.01)) / 0.02 / cam[2](t);
  const tipSpeed = (t) => { if (t > 41.5 && t < 48.6) return 0; const a = pen.tip(t - 0.008), b = pen.tip(t + 0.008); return a && b ? Math.hypot(b.p[0] - a.p[0], b.p[1] - a.p[1]) / 0.016 / cam[2](t) : 0; };
  const samplesAt = (t) => clamp(Math.ceil(Math.max(speed(t) * 7, tipSpeed(t) * 5)), 1, 40); // enough sub-frames that fast moves blur instead of strobing
  return { canvas, duration: DURATION, samplesAt, renderAt: (t, n) => { st.render(t, pose, n || samplesAt(t)); }, renderer,
    audio: () => ({ duration: DURATION, cues, strokes: [...pen.moves, ...big.moves].map((m) => ({ t0: m.t0, t1: m.t1, L: m.L, x: m.pts[0][0], y: m.pts[0][1], tape: !!m.tape, big: big.moves.includes(m) })), water: tapeT(WATER), wipe: wipe0, speed: Array.from({ length: Math.ceil(DURATION * 20) }, (_, i) => speed(i / 20)), camY: Array.from({ length: Math.ceil(DURATION * 20) }, (_, i) => cam[1](i / 20)), waterY: WATER }) };
}
