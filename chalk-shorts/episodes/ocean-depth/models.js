// Procedural models for the ocean episode. All built from maths at load time, no asset files.
import * as THREE from 'three';
import { sdfMesh, sd, chalkSolid, Strokes, rng, clamp, smooth, lerp } from '../../engine/chalk.js';
const V = (x, y, z) => new THREE.Vector3(x, y, z);

function noise2(seed) { const r = rng(seed), g = Array.from({ length: 4096 }, () => r()); const h = (i, j) => g[((i & 63) * 64 + (j & 63))];
  return (x, y) => { const i = Math.floor(x), j = Math.floor(y); let a = x - i, b = y - j; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b); return lerp(lerp(h(i, j), h(i + 1, j), a), lerp(h(i, j + 1), h(i + 1, j + 1), a), b); }; }
export const fbm = (n, x, y, o = 5) => { let s = 0, w = 0.5; for (let i = 0; i < o; i++) { s += n(x, y) * w; x = x * 2.03 + 7.1; y = y * 2.01 + 3.7; w *= 0.5; } return s; };
export const ridged = (n, x, y, o = 6) => { let s = 0, w = 0.5; for (let i = 0; i < o; i++) { s += (1 - Math.abs(n(x, y) * 2 - 1)) ** 2 * w; x = x * 2.07 + 5.3; y = y * 2.03 + 1.9; w *= 0.5; } return s; };

export function grid(nu, nv, f) {
  const p = [], idx = []; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) p.push(...f(i / nu, j / nv));
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i; idx.push(a, a + 1, a + nu + 1, a + 1, a + nu + 2, a + nu + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}

// Diver, upright, left hand reaching to the line at x = -0.85
export function diver() {
  const f = (x, y, z) => {
    const p = [x, y, z], c = (a, b, r1, r2) => sd.cone(p, a, b, r1, r2); let d = sd.ell(p, [0, 0.62, 0.02], [0.105, 0.13, 0.12]);
    d = sd.smin(d, c([0, 0.50, 0], [0, 0.36, 0], 0.06, 0.12), 0.06); d = sd.smin(d, c([0, 0.34, 0], [0.02, -0.08, 0], 0.165, 0.125), 0.08);
    d = sd.smin(d, c([-0.15, 0.38, 0.02], [-0.46, 0.30, 0.12], 0.062, 0.05), 0.05); d = sd.smin(d, c([-0.46, 0.30, 0.12], [-0.83, 0.52, 0.04], 0.05, 0.036), 0.03); d = sd.smin(d, sd.ell(p, [-0.85, 0.55, 0.03], [0.05, 0.055, 0.05]), 0.03);
    d = sd.smin(d, c([0.15, 0.36, 0.02], [0.34, 0.10, 0.10], 0.062, 0.05), 0.05); d = sd.smin(d, c([0.34, 0.10, 0.10], [0.30, -0.12, 0.26], 0.05, 0.036), 0.03);
    d = sd.smin(d, c([-0.07, -0.1, 0], [-0.13, -0.52, 0.12], 0.088, 0.066), 0.06); d = sd.smin(d, c([-0.13, -0.52, 0.12], [-0.15, -0.88, -0.08], 0.064, 0.045), 0.04);
    d = sd.smin(d, c([0.09, -0.1, 0], [0.20, -0.46, 0.16], 0.088, 0.066), 0.06); d = sd.smin(d, c([0.20, -0.46, 0.16], [0.27, -0.80, -0.12], 0.064, 0.045), 0.04);
    for (const [fx, fy, fz, k] of [[-0.16, -0.90, -0.08, -0.04], [0.28, -0.82, -0.12, 0.06]]) { const t = clamp((fy - y) / 0.46), w = lerp(0.05, 0.125, t); d = sd.smin(d, Math.max(Math.abs(x - fx - k * t) - w, Math.abs(z - fz - 0.10 * t) - lerp(0.035, 0.010, t), y - fy, fy - 0.46 - y), 0.025); }
    for (const s of [-0.085, 0.085]) d = Math.min(d, c([s, 0.36, -0.20], [s, -0.06, -0.20], 0.082, 0.082)); // twin tanks
    d = Math.min(d, c([-0.25, 0.22, -0.05], [-0.23, -0.14, -0.04], 0.055, 0.055), c([0.26, 0.20, -0.05], [0.25, -0.16, -0.04], 0.055, 0.055)); // stage bottles
    d = Math.min(d, sd.ell(p, [0, 0.635, 0.115], [0.088, 0.055, 0.045]), sd.ell(p, [0, 0.545, 0.135], [0.045, 0.034, 0.045])); return d;
  };
  return sdfMesh(f, [-0.95, -1.42, -0.36], [0.5, 0.82, 0.4], 0.0185);
}

export function diverMarks(t0) { // straps, mask, hoses and fin ribs
  const L = [], add = (pts, w, gain, d = 0) => L.push({ pts, t0: t0 + d, t1: t0 + d + 0.35, width: w, gain }), arc = (cx, cy, z, rx, ry, a0, a1, bend = 0) => { const P = []; for (let k = 0; k <= 18; k++) { const a = lerp(a0, a1, k / 18), c = Math.cos(a); P.push([cx + rx * c, cy + ry * Math.sin(a), z - bend * c * c]); } return P; };
  add(arc(0, 0.638, 0.165, 0.066, 0.036, 0, 6.4, 0.035), 0.018, -1); add(arc(0, 0.638, 0.172, 0.082, 0.050, 0, 6.4, 0.045), 0.010, 1, 0.1);
  add([[-0.115, 0.44, 0.115], [-0.09, 0.30, 0.165], [-0.075, 0.14, 0.160], [-0.08, 0.0, 0.135]], 0.026, -1, 0.1); add([[0.115, 0.44, 0.115], [0.09, 0.30, 0.165], [0.075, 0.14, 0.160], [0.08, 0.0, 0.135]], 0.026, -1, 0.1);
  add([[-0.13, 0.20, 0.10], [-0.05, 0.19, 0.165], [0.05, 0.19, 0.165], [0.13, 0.20, 0.10]], 0.020, -1, 0.2); add([[-0.125, -0.03, 0.08], [-0.05, -0.05, 0.142], [0.05, -0.05, 0.142], [0.13, -0.03, 0.08]], 0.032, -1, 0.2); add([[-0.02, -0.03, 0.150], [0.02, -0.03, 0.150], [0.02, -0.07, 0.148], [-0.02, -0.07, 0.148], [-0.02, -0.03, 0.150]], 0.008, 1, 0.3);
  add([[0.045, 0.545, 0.165], [0.13, 0.52, 0.15], [0.205, 0.43, 0.06], [0.20, 0.36, -0.10]], 0.017, 1, 0.25); add([[-0.045, 0.545, 0.165], [-0.14, 0.50, 0.14], [-0.16, 0.36, 0.13], [-0.12, 0.22, 0.17], [-0.10, 0.12, 0.17]], 0.013, 1, 0.3);
  for (const [fx, fy, fz, k] of [[-0.16, -0.90, -0.08, -0.04], [0.28, -0.82, -0.12, 0.06]]) for (const s of [-0.62, 0, 0.62]) add([0.15, 0.55, 0.96].map((t) => [fx + k * t + s * lerp(0.05, 0.125, t), fy - 0.46 * t, fz + 0.10 * t + lerp(0.045, 0.018, t)]), 0.012, -1, 0.3);
  return L;
}

// Cuvier's beaked whale, nose towards -x, about 2.6 long
export function whale() {
  const R = [[-1.30, 0.03], [-1.16, 0.075], [-1.02, 0.135], [-0.85, 0.215], [-0.55, 0.285], [-0.2, 0.315], [0.2, 0.285], [0.6, 0.20], [0.95, 0.115], [1.22, 0.055], [1.32, 0.035]];
  const rad = (x) => { let i = 0; while (i < R.length - 2 && x > R[i + 1][0]) i++; const a = R[Math.max(0, i - 1)], b = R[i], c = R[i + 1], e = R[Math.min(R.length - 1, i + 2)], h = c[0] - b[0], t = (x - b[0]) / h, m0 = ((c[1] - a[1]) / (c[0] - a[0])) * h, m1 = ((e[1] - b[1]) / (e[0] - b[0])) * h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * b[1] + (t3 - 2 * t2 + t) * m0 + (-2 * t3 + 3 * t2) * c[1] + (t3 - t2) * m1; };
  const cy = (x) => 0.03 * Math.sin(x * 1.6) + (x < -0.95 ? (x + 0.95) * 0.16 : 0);
  const f = (x, y, z) => {
    const p = [x, y, z]; const q0 = clamp(x, -1.30, 1.32); let d = (Math.hypot(x - q0, y - cy(q0), z * 1.12) - rad(q0)) * 0.85;
    d = sd.smin(d, sd.ell(p, [-0.93, 0.075, 0], [0.16, 0.13, 0.14]), 0.08); // melon
    { const u = clamp((y - 0.17) / 0.24), cx = 0.52 + 0.13 * u; d = sd.smin(d, Math.max(Math.abs(x - cx) - lerp(0.15, 0.015, u), Math.abs(z) - lerp(0.035, 0.008, u), 0.1 - y, y - 0.41), 0.05); } // dorsal fin, set far back
    for (const s of [-1, 1]) { const q = [-0.52, -0.17, 0.2 * s], e = [-0.36, -0.40, 0.33 * s]; d = sd.smin(d, sd.cone([x, y, z], q, e, 0.05, 0.022), 0.04); } 
    { const az = Math.abs(z), u = clamp(az / 0.44), cx = 1.30 + 0.20 * u * u, c = lerp(0.15, 0.03, u); d = sd.smin(d, Math.max(Math.abs(x - cx) - c, Math.abs(y - cy(1.3)) - lerp(0.030, 0.008, u), az - 0.45), 0.05); } // flukes
    return d;
  };
  return sdfMesh(f, [-1.4, -0.5, -0.5], [1.6, 0.5, 0.5], 0.0235);
}
export function whaleMarks(t0) { // the pale scratches beaked whales carry, mouth and eye
  const r = rng(12), L = []; const surf = (x, a) => { const rad = x < -0.85 ? lerp(0.05, 0.215, (x + 1.3) / 0.45) : x < -0.2 ? lerp(0.215, 0.315, (x + 0.85) / 0.65) : lerp(0.318, 0.17, (x + 0.2) / 0.92); return [x, Math.sin(a) * rad * 1.015 + 0.03 * Math.sin(x * 1.6), Math.cos(a) * rad * 0.92]; };
  for (let i = 0; i < 34; i++) { const x = -0.75 + r() * 1.3, a = -0.3 + r() * 1.3, dx = 0.1 + r() * 0.26, da = (r() - 0.5) * 0.7, P = []; for (let k = 0; k <= 6; k++) P.push(surf(x + (dx * k) / 6, a + (da * k) / 6)); L.push({ pts: P, t0: t0 + r() * 1.2, t1: t0 + 1.3 + r() * 0.3, width: 0.009, gain: 0.75 }); }
  const eye = []; for (let k = 0; k <= 12; k++) { const a = (k / 12) * 6.28; eye.push([-0.86 + 0.018 * Math.cos(a), 0.02 + 0.014 * Math.sin(a), 0.197]); } L.push({ pts: eye, t0, t1: t0 + 0.3, width: 0.022, gain: -1 });
  L.push({ pts: [[-1.30, -0.045, 0.035], [-1.18, -0.035, 0.075], [-1.05, -0.02, 0.125], [-0.97, 0.0, 0.158]], t0, t1: t0 + 0.4, width: 0.014, gain: -1 });
  return L;
}

// Hadal snailfish, nose towards -x, about 1.7 long
export function snailfish() {
  const f = (x, y, z) => {
    const p = [x, y, z]; let d = sd.ell(p, [-0.52, 0, 0], [0.30, 0.215, 0.20]); d = sd.smin(d, sd.ell(p, [-0.74, -0.03, 0], [0.13, 0.115, 0.135]), 0.09); d = sd.smin(d, sd.ell(p, [-0.38, -0.09, 0], [0.27, 0.17, 0.165]), 0.10);
    const u = clamp((x + 0.45) / 1.3), h = lerp(0.20, 0.022, Math.pow(u, 0.75)), w = lerp(0.16, 0.007, Math.pow(u, 0.6)); d = sd.smin(d, Math.max(Math.hypot(y / h, z / w) * w - w, -0.45 - x, x - 0.86), 0.08);
    const uf = clamp((x + 0.25) / 1.1), rib = 0.05 * Math.sin(uf * 3.1); d = sd.smin(d, Math.max(Math.abs(y) - h - rib, Math.abs(z) - 0.007, -0.25 - x, x - 0.87), 0.02);
    for (const s of [-1, 1]) { const a = Math.hypot(x + 0.36, (y + 0.10) * 1.3), ang = Math.atan2(y + 0.1, x + 0.36); d = sd.smin(d, Math.max(a - 0.21 - 0.012 * Math.sin(ang * 16), Math.abs(z - s * (0.165 + 0.45 * Math.max(0, x + 0.40))) - 0.010, -0.42 - x), 0.03); }
    return d;
  };
  return sdfMesh(f, [-0.95, -0.42, -0.34], [0.95, 0.42, 0.34], 0.0145);
}
export function snailMarks(t0) {
  const L = [], ring = (cx, cy, cz, r, w) => { const P = []; for (let k = 0; k <= 16; k++) { const a = (k / 16) * 6.4; P.push([cx + r * Math.cos(a), cy + r * Math.sin(a), cz]); } L.push({ pts: P, t0, t1: t0 + 0.35, width: w, gain: -1 }); };
  ring(-0.725, 0.045, 0.158, 0.022, 0.017); L.push({ pts: [[-0.86, -0.055, 0.03], [-0.80, -0.078, 0.10], [-0.73, -0.068, 0.142]], t0, t1: t0 + 0.4, width: 0.013, gain: -1 });
  for (let i = 0; i < 9; i++) { const a = -0.95 + i * 0.22, z = 0.19; L.push({ pts: [[-0.33, -0.10, z + 0.02], [-0.33 + 0.10 * Math.cos(a), -0.10 + 0.08 * Math.sin(a), z + 0.065], [-0.33 + 0.18 * Math.cos(a), -0.10 + 0.14 * Math.sin(a), z + 0.105]], t0: t0 + 0.2, t1: t0 + 0.7, width: 0.007, gain: 0.7 }); }
  return L;
}

// Bow of the Titanic. Stem at x = 0, hull running to +x, keel at y = 0.
export function titanic(t0) {
  const g = new THREE.Group(), solids = [], LEN = 4.4, r = rng(8), n = noise2(3);
  const deckY = (u) => 1.22 + 0.20 * (1 - u) ** 2.4;
  const beam = (u, v) => lerp(0.42 * smooth(0.0, 0.42, u + 0.01), 0.47 * (1 - Math.exp(-u * 8.5)) + 0.004, Math.pow(v, 0.7));
  const at = (u, v, s, out = 0) => { const jag = u > 0.9 ? (n(v * 9 + s * 3, u * 9) - 0.5) * 0.7 * ((u - 0.9) / 0.1) : 0; return [u * LEN + (1 - v) * 0.05 + jag - out * 0.6 * (u < 0.03 ? 1 : 0), v * deckY(u), s * (beam(u, v) + out)]; };
  const ax = V(1 / 4.9, 0, 0), sol = (geo, dx, o = {}) => { geo.translate(-LEN / 2 + dx, 0, 0); const m = chalkSolid(geo, { axis: ax, scale: 0.7, amb: 0.02, light: V(-0.55, 0.65, 0.75), ...o }); solids.push(m); g.add(m); return geo; };
  const hull = sol(grid(120, 26, (a, b) => at(Math.pow(a, 1.5), b, 1)), 0); sol(grid(120, 26, (a, b) => at(Math.pow(a, 1.5), b, -1)), 0);
  sol(grid(80, 8, (a, b) => { const u = Math.pow(a, 1.4), q = at(u, 0.955, 1); return [q[0], q[1] - 0.02 * n(u * 30, b * 6), lerp(-q[2], q[2], b)]; }), 0, { scale: 1.2 });
  const box = (w, h, d, x, y, z, rz = 0) => { const b = new THREE.BoxGeometry(w, h, d, 6, 2, 4); b.rotateZ(rz); b.translate(x, y, z); sol(b, 0, { scale: 1.1 }); };
  box(1.75, 0.17, 0.74, 2.95, 1.28, 0); box(1.55, 0.16, 0.62, 3.02, 1.44, 0); box(0.24, 0.12, 0.60, 2.36, 1.56, 0, -0.05); box(1.1, 0.13, 0.46, 3.18, 1.58, 0, 0.03);
  box(0.36, 0.06, 0.34, 1.16, 1.20, 0); box(0.26, 0.05, 0.28, 1.68, 1.19, 0); box(0.13, 0.10, 0.10, 0.62, 1.26, 0.12); box(0.13, 0.10, 0.10, 0.62, 1.26, -0.12);
  const L = [], sh = (p) => p.map(([x, y, z]) => [x - LEN / 2, y, z]), add = (pts, dt, w, gain = 1, d = 0.6) => L.push({ pts: sh(pts), t0: t0 + dt, t1: t0 + dt + d, width: w, gain });
  for (const s of [1, -1]) {
    const line = (v, w, gain, o = 0.006, u1 = 0.94) => { const P = []; for (let i = 0; i <= 50; i++) P.push(at(0.002 + Math.pow(i / 50, 1.5) * u1, v, s, o)); add(P, 0.1, w, gain, 1.7); };
    line(1, 0.020, 1); for (const v of [0.84, 0.68, 0.5, 0.33, 0.18]) line(v, 0.007, 0.5);
    for (const h of [0.055, 0.105, 0.150]) { const P = []; for (let i = 0; i <= 40; i++) { const q = at(0.004 + Math.pow(i / 40, 1.5) * 0.43, 1, s, -0.004); P.push([q[0], q[1] + h * (1 - 0.35 * Math.max(0, n(i * 0.5, 4) - 0.55)), q[2]]); } add(P, 0.5, 0.0085, 0.95, 1.4); }
    for (let i = 0; i <= 44; i++) { const u = 0.004 + Math.pow(i / 44, 1.4) * 0.43, q = at(u, 1, s, -0.004); if (r() < 0.1) continue; add([q, [q[0] + (r() - 0.5) * 0.02, q[1] + 0.152, q[2]]], 0.6 + u * 2.4, 0.007, 0.9, 0.12); }
    for (const v of [0.89, 0.755, 0.62]) for (let u = 0.07; u < 0.92; u += 0.0165) { if (r() < 0.12) continue; const q = at(u, v, s, 0.008), P = []; for (let k = 0; k <= 8; k++) { const a = k * 0.8; P.push([q[0] + 0.011 * Math.cos(a), q[1] + 0.011 * Math.sin(a), q[2]]); } add(P, 0.4 + u * 1.7, 0.007, 0.85, 0.1); }
    for (let i = 0; i < 190; i++) { const u = Math.pow(r(), 1.2) * 0.94, v0 = r() < 0.7 ? 0.99 : 0.4 + r() * 0.5, l = 0.05 + r() * r() * 0.42; add([at(u, v0, s, 0.008), at(u + 0.001, Math.max(0.03, v0 - l * 0.5), s, 0.010), at(u, Math.max(0.02, v0 - l), s, 0.008)], 0.6 + u * 1.6, 0.006 + r() * 0.008, 0.25 + r() * 0.35, 0.3); }
    const a = at(0.075, 0.70, s, 0.012), A = (x, y) => [a[0] + x, a[1] + y, a[2] + 0.004 * s]; add([A(0, 0.09), A(0, -0.10)], 0.9, 0.018, 1, 0.2); add([A(-0.07, -0.04), A(-0.04, -0.09), A(0, -0.11), A(0.05, -0.09), A(0.085, -0.03)], 1.0, 0.020, 1, 0.2); 
  }
  const mast = []; for (let i = 0; i <= 12; i++) mast.push([lerp(1.02, 2.62, i / 12), lerp(1.20, 1.80, i / 12) - 0.05 * Math.sin((i / 12) * 3.14), 0.02]); add(mast, 0.9, 0.034, 1, 0.8);
  for (let i = 0; i < 9; i++) add([[2.24, 1.60, -0.25 + i * 0.062], [2.24, 1.53, -0.25 + i * 0.062]], 1.3, 0.010, 0.9, 0.1);
  for (const z of [0.375]) for (let i = 0; i < 22; i++) add([[2.14 + i * 0.077, 1.33, z], [2.14 + i * 0.077, 1.24, z]], 1.2 + i * 0.02, 0.012, 0.65, 0.1);
  g.add(new Strokes(L, { halo: false, grain: 3, fog: 0.02 }).group); return { group: g, solids, geo: hull, axis: ax };
}

// Everest upside down: tip at the origin, slopes rising away from it.
export function everest() {
  const n = noise2(17), S = 9, N = 230;
  return grid(N, N, (a, b) => { const c = (q) => Math.sign(q - 0.5) * Math.pow(Math.abs(q - 0.5) * 2, 1.5) * S, x = c(a), z = c(b), r = Math.hypot(x, z), th = Math.atan2(z, x);
    const py = Math.max(Math.abs(Math.cos(th - 0.5)), Math.abs(Math.cos(th - 2.6)), Math.abs(Math.cos(th + 1.55))), rr = r * lerp(1.45, 0.88, Math.pow(py, 3)); // three faces, sharp aretes
    const w = Math.min(1, r / 1.6); return [x, rr * 1.18 + (ridged(n, x * 0.62 + 20, z * 0.62 + 20) - 0.45) * 1.9 * w * (0.4 + r * 0.12) + (fbm(n, x * 3 + 9, z * 3) - 0.5) * 0.35 * w, z]; });
}

// Shelf the wreck lies on, then the drop into the trench. Local y = 0 is the shelf.
export function shelf() { const n = noise2(5); return grid(150, 170, (a, b) => { const x = (a - 0.5) * 22; let y, z; const e = 0.42; if (b < e) { const q = b / e; z = lerp(-15, -0.75 - 0.5 * fbm(n, x * 0.8, 2), q); y = (fbm(n, x * 0.55 + 30, z * 0.55 + 30) - 0.5) * 0.55; } else { const q = (b - e) / (1 - e); y = -q * 9 + (fbm(n, x * 0.55 + 30, -0.4 + 30) - 0.5) * 0.55 * (1 - q); z = -0.75 - 0.5 * fbm(n, x * 0.8, 2) - q * 13 + (ridged(n, x * 0.7, q * 7) - 0.4) * 1.6 * Math.min(1, q * 5); } return [x, y, z]; }); }
export function abyss() { const n = noise2(41); return grid(240, 240, (a, b) => { const c = (q, s) => Math.sign(q - 0.5) * Math.pow(Math.abs(q - 0.5) * 2, 1.35) * s, x = c(a, 34), z = c(b, 34) - 2, r = Math.hypot(x, z); return [x, (fbm(n, x * 0.35 + 40, z * 0.35 + 40) - 0.5) * lerp(0.25, 2.2, smooth(1.5, 14, r)) + (fbm(n, x * 2.2 + 9, z * 2.2 + 9, 3) - 0.44) * 0.12, z]; }); }

// Bathyscaphe in the spirit of the Trieste: long float, crew sphere underneath
export function sub() {
  const f = (x, y, z) => { const p = [x, y, z]; let d = sd.cone(p, [-0.52, 0.22, 0], [0.52, 0.22, 0], 0.145, 0.145); d = sd.smin(d, sd.cone(p, [0.5, 0.22, 0], [0.74, 0.24, 0], 0.13, 0.03), 0.05);
    d = Math.min(d, Math.max(Math.abs(x - 0.68) - 0.07, Math.abs(z) - 0.012, Math.abs(y - 0.30) - 0.15), Math.max(Math.abs(x - 0.68) - 0.07, Math.abs(y - 0.24) - 0.012, Math.abs(z) - 0.16));
    d = Math.min(d, sd.ell(p, [-0.05, -0.03, 0], [0.125, 0.125, 0.125]), sd.cone(p, [-0.05, 0.1, 0], [-0.05, 0.16, 0], 0.05, 0.06), sd.cone(p, [-0.05, 0.36, 0], [-0.05, 0.47, 0], 0.055, 0.05), sd.cone(p, [-0.34, 0.1, 0], [-0.34, -0.07, 0], 0.055, 0.035), sd.cone(p, [0.28, 0.1, 0], [0.28, -0.07, 0], 0.055, 0.035)); return d; };
  return sdfMesh(f, [-0.75, -0.22, -0.24], [0.85, 0.58, 0.24], 0.0145);
}
