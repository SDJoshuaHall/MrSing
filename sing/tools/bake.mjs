// Sculpts the lamb and the shepherd and writes them to ../world/models.bin.
// Run:  node tools/bake.mjs      (only needed after changing a shape in this file; the game just loads models.bin)
// Each figure is described as soft blended volumes (a signed distance function), turned into a mesh,
// then given colours, soft contact shading (AO), fur length and bone weights.
import { writeFileSync } from "node:fs";
import { Worker, isMainThread, workerData, parentPort } from "node:worker_threads";

const { min, max, abs, sqrt, sin, cos, atan2, exp, PI, floor, hypot, pow } = Math;
const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x), lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const smin = (a, b, k) => { const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k * 0.25; };
const smax = (a, b, k) => -smin(-a, -b, k);
const sph = (x, y, z, cx, cy, cz, r) => hypot(x - cx, y - cy, z - cz) - r;
const ell = (x, y, z, cx, cy, cz, rx, ry, rz) => {
  x -= cx; y -= cy; z -= cz;
  const k0 = hypot(x / rx, y / ry, z / rz), k1 = hypot(x / (rx * rx), y / (ry * ry), z / (rz * rz));
  return k1 < 1e-9 ? -min(rx, ry, rz) : (k0 * (k0 - 1)) / k1;
};
const cone = (x, y, z, a, b, ra, rb) => {
  const px = x - a[0], py = y - a[1], pz = z - a[2], bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2];
  const h = clamp((px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz));
  return hypot(px - bx * h, py - by * h, pz - bz * h) - lerp(ra, rb, h);
};
// value noise
const hash = (i, j, k) => { let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(k, 2147483647 ^ 0x5bd1e995)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const noise = (x, y, z) => {
  const i = floor(x), j = floor(y), k = floor(z); let u = x - i, v = y - j, w = z - k;
  u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); w = w * w * (3 - 2 * w);
  const L = (a, b, t) => a + (b - a) * t;
  return L(L(L(hash(i, j, k), hash(i + 1, j, k), u), L(hash(i, j + 1, k), hash(i + 1, j + 1, k), u), v),
    L(L(hash(i, j, k + 1), hash(i + 1, j, k + 1), u), L(hash(i, j + 1, k + 1), hash(i + 1, j + 1, k + 1), u), v), w) * 2 - 1;
};
const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

// ---------------------------------------------------------------- surface nets
// merges points where the surface is flat, keeping them where it curves (quadric edge collapse)
function simplify(P, I, target) {
  const n = P.length / 3, Q = new Float64Array(n * 10), alive = new Uint8Array(n).fill(1), ver = new Int32Array(n);
  const T = I.slice(), tl = Array.from({ length: n }, () => []), dead = new Uint8Array(T.length / 3);
  const nrm = (a, b, c) => { const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2], vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2]; return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]; };
  for (let t = 0; t < T.length; t += 3) {
    const [a, b, c] = [T[t], T[t + 1], T[t + 2]], N = nrm(a, b, c), l = hypot(...N) || 1e-12, x = N[0] / l, y = N[1] / l, z = N[2] / l, d = -(x * P[a * 3] + y * P[a * 3 + 1] + z * P[a * 3 + 2]);
    const q = [x * x, x * y, x * z, x * d, y * y, y * z, y * d, z * z, z * d, d * d];
    for (const v of [a, b, c]) { tl[v].push(t / 3); for (let i = 0; i < 10; i++) Q[v * 10 + i] += q[i] * l; }
  }
  const heap = [], up = (i) => { while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const r = heap[0], e = heap.pop(); if (heap.length) { heap[0] = e; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[i][0] <= heap[c][0]) break; [heap[c], heap[i]] = [heap[i], heap[c]]; i = c; } } return r; };
  const err = (q, x, y, z) => q[0] * x * x + 2 * q[1] * x * y + 2 * q[2] * x * z + 2 * q[3] * x + q[4] * y * y + 2 * q[5] * y * z + 2 * q[6] * y + q[7] * z * z + 2 * q[8] * z + q[9];
  const add = (a, b) => {
    const q = []; for (let i = 0; i < 10; i++) q.push(Q[a * 10 + i] + Q[b * 10 + i]);
    let best = null; const L2 = (P[a * 3] - P[b * 3]) ** 2 + (P[a * 3 + 1] - P[b * 3 + 1]) ** 2 + (P[a * 3 + 2] - P[b * 3 + 2]) ** 2;
    for (const t of [0.5, 0, 1]) { const x = lerp(P[a * 3], P[b * 3], t), y = lerp(P[a * 3 + 1], P[b * 3 + 1], t), z = lerp(P[a * 3 + 2], P[b * 3 + 2], t), e = err(q, x, y, z); if (!best || e < best[0] - 1e-15) best = [e, x, y, z]; }
    heap.push([max(0, best[0]) + L2 * L2 * 0.02, a, b, ver[a], ver[b], best[1], best[2], best[3]]); up(heap.length - 1);
  };
  const seen = new Set();
  for (let t = 0; t < T.length; t += 3) for (let e = 0; e < 3; e++) { const a = T[t + e], b = T[t + ((e + 1) % 3)], k = min(a, b) * n + max(a, b); if (!seen.has(k)) { seen.add(k); add(min(a, b), max(a, b)); } }
  let cnt = n;
  while (cnt > target && heap.length) {
    const [, a, b, va, vb, x, y, z] = pop();
    if (!alive[a] || !alive[b] || ver[a] !== va || ver[b] !== vb) continue;
    const nb = (v) => { const s = new Set(); for (const t of tl[v]) if (!dead[t]) for (let e = 0; e < 3; e++) if (T[t * 3 + e] !== v) s.add(T[t * 3 + e]); return s; };
    const na = nb(a), nbb = nb(b); let com = 0; for (const v of na) if (nbb.has(v)) com++; if (com !== 2) continue;
    // don't let any triangle flip over
    let bad = false; const old = [P[a * 3], P[a * 3 + 1], P[a * 3 + 2], P[b * 3], P[b * 3 + 1], P[b * 3 + 2]], ts = [...tl[a], ...tl[b]].filter((t) => !dead[t] && !([0, 1, 2].some((e) => T[t * 3 + e] === a) && [0, 1, 2].some((e) => T[t * 3 + e] === b)));
    const before = ts.map((t) => nrm(T[t * 3], T[t * 3 + 1], T[t * 3 + 2]));
    P[a * 3] = P[b * 3] = x; P[a * 3 + 1] = P[b * 3 + 1] = y; P[a * 3 + 2] = P[b * 3 + 2] = z;
    for (let i = 0; i < ts.length && !bad; i++) { const t = ts[i], q = nrm(T[t * 3], T[t * 3 + 1], T[t * 3 + 2]), o = before[i]; if (q[0] * o[0] + q[1] * o[1] + q[2] * o[2] < 0.25 * hypot(...q) * hypot(...o)) bad = true; }
    if (bad) { for (let i = 0; i < 3; i++) { P[a * 3 + i] = old[i]; P[b * 3 + i] = old[3 + i]; } continue; }
    for (const t of tl[b]) { if (dead[t]) continue; let hasA = false; for (let e = 0; e < 3; e++) if (T[t * 3 + e] === a) hasA = true; if (hasA) { dead[t] = 1; continue; } for (let e = 0; e < 3; e++) if (T[t * 3 + e] === b) T[t * 3 + e] = a; tl[a].push(t); }
    tl[a] = tl[a].filter((t) => !dead[t]); for (let i = 0; i < 10; i++) Q[a * 10 + i] += Q[b * 10 + i];
    alive[b] = 0; ver[a]++; cnt--;
    for (const v of nb(a)) add(a, v);
  }
  const map = new Int32Array(n), P2 = [], I2 = []; let k = 0;
  for (let v = 0; v < n; v++) if (alive[v]) { map[v] = k++; P2.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); }
  for (let t = 0; t < dead.length; t++) if (!dead[t]) I2.push(map[T[t * 3]], map[T[t * 3 + 1]], map[T[t * 3 + 2]]);
  return [P2, I2];
}
function mesh(sdf, lo, hi, step, name, target) {
  const n = [0, 1, 2].map((i) => Math.ceil((hi[i] - lo[i]) / step) + 1), [nx, ny, nz] = n;
  const g = new Float32Array(nx * ny * nz), at = (i, j, k) => i + nx * (j + ny * k);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) g[at(i, j, k)] = sdf(lo[0] + i * step, lo[1] + j * step, lo[2] + k * step);
  const id = new Int32Array(nx * ny * nz).fill(-1); let P = [], I = [];
  const E = [[0, 1], [0, 2], [0, 4], [1, 3], [1, 5], [2, 3], [2, 6], [3, 7], [4, 5], [4, 6], [5, 7], [6, 7]];
  const v = new Float32Array(8);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let m = 0;
    for (let c = 0; c < 8; c++) { v[c] = g[at(i + (c & 1), j + ((c >> 1) & 1), k + ((c >> 2) & 1))]; if (v[c] < 0) m |= 1 << c; }
    if (m === 0 || m === 255) continue;
    let x = 0, y = 0, z = 0, q = 0;
    for (const [a, b] of E) if ((v[a] < 0) !== (v[b] < 0)) {
      const t = v[a] / (v[a] - v[b]);
      x += lerp(a & 1, b & 1, t); y += lerp((a >> 1) & 1, (b >> 1) & 1, t); z += lerp((a >> 2) & 1, (b >> 2) & 1, t); q++;
    }
    id[at(i, j, k)] = P.length / 3;
    P.push(lo[0] + (i + x / q) * step, lo[1] + (j + y / q) * step, lo[2] + (k + z / q) * step);
  }
  const quad = (a, b, c, d, f) => { if (min(a, b, c, d) < 0) return; if (f) I.push(a, b, c, a, c, d); else I.push(a, c, b, a, d, c); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const s = g[at(i, j, k)] < 0;
    if (s !== g[at(i + 1, j, k)] < 0) quad(id[at(i, j - 1, k - 1)], id[at(i, j, k - 1)], id[at(i, j, k)], id[at(i, j - 1, k)], s);
    if (s !== g[at(i, j + 1, k)] < 0) quad(id[at(i - 1, j, k - 1)], id[at(i - 1, j, k)], id[at(i, j, k)], id[at(i, j, k - 1)], s);
    if (s !== g[at(i, j, k + 1)] < 0) quad(id[at(i - 1, j - 1, k)], id[at(i, j - 1, k)], id[at(i, j, k)], id[at(i - 1, j, k)], s);
  }
  const settle = (pass) => { for (let q = 0; q < P.length; q += 3) for (let r = 0; r < pass; r++) { const e = step * 0.35, x = P[q], y = P[q + 1], z = P[q + 2], G = [sdf(x + e, y, z) - sdf(x - e, y, z), sdf(x, y + e, z) - sdf(x, y - e, z), sdf(x, y, z + e) - sdf(x, y, z - e)].map((a) => a / (2 * e)), l2 = max(0.15, G[0] ** 2 + G[1] ** 2 + G[2] ** 2), d = sdf(x, y, z) / l2; for (let a = 0; a < 3; a++) P[q + a] -= clamp(G[a] * d, -step * 0.4, step * 0.4); } };
  settle(1);
  if (target && P.length / 3 > target) [P, I] = simplify(P, I, target);
  // pull each point onto the true surface, and read the normal from the shape itself
  const N = new Float32Array(P.length), e = step * 0.35;
  const grad = (x, y, z) => [sdf(x + e, y, z) - sdf(x - e, y, z), sdf(x, y + e, z) - sdf(x, y - e, z), sdf(x, y, z + e) - sdf(x, y, z - e)].map((q) => q / (2 * e));
  for (let q = 0; q < P.length; q += 3) {
    const ox = P[q], oy = P[q + 1], oz = P[q + 2];
    let G;
    for (let r = 0; r < 3; r++) {
      G = grad(P[q], P[q + 1], P[q + 2]); const l2 = max(0.15, G[0] ** 2 + G[1] ** 2 + G[2] ** 2), d = sdf(P[q], P[q + 1], P[q + 2]) / l2;
      for (let a = 0; a < 3; a++) P[q + a] -= clamp(G[a] * d, -step * 0.5, step * 0.5);
    }
    if (hypot(P[q] - ox, P[q + 1] - oy, P[q + 2] - oz) > step * 1.2) { P[q] = ox; P[q + 1] = oy; P[q + 2] = oz; }
    G = grad(P[q], P[q + 1], P[q + 2]); const l = hypot(...G) || 1;
    for (let a = 0; a < 3; a++) N[q + a] = G[a] / l;
  }
  console.log(name.padEnd(12), (P.length / 3 + " verts").padEnd(12), I.length / 3, "tris");
  return { name, P, N, I };
}
// soft contact shading
const DIRS = []; for (let i = 0; i < 26; i++) { const y = 1 - (2 * (i + 0.5)) / 26, r = sqrt(1 - y * y), a = i * 2.39996; DIRS.push([r * cos(a), y, r * sin(a)]); }
function ao(sdf, x, y, z, n, R) {
  let s = 0, w = 0;
  for (const d of DIRS) {
    const c = d[0] * n[0] + d[1] * n[1] + d[2] * n[2]; if (c < 0.12) continue;
    let v = 1;
    for (const t of [0.12, 0.3, 0.6, 1]) v = min(v, clamp((sdf(x + d[0] * R * t + n[0] * R * 0.03, y + d[1] * R * t + n[1] * R * 0.03, z + d[2] * R * t + n[2] * R * 0.03) / (R * t)) * 1.6 + 0.1));
    s += v * c; w += c;
  }
  return s / w;
}
function weights(bones, x, y, z, allow) {
  const w = [];
  bones.forEach((b, i) => {
    if (!b.seg || (allow && !allow(b, x, y, z))) return;
    const d = max(0.002, cone(x, y, z, b.seg[0], b.seg[1], 0, 0) - (b.r || 0));
    w.push([i, 1 / pow(d + (b.soft || 0.012), 4)]);
  });
  w.sort((a, b) => b[1] - a[1]); w.length = min(4, w.length);
  const s = w.reduce((q, a) => q + a[1], 0); while (w.length < 4) w.push([0, 0]);
  return w.map((a) => [a[0], a[1] / s]);
}
// paint(x,y,z,n) -> {c:[sRGB 0..255], fur: metres, rough: 0..1}
function finish(m, bones, paint, aoSdf, aoR, allow) {
  const n = m.P.length / 3; m.C = new Uint8Array(n * 4); m.X = new Uint8Array(n * 4); m.J = new Uint8Array(n * 4); m.W = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    const x = m.P[i * 3], y = m.P[i * 3 + 1], z = m.P[i * 3 + 2], nn = [m.N[i * 3], m.N[i * 3 + 1], m.N[i * 3 + 2]];
    const p = paint(x, y, z, nn);
    for (let a = 0; a < 3; a++) m.C[i * 4 + a] = clamp(p.c[a], 0, 255);
    m.C[i * 4 + 3] = 255 * clamp(ao(aoSdf, x, y, z, nn, aoR));
    m.X[i * 4] = clamp((p.fur || 0) / 0.05) * 255; m.X[i * 4 + 1] = (p.rough ?? 0.8) * 255; m.X[i * 4 + 2] = (p.cloth || 0) * 255; m.X[i * 4 + 3] = (p.sss || 0) * 255;
    const w = weights(bones, x, y, z, allow); let sum = 0;
    w.forEach((a, q) => { m.J[i * 4 + q] = a[0]; const b = q ? Math.round(a[1] * 255) : 0; m.W[i * 4 + q] = b; sum += b; }); m.W[i * 4] = max(0, 255 - sum);
  }
  return m;
}

// ================================================================= LAMB   (faces +x, metres)
const HEAD_AT = [0.315, 0.565, 0], HP = -0.42; // where the head joins, and how far the nose points down
const hc = cos(HP), hs = sin(HP);
const toHead = (x, y, z) => { x -= HEAD_AT[0]; y -= HEAD_AT[1]; return [x * hc + y * hs, -x * hs + y * hc, z]; };
const fromHead = (x, y, z) => [HEAD_AT[0] + x * hc - y * hs, HEAD_AT[1] + x * hs + y * hc, z];

function lambFleece(x, y, z) {
  const az = abs(z);
  let d = ell(x, y, z, 0.1, 0.365, 0, 0.165, 0.128, 0.108);
  d = smin(d, ell(x, y, z, -0.06, 0.372, 0, 0.18, 0.118, 0.108), 0.09);
  d = smin(d, ell(x, y, z, -0.19, 0.378, 0, 0.125, 0.12, 0.103), 0.07);
  d = smin(d, cone(x, y, z, [0.18, 0.4, 0], [0.315, 0.555, 0], 0.092, 0.058), 0.07);
  d = smin(d, cone(x, y, az, [0.165, 0.33, 0.05], [0.15, 0.235, 0.062], 0.062, 0.034), 0.05);
  d = smin(d, cone(x, y, az, [-0.19, 0.35, 0.045], [-0.15, 0.245, 0.066], 0.082, 0.043), 0.05);
  d = smin(d, cone(x, y, z, [-0.295, 0.425, 0], [-0.335, 0.36, 0], 0.03, 0.026), 0.03);
  d = smin(d, cone(x, y, z, [-0.335, 0.36, 0], [-0.345, 0.255, 0], 0.026, 0.02), 0.02);
  return d - 0.004 * noise(x * 22, y * 22, z * 22);
}
function lambLegs(x, y, z) {
  const az = abs(z);
  let f = cone(x, y, az, [0.15, 0.25, 0.06], [0.162, 0.15, 0.058], 0.027, 0.0185);
  f = smin(f, ell(x, y, az, 0.164, 0.143, 0.058, 0.0205, 0.024, 0.0195), 0.015);
  f = smin(f, cone(x, y, az, [0.162, 0.14, 0.058], [0.158, 0.052, 0.057], 0.0165, 0.0145), 0.012);
  f = smin(f, ell(x, y, az, 0.159, 0.05, 0.057, 0.0185, 0.017, 0.0175), 0.012);
  f = smin(f, cone(x, y, az, [0.16, 0.048, 0.057], [0.172, 0.022, 0.057], 0.0155, 0.017), 0.01);
  let b = cone(x, y, az, [-0.15, 0.255, 0.064], [-0.212, 0.165, 0.06], 0.033, 0.0195);
  b = smin(b, ell(x, y, az, -0.216, 0.158, 0.06, 0.0205, 0.024, 0.0175), 0.015);
  b = smin(b, cone(x, y, az, [-0.214, 0.155, 0.06], [-0.196, 0.052, 0.058], 0.0165, 0.0145), 0.012);
  b = smin(b, ell(x, y, az, -0.195, 0.05, 0.058, 0.0185, 0.017, 0.0175), 0.012);
  b = smin(b, cone(x, y, az, [-0.194, 0.048, 0.058], [-0.181, 0.022, 0.058], 0.0155, 0.017), 0.01);
  let d = min(f, b);
  // cloven hooves
  const hx = x > 0 ? 0.178 : -0.175;
  let h = ell(x, y, az, hx, 0.012, 0.0575, 0.027, 0.026, 0.0205);
  h = smax(h, -y, 0.004);
  h = smax(h, -(cone(x, y, az, [hx + 0.01, -0.01, 0.0575], [hx + 0.034, 0.03, 0.0575], 0.0035, 0.003)), 0.004);
  return smin(d, h, 0.006);
}
const lambBody = (x, y, z) => smin(lambFleece(x, y, z), lambLegs(x, y, z), 0.022);

const EYE = [0.084, 0.0215, 0.036], EYE_R = 0.0165;
function ear(x, y, z) { // in head space, for the +z side
  const o = [0.012, 0.034, 0.046], u = [-0.16, -0.22, 1], ul = hypot(...u); u.forEach((q, i) => (u[i] = q / ul));
  const nn = [0.93, -0.3, 0]; const dn = nn[0] * u[0] + nn[1] * u[1]; nn[0] -= u[0] * dn; nn[1] -= u[1] * dn; nn[2] -= u[2] * dn; const nl = hypot(...nn); nn.forEach((q, i) => (nn[i] = q / nl));
  const s = [u[1] * nn[2] - u[2] * nn[1], u[2] * nn[0] - u[0] * nn[2], u[0] * nn[1] - u[1] * nn[0]];
  const px = x - o[0], py = y - o[1], pz = z - o[2];
  const a = px * u[0] + py * u[1] + pz * u[2], b = px * s[0] + py * s[1] + pz * s[2]; let c = px * nn[0] + py * nn[1] + pz * nn[2];
  c += 9 * b * b * 0.55 + a * a * 0.9 - 0.004;          // cupped, and curving gently forward
  const t = clamp(a / 0.105), w = 0.0275 * pow(sin(PI * clamp(0.16 + t * 0.8)), 0.8) + 0.002;
  const q = hypot(max(0, abs(b) - w * 0.55), 0) ;
  let d = hypot(max(0, abs(a - 0.05) - 0.044), q, c) - 0.0045 - 0.004 * (1 - t);
  d = max(d, abs(b) - w);
  return { d, a, b, c, inner: c > 0 };
}
function lambHeadL(x, y, z) {
  const az = abs(z);
  let d = ell(x, y, z, 0.04, 0.018, 0, 0.064, 0.053, 0.05);
  d = smin(d, ell(x, y, z, 0.075, 0.018, 0, 0.045, 0.036, 0.038), 0.03);
  d = smin(d, cone(x, y, z * 0.95, [0.085, 0.004, 0], [0.152, -0.02, 0], 0.036, 0.0245), 0.03);
  d = smin(d, ell(x, y, az, 0.05, -0.016, 0.022, 0.044, 0.034, 0.026), 0.03);
  d = smin(d, cone(x, y, z, [0.05, -0.034, 0], [0.142, -0.041, 0], 0.024, 0.0145), 0.02);
  d = smin(d, ell(x, y, z, 0.163, -0.0165, 0, 0.0195, 0.0175, 0.0205), 0.018);
  d = smin(d, ell(x, y, az, 0.147, -0.03, 0.011, 0.021, 0.014, 0.0135), 0.012);
  d = smin(d, ell(x, y, az, 0.08, 0.039, 0.028, 0.026, 0.009, 0.014), 0.018);                    // brow
  // eye socket and lids
  d = smax(d, -(sph(x, y, az, EYE[0] + 0.001, EYE[1], EYE[2] + 0.0135, 0.0125)), 0.008);
  const er = hypot(x - EYE[0], (y - EYE[1]) * 1.12, az - EYE[2] - 0.0085), lid = hypot(er - 0.0138, (az - EYE[2] - 0.0085) * 0.9) - 0.003;
  d = smin(d, lid, 0.005);
  d = smax(d, -(sph(x, y, az, EYE[0], EYE[1], EYE[2], EYE_R + 0.0012)), 0.002);
  d = smax(d, -(cone(x, y, az, [EYE[0], EYE[1], EYE[2]], [EYE[0] + 0.012, EYE[1] + 0.002, EYE[2] + 0.04], 0.0125, 0.017)), 0.004);
  // nostrils, the line under the nose, and a small smile
  d = smax(d, -(ell(x, y, az, 0.1795, -0.0105, 0.0085, 0.006, 0.0032, 0.0048)), 0.004);
  d = smax(d, -(cone(x, y, z, [0.184, -0.0205, 0], [0.18, -0.0325, 0], 0.0012, 0.0012)), 0.003);
  d = smax(d, -(cone(x, y, az, [0.178, -0.034, 0], [0.155, -0.0365, 0.022], 0.0012, 0.0014)), 0.0035);
  d = smax(d, -(cone(x, y, az, [0.155, -0.0365, 0.022], [0.122, -0.0265, 0.0345], 0.0014, 0.001)), 0.0035);
  d = smin(d, ear(x, y, az).d, 0.012);
  return d;
}
const lambHead = (x, y, z) => { const p = toHead(x, y, z); let d = lambHeadL(...p); return smin(d, cone(x, y, z, [0.29, 0.53, 0], [0.33, 0.572, 0], 0.052, 0.045), 0.03); };
const lambAll = (x, y, z) => min(lambBody(x, y, z), lambHead(x, y, z));

const LB = [
  { n: "root", p: -1, at: [-0.02, 0.37, 0] },
  { n: "hips", p: 0, at: [-0.08, 0.38, 0], seg: [[-0.08, 0.38, 0], [-0.22, 0.38, 0]], r: 0.06, soft: 0.05 },
  { n: "chest", p: 0, at: [0.0, 0.38, 0], seg: [[0.0, 0.38, 0], [0.13, 0.37, 0]], r: 0.06, soft: 0.05 },
  { n: "neck", p: 2, at: [0.18, 0.41, 0], seg: [[0.2, 0.43, 0], [0.27, 0.51, 0]], r: 0.03, soft: 0.03 },
  { n: "head", p: 3, at: HEAD_AT, seg: [[0.32, 0.57, 0], [0.45, 0.52, 0]], r: 0.03, soft: 0.012 },
  { n: "earL", p: 4, at: fromHead(0.012, 0.034, -0.05), seg: [fromHead(0.004, 0.02, -0.075), fromHead(-0.005, 0.01, -0.14)], r: 0.004, soft: 0.004, side: -1 },
  { n: "earR", p: 4, at: fromHead(0.012, 0.034, 0.05), seg: [fromHead(0.004, 0.02, 0.075), fromHead(-0.005, 0.01, 0.14)], r: 0.004, soft: 0.004, side: 1 },
  { n: "tail", p: 1, at: [-0.29, 0.43, 0], seg: [[-0.32, 0.4, 0], [-0.345, 0.25, 0]], r: 0.012, soft: 0.01 },
];
for (const [s, z] of [["L", -1], ["R", 1]]) {
  const i = LB.length;
  LB.push({ n: "fUp" + s, p: 2, at: [0.155, 0.31, 0.055 * z], seg: [[0.155, 0.27, 0.06 * z], [0.162, 0.17, 0.058 * z]], r: 0.012, soft: 0.02, side: z });
  LB.push({ n: "fLo" + s, p: i, at: [0.163, 0.143, 0.058 * z], seg: [[0.162, 0.125, 0.058 * z], [0.158, 0.065, 0.057 * z]], r: 0.004, soft: 0.006, side: z });
  LB.push({ n: "fHo" + s, p: i + 1, at: [0.159, 0.05, 0.057 * z], seg: [[0.166, 0.035, 0.057 * z], [0.18, 0.01, 0.057 * z]], r: 0.004, soft: 0.005, side: z });
  LB.push({ n: "bUp" + s, p: 1, at: [-0.185, 0.36, 0.05 * z], seg: [[-0.17, 0.3, 0.06 * z], [-0.155, 0.255, 0.064 * z]], r: 0.025, soft: 0.02, side: z });
  LB.push({ n: "bMi" + s, p: i + 3, at: [-0.15, 0.25, 0.064 * z], seg: [[-0.165, 0.235, 0.063 * z], [-0.205, 0.175, 0.06 * z]], r: 0.01, soft: 0.01, side: z });
  LB.push({ n: "bLo" + s, p: i + 4, at: [-0.216, 0.158, 0.06 * z], seg: [[-0.212, 0.14, 0.06 * z], [-0.198, 0.065, 0.058 * z]], r: 0.004, soft: 0.006, side: z });
  LB.push({ n: "bHo" + s, p: i + 5, at: [-0.195, 0.05, 0.058 * z], seg: [[-0.188, 0.035, 0.058 * z], [-0.175, 0.01, 0.058 * z]], r: 0.004, soft: 0.005, side: z });
}
const sideOk = (b, x, y, z) => !b.side || b.side * z > -0.012;
const WOOL = [246, 238, 222], FACE = [243, 230, 212], PINK = [226, 160, 146], HOOF = [74, 60, 50];
function paintBody(x, y, z) {
  const leg = lambLegs(x, y, z) < lambFleece(x, y, z) + 0.004;
  const k = sstep(0.2, 0.275, y + (leg ? 0 : 0.03));
  let c = mix3(FACE, WOOL, k), fur = lerp(0.0035, 0.024, k);
  if (y < 0.036) { c = mix3(HOOF, FACE, sstep(0.026, 0.036, y)); fur = lerp(0, 0.0035, sstep(0.028, 0.04, y)); }
  c = mix3(c, [205, 186, 158], 0.35 * sstep(0.22, 0.03, y));
  if (x < -0.27) fur = min(fur, 0.017);
  return { c, fur, rough: y < 0.03 ? 0.45 : 0.9 };
}
function paintHead(wx, wy, wz) {
  const [x, y, z] = toHead(wx, wy, wz), az = abs(z);
  let c = FACE.slice(), fur = 0.0042;
  const wool = max(sstep(0.052, 0.016, x + max(0, -y) * 0.3), sstep(0.03, 0.058, y - max(0, x - 0.05) * 1.1));
  const E = ear(x, y, az), onEar = E.d < 0.004 && E.a > 0.008;
  fur = lerp(fur, 0.017, wool * (onEar ? 0 : 1)); c = mix3(c, WOOL, wool);
  if (onEar) { fur = E.inner ? 0.0025 : 0.005; if (E.inner) c = mix3(c, [232, 176, 160], 0.75 * sstep(0.024, 0.008, abs(E.b)) * sstep(0.104, 0.075, E.a)); }
  const nose = sstep(0.017, 0.008, hypot((x - 0.176) * 0.8, (y + 0.015) * 0.95, az * 0.62));
  c = mix3(c, PINK, nose * 0.9); fur *= 1 - nose;
  const lips = sstep(0.006, 0.0015, abs(y + 0.0345 - max(0, 0.155 - x) * 0.28)) * sstep(0.112, 0.13, x);
  c = mix3(c, [186, 122, 108], lips * 0.75); fur *= 1 - lips;
  const nos = sstep(0.0065, 0.003, hypot(x - 0.18, (y + 0.0105) * 1.5, az - 0.0085)); c = mix3(c, [92, 48, 42], nos);
  c = mix3(c, [238, 188, 170], 0.3 * sstep(0.05, 0.02, hypot(x - 0.115, y + 0.014, az - 0.03)));
  const eye = hypot(x - EYE[0], y - EYE[1], az - EYE[2] - 0.01);
  c = mix3(c, [70, 48, 40], sstep(0.0185, 0.0142, eye) * 0.95); fur *= sstep(0.014, 0.024, eye);
  return { c, fur, rough: lerp(0.85, 0.42, nose), sss: onEar && E.inner ? 0.8 : nose * 0.6 };
}

// ================================================================= SHEPHERD   (faces +x, metres)
const SH = [0, 1.435, 0.175], EL = [-0.01, 1.2, 0.335], WR = [0.02, 0.985, 0.475];
const HC = [0.012, 1.665, 0]; // middle of the head
function torsoR(y) { // half-depth, half-width of the body under the cloth at height y
  const t = [[0.03, 0.2, 0.255], [0.3, 0.178, 0.232], [0.7, 0.15, 0.198], [0.95, 0.132, 0.178], [1.04, 0.121, 0.162], [1.2, 0.128, 0.175], [1.34, 0.127, 0.188], [1.43, 0.1, 0.165], [1.49, 0.075, 0.09], [1.56, 0.06, 0.062]];
  let i = 0; while (i < t.length - 2 && y > t[i + 1][0]) i++;
  const k = clamp((y - t[i][0]) / (t[i + 1][0] - t[i][0])), s = k * k * (3 - 2 * k) * 0.4 + k * 0.6;
  return [lerp(t[i][1], t[i + 1][1], s), lerp(t[i][2], t[i + 1][2], s)];
}
const fold = (c, sharp) => pow(0.5 + 0.5 * c, sharp);
function robe(x, y, z, off, seed) {
  const [rx, rz] = torsoR(y), a = atan2(z, x);
  const low = sstep(1.0, 0.25, y), up = sstep(1.06, 1.3, y);
  const wob = 0.35 * noise(cos(a) * 1.4 + seed, y * 2.1, sin(a) * 1.4 + seed);
  let f = low * (0.05 * fold(sin(a * 7 + wob * 5 + seed), 1.8) + 0.026 * fold(sin(a * 13 - wob * 8 + seed * 2), 1.5) - 0.03);
  f += (1 - low) * 0.007 * sin(a * 11 + wob * 9 + seed) * (1 - 0.4 * up);
  f += up * 0.011 * sin((z * 34 + (1.45 - y) * (z > 0 ? -26 : 26) * 0.8) + wob * 3);          // pulls from the shoulders to the belt
  f += 0.006 * exp(-pow((y - 1.09) / 0.045, 2)) * sin(a * 16 + wob * 9);                      // cloth bunched over the belt
  const X = x + 0.012 * sstep(1.2, 1.5, y), q = hypot(X / rx, z / rz);
  return (q - 1) * min(rx, rz) * 0.92 - f - off;
}
function tunic(x, y, z) {
  let d = robe(x, y, z, 0, 1.3);
  d = smax(d, 0.085 - y - 0.012 * noise(x * 9, 2, z * 9), 0.012);
  d = smax(d, y - 1.505 - x * 0.1, 0.02);
  return d;
}
const mantleEdge = (y) => lerp(0.1, 0.062, sstep(0.3, 1.0, y)) - 0.012 * sstep(1.1, 1.3, y) + 0.05 * sstep(1.36, 1.5, y);
function mantle(x, y, z) { // the brown outer robe, open down the front
  let d = smin(robe(x, y, z, 0.02, 4.1), robe(x, y, z, 0.014, 1.3), 0.02);
  d = smin(d, cone(x, y, abs(z), [-0.012, 1.452, 0.05], [-0.004, 1.44, 0.16], 0.058, 0.072), 0.05);
  d = smax(d, 0.2 - y - 0.02 * noise(x * 6, 5, z * 6), 0.012);
  d = smax(d, y - 1.535 - x * 0.25 + abs(z) * 0.1, 0.02);
  const e = mantleEdge(y) + 0.008 * sin(y * 21 + (z > 0 ? 1 : 3));
  if (x > -0.01) d = smax(d, (e - abs(z)) * 0.9, 0.012);
  return d;
}
function sleeve(x, y, z) {
  const az = abs(z), s = z > 0 ? 1 : 2;
  const ba = [EL[0] - SH[0], EL[1] - SH[1], EL[2] - SH[2]], h1 = clamp(((x - SH[0]) * ba[0] + (y - SH[1]) * ba[1] + (az - SH[2]) * ba[2]) / (ba[0] ** 2 + ba[1] ** 2 + ba[2] ** 2));
  const bb = [WR[0] - EL[0], WR[1] - EL[1], WR[2] - EL[2]], h2 = clamp(((x - EL[0]) * bb[0] + (y - EL[1]) * bb[1] + (az - EL[2]) * bb[2]) / (bb[0] ** 2 + bb[1] ** 2 + bb[2] ** 2), 0, 1.2);
  const t = h1 + h2, ang = atan2(x, y * 0.55 + az * 0.83 - 0.937);
  const wn = noise(x * 9 + s * 5, y * 9, az * 9);
  const f = 0.0065 * (fold(sin(t * 15 + 2.6 * sin(ang + s) + wn * 3.4), 2.2) - 0.35) * sstep(0.15, 0.6, t) * (1 - 0.6 * sstep(1.4, 1.9, t)) + 0.008 * sin(ang * 4 + t * 3 + s + wn * 2) * sstep(0.8, 1.8, t);
  let d = cone(x, y, az, SH, EL, 0.073, 0.066);
  d = smin(d, cone(x, y, az, EL, WR, 0.064, 0.09), 0.03) - f;
  const ax = [bb[0], bb[1], bb[2]], l = hypot(...ax); const past = ((x - WR[0]) * ax[0] + (y - WR[1]) * ax[1] + (az - WR[2]) * ax[2]) / l;
  d = smax(d, past + 0.012, 0.01);
  const hollow = cone(x, y, az, [lerp(EL[0], WR[0], 0.6), lerp(EL[1], WR[1], 0.6), lerp(EL[2], WR[2], 0.6)], [WR[0] + bb[0] * 0.2, WR[1] + bb[1] * 0.2, WR[2] + bb[2] * 0.2], 0.026, 0.066);
  return smax(d, -hollow, 0.008);
}
const arm = (x, y, z) => cone(x, y, abs(z), EL, WR, 0.04, 0.026);
function belt(x, y, z) {
  const [rx, rz] = torsoR(1.04), a = atan2(z, x), q = (hypot((x) / (rx + 0.014), z / (rz + 0.014)) - 1) * rx;
  const yy = y - 1.04 + 0.01 * cos(a);
  let d = hypot(max(0, abs(yy) - 0.017), q) - 0.0085 - 0.0025 * sin(a * 42 + yy * 160);
  d = smin(d, ell(x, y, z, 0.142, 1.03, 0.022, 0.02, 0.026, 0.024), 0.012);
  d = smin(d, cone(x, y, z, [0.148, 1.02, 0.03], [0.176, 0.7, 0.05], 0.011, 0.014), 0.01);
  d = smin(d, cone(x, y, z, [0.148, 1.02, 0.014], [0.178, 0.76, 0.0], 0.011, 0.014), 0.01);
  return d;
}
function feet(x, y, z) {
  const az = abs(z);
  let d = cone(x, y, az, [0.0, 0.12, 0.095], [0.01, 0.055, 0.095], 0.038, 0.036);
  d = smin(d, cone(x, y, az, [0.0, 0.045, 0.095], [0.13, 0.03, 0.108], 0.034, 0.028), 0.03);
  for (let i = 0; i < 5; i++) d = smin(d, cone(x, y, az, [0.14, 0.027, 0.083 + i * 0.0135], [0.186 - i * i * 0.0022, 0.022, 0.082 + i * 0.0155], 0.0125 - i * 0.0008, 0.0105 - i * 0.0009), 0.006);
  d = smax(d, 0.014 - y, 0.004);
  let sole = max(ell(x, 0, az, 0.075, 0, 0.1, 0.135, 0.1, 0.05), abs(y - 0.007) - 0.008) - 0.002;
  const strap = max(abs(d) - 0.005, min(abs(x - 0.115 - (az - 0.1) * 0.4), abs(x - 0.035 + y * 0.35)) - 0.011);
  return min(d, sole, strap);
}
function feetMat(x, y, z) { const az = abs(z); if (y < 0.0165) return 1; return min(abs(x - 0.115 - (az - 0.1) * 0.4), abs(x - 0.035 + y * 0.35)) < 0.013 && y < 0.105 ? 1 : 0; }

// ---- head (local to HC)
function faceL(x, y, z) {
  const az = abs(z);
  let d = ell(x, y, z, -0.012, 0.028, 0, 0.096, 0.104, 0.075);
  d = smin(d, ell(x, y, z, 0.026, -0.035, 0, 0.066, 0.088, 0.058), 0.04);
  d = smin(d, ell(x, y, z, 0.047, 0.05, 0, 0.042, 0.042, 0.055), 0.03);
  d = smin(d, ell(x, y, z, 0.06, -0.104, 0, 0.028, 0.024, 0.027), 0.03);
  d = smin(d, ell(x, y, az, 0.054, -0.021, 0.037, 0.027, 0.018, 0.022), 0.024);
  d = smin(d, cone(x, y, az, [0.0835, 0.0205, 0.012], [0.07, 0.0215, 0.047], 0.0085, 0.008), 0.016);
  d = smax(d, -ell(x, y, az, 0.1, 0.0025, 0.0315, 0.0185, 0.0125, 0.0195), 0.014);
  // lowered eyelids, resting on the eyes
  d = smin(d, ell(x, y, az, 0.0685, 0.001, 0.0315, 0.0155, 0.0135, 0.0165), 0.004);
  d = smax(d, -cone(x, y, az, [0.0835, -0.0055, 0.021], [0.079, -0.006, 0.043], 0.0013, 0.0011), 0.002);
  d = smax(d, -cone(x, y, az, [0.088, 0.0095, 0.021], [0.0815, 0.0095, 0.044], 0.0012, 0.001), 0.005);
  // nose
  d = smin(d, cone(x, y, z, [0.085, 0.019, 0], [0.111, -0.032, 0], 0.0078, 0.0095), 0.017);
  d = smin(d, ell(x, y, z, 0.1115, -0.0345, 0, 0.0115, 0.0095, 0.0105), 0.01);
  d = smin(d, ell(x, y, az, 0.0985, -0.038, 0.0125, 0.0115, 0.0075, 0.0065), 0.007);
  d = smax(d, -ell(x, y, az, 0.103, -0.0462, 0.0078, 0.007, 0.0045, 0.0038), 0.004);
  // lips
  d = smin(d, ell(x, y, z, 0.082, -0.066, 0, 0.018, 0.017, 0.03), 0.016);
  d = smin(d, ell(x, y - az * 0.1, z, 0.0895, -0.0615, 0, 0.0095, 0.0046, 0.022), 0.008);
  d = smin(d, ell(x, y - az * 0.14, z, 0.0885, -0.0725, 0, 0.0095, 0.0056, 0.0185), 0.008);
  // neck
  d = smin(d, cone(x, y, z, [-0.016, -0.07, 0], [-0.034, -0.24, 0], 0.053, 0.058), 0.03);
  return d;
}
function hairL(x, y, z) {
  const az = abs(z);
  let d = ell(x, y, z, -0.018, 0.037, 0, 0.108, 0.112, 0.088);
  d = d + 0.006 * exp(-pow(z / 0.007, 2)) * sstep(0.05, 0.12, y);
  // long hair falling behind the ears onto the shoulders
  let h = cone(x, y, az, [-0.018, 0.03, 0.068], [-0.028, -0.1, 0.078], 0.034, 0.04);
  h = smin(h, cone(x, y, az, [-0.028, -0.1, 0.078], [0.022, -0.225, 0.092], 0.04, 0.026), 0.03);
  h = smin(h, cone(x, y, z, [-0.06, 0.0, 0], [-0.088, -0.2, 0], 0.075, 0.062), 0.05);
  h = smin(h, cone(x, y, az, [-0.06, -0.06, 0.045], [-0.075, -0.23, 0.062], 0.05, 0.034), 0.04);
  d = smin(d, h, 0.035);
  const a = atan2(z, x + 0.03);
  d -= (0.0045 * sin(a * 19 + 2.4 * sin(y * 15 + a * 2)) + 0.002 * sin(a * 37 + 3 * sin(y * 11))) * sstep(0.09, 0.0, y) + 0.0022 * sin(x * 150 + 2 * sin(z * 30)) * sstep(0.05, 0.1, y);
  // the opening for the face
  const face = ell(x, y, z, 0.112, -0.022, 0, 0.088, 0.098, 0.0565 + 0.012 * sstep(0.0, -0.09, y));
  d = smax(d, -face, 0.01);
  // beard
  let b = cone(x, y, az, [0.022, -0.018, 0.0615], [0.036, -0.078, 0.053], 0.012, 0.0215);
  b = smin(b, cone(x, y, az, [0.036, -0.078, 0.053], [0.068, -0.124, 0.012], 0.021, 0.03), 0.022);
  b = smin(b, ell(x, y, z, 0.066, -0.136, 0, 0.034, 0.038, 0.034), 0.022);
  b = smin(b, cone(x, y, az, [0.1, -0.0515, 0.004], [0.079, -0.064, 0.033], 0.0062, 0.008), 0.008);  // moustache
  b = smin(b, cone(x, y, az, [0.079, -0.064, 0.033], [0.068, -0.098, 0.032], 0.0085, 0.016), 0.012);
  b = smin(b, ell(x, y, z, 0.083, -0.094, 0, 0.0165, 0.013, 0.02), 0.012);
  b = smax(b, -ell(x, y - az * 0.1, z, 0.105, -0.0688, 0, 0.024, 0.0062, 0.019), 0.004);
  b -= 0.002 * sin(atan2(z, x - 0.01) * 34 + 4 * sin(y * 40));
  return min(d, b);
}
const face = (x, y, z) => faceL(x - HC[0], y - HC[1], z), hair = (x, y, z) => hairL(x - HC[0], y - HC[1], z);

// ---- a hand: wrist at the origin, fingers along +x, back of the hand up (+y), thumb toward +z
const FING = [[0.03, 0.001, 0.078, 0.0088], [0.0105, 0.004, 0.087, 0.0091], [-0.0095, 0.003, 0.081, 0.0086], [-0.0275, -0.001, 0.063, 0.0076]];
function handL(x, y, z) {
  let d = cone(x, y, z, [-0.04, 0, 0], [0.012, 0.001, 0], 0.0255, 0.024);
  d = smin(d, ell(x, y, z, 0.052, 0.001, 0.002, 0.052, 0.0165, 0.043), 0.02);
  d = smin(d, ell(x, y, z, 0.035, -0.008, 0.026, 0.036, 0.0145, 0.018), 0.014);
  FING.forEach(([fz, fy, len, r], i) => {
    const s = (fz - 0.001) * 0.22, A = [0.09 - abs(i - 1) * 0.004, fy + 0.002, fz];
    const c1 = 0.24 + i * 0.05, c2 = 0.62 + i * 0.08, c3 = 0.95 + i * 0.08, l = [len * 0.46, len * 0.31, len * 0.24];
    const B = [A[0] + l[0] * cos(c1), A[1] - l[0] * sin(c1), A[2] + s * 0.35], C = [B[0] + l[1] * cos(c2), B[1] - l[1] * sin(c2), B[2] + s * 0.1], D = [C[0] + l[2] * cos(c3), C[1] - l[2] * sin(c3), C[2]];
    let f = cone(x, y, z, A, B, r * 1.04, r); f = smin(f, cone(x, y, z, B, C, r * 1.03, r * 0.92), 0.003); f = smin(f, cone(x, y, z, C, D, r * 0.94, r * 0.8), 0.003);
    d = i === 0 ? smin(d, f, 0.009) : smin(d, f, 0.0045);
    d = smin(d, sph(x, y, z, A[0] - 0.003, A[1] + 0.005, A[2], r * 0.92), 0.009);
  });
  let t = cone(x, y, z, [0.02, -0.007, 0.024], [0.056, -0.013, 0.051], 0.0145, 0.0115);
  t = smin(t, cone(x, y, z, [0.056, -0.013, 0.051], [0.088, -0.017, 0.062], 0.0108, 0.0098), 0.004);
  t = smin(t, cone(x, y, z, [0.088, -0.017, 0.062], [0.108, -0.021, 0.063], 0.0098, 0.0076), 0.004);
  return smin(d, t, 0.012);
}
const bodyS = (x, y, z) => min(tunic(x, y, z), mantle(x, y, z), sleeve(x, y, z), belt(x, y, z), feet(x, y, z));
const shepAll = (x, y, z) => min(bodyS(x, y, z), face(x, y, z), hair(x, y, z));

const SB = [
  { n: "root", p: -1, at: [0, 0.95, 0], seg: [[0, 1.0, 0], [0, 0.55, 0]], r: 0.05, soft: 0.12 },
  { n: "chest", p: 0, at: [0, 1.06, 0], seg: [[0, 1.14, 0], [0, 1.42, 0]], r: 0.06, soft: 0.06 },
  { n: "neck", p: 1, at: [-0.02, 1.47, 0], seg: [[-0.02, 1.49, 0], [-0.01, 1.54, 0]], r: 0.03, soft: 0.02 },
  { n: "head", p: 2, at: [-0.005, 1.56, 0], seg: [[0.0, 1.58, 0], [0.01, 1.74, 0]], r: 0.05, soft: 0.02 },
];
for (const [s, z] of [["L", -1], ["R", 1]]) {
  const i = SB.length, m = (p) => [p[0], p[1], p[2] * z];
  SB.push({ n: "arm" + s, p: 1, at: m([0, 1.435, 0.165]), seg: [m([0, 1.4, 0.2]), m(EL)], r: 0.03, soft: 0.03, side: z });
  SB.push({ n: "fore" + s, p: i, at: m(EL), seg: [m([-0.005, 1.17, 0.355]), m(WR)], r: 0.03, soft: 0.02, side: z });
  SB.push({ n: "hand" + s, p: i + 1, at: m(WR), side: z });
  SB.push({ n: "leg" + s, p: 0, at: [0, 0.92, 0.09 * z], seg: [[0.02, 0.42, 0.1 * z], [0.02, 0.05, 0.1 * z]], r: 0.05, soft: 0.07, side: z });
}
const shepOk = (b, x, y, z) => !(b.side && b.side * z < -0.03) && !(/arm|fore/.test(b.n) && abs(z) < 0.12);
const CREAM = [226, 212, 184], BROWN = [158, 131, 96], BROWN2 = [172, 145, 109], ROPE = [104, 74, 50], SKIN = [221, 176, 146];
function paintShep(x, y, z) {
  const ds = [tunic(x, y, z), mantle(x, y, z), sleeve(x, y, z), belt(x, y, z), feet(x, y, z)], i = ds.indexOf(min(...ds));
  const n = 0.5 + 0.5 * noise(x * 7, y * 5, z * 7);
  if (i === 3) return { c: ROPE, rough: 0.85, cloth: 1 };
  if (i === 4) return feetMat(x, y, z) ? { c: [86, 56, 36], rough: 0.7 } : { c: SKIN, rough: 0.6, sss: 0.6 };
  let c = i === 0 ? mix3(CREAM, [212, 195, 164], n) : mix3(BROWN, BROWN2, n);
  c = mix3(c, [96, 76, 54], 0.4 * sstep(0.4, 0.08, y));                         // dusty hem
  return { c, rough: 0.93, cloth: 1 };
}
const HAIR = [78, 57, 40];
function paintFace(wx, wy, wz) {
  const x = wx - HC[0], y = wy - HC[1], az = abs(wz);
  let c = mix3(SKIN, [228, 186, 158], 0.5 + 0.5 * noise(x * 40, y * 40, wz * 40) * 0.6);
  c = mix3(c, [208, 128, 104], 0.4 * sstep(0.034, 0.01, hypot(x - 0.068, y + 0.026, az - 0.042)));
  c = mix3(c, [206, 128, 104], 0.35 * sstep(0.02, 0.006, hypot(x - 0.112, y + 0.035, az)));
  const lip = sstep(1.15, 0.8, hypot((y + 0.0672 - az * 0.12) / 0.0098, az / 0.0245)) * (x > 0.08 ? 1 : 0); c = mix3(c, [178, 108, 92], lip * 0.65);
  const bx = (az - 0.031) / 0.0215, by = y - 0.0235 + 0.007 * bx * bx - 0.002 * bx; if (x > 0.05) c = mix3(c, HAIR, 0.72 * sstep(1.05, 0.6, abs(bx)) * sstep(0.0056, 0.0018, abs(by)));
  if (x > 0.06) c = mix3(c, [44, 28, 22], 0.92 * sstep(0.0032, 0.0014, abs(y + 0.0062 - 0.004 * pow((az - 0.031) / 0.014, 2))) * sstep(0.0145, 0.011, abs(az - 0.0315)));
  if (x > 0.06) c = mix3(c, [150, 100, 80], 0.4 * sstep(0.017, 0.009, hypot((y - 0.007) * 1.4, az - 0.031)));
  return { c, rough: 0.55, sss: 0.75 };
}
function paintHair(wx, wy, wz) {
  const x = wx - HC[0], y = wy - HC[1], az = abs(wz), n = 0.5 + 0.5 * noise(wx * 60, wy * 6, wz * 60);
  const beard = x > 0.03 && y < -0.015 && az < 0.075 && y > -0.19;
  const c = mix3(HAIR, beard ? [108, 80, 54] : [122, 92, 62], n * 0.75);
  const lip = beard && x > 0.075 && y > -0.1;
  const brow = x > 0.03 && y > 0.0 ? sstep(0.078, 0.03, x) : 1;
  return { c, fur: (lip ? 0.004 : beard ? 0.0085 : 0.0095) * (0.15 + 0.85 * brow), rough: 0.55 };
}

// ================================================================= write
const headOnly = (b) => /neck|head/.test(b.n), HB = [{ n: "x", seg: [[0, 0, 0], [0.1, 0, 0]] }];
const JOBS = [
  () => finish(mesh(lambBody, [-0.41, -0.02, -0.17], [0.4, 0.68, 0.17], 0.0065, "lambBody", 5200), LB, paintBody, lambAll, 0.11, (b, x, y, z) => sideOk(b, x, y, z) && !/ear/.test(b.n)),
  () => finish(mesh(lambHead, [0.2, 0.44, -0.19], [0.54, 0.68, 0.19], 0.0028, "lambHead", 6000), LB, paintHead, lambHead, 0.05, (b, x, y, z) => /neck|head|ear/.test(b.n) && sideOk(b, x, y, z) && !(/ear/.test(b.n) && abs(z) < 0.045)),
  () => finish(mesh(bodyS, [-0.33, -0.01, -0.63], [0.33, 1.58, 0.63], 0.0095, "shepBody", 17000), SB, paintShep, shepAll, 0.16, shepOk),
  () => finish(mesh((x, y, z) => smax(face(x, y, z), 1.47 - y, 0.01), [-0.12, 1.46, -0.1], [0.15, 1.82, 0.1], 0.0027, "shepFace", 9000), SB, paintFace, shepAll, 0.05, headOnly),
  () => finish(mesh(hair, [-0.2, 1.38, -0.16], [0.14, 1.84, 0.16], 0.0045, "shepHair", 7000), SB, paintHair, shepAll, 0.07, headOnly),
  () => finish(mesh(handL, [-0.07, -0.09, -0.06], [0.2, 0.04, 0.09], 0.0026, "hand", 2600), HB, (x, y, z) => ({ c: mix3(SKIN, [206, 134, 108], 0.5 * sstep(0.12, 0.17, x) + 0.2), rough: 0.55, sss: 0.7 }), handL, 0.03),
];
if (!isMainThread) { parentPort.postMessage(JOBS[workerData]()); process.exit(0); }
const out = await Promise.all(JOBS.map((_, i) => new Promise((ok, no) => { const w = new Worker(new URL(import.meta.url), { workerData: i }); w.on("message", ok); w.on("error", no); })));

const head = { eye: { c: fromHead(...EYE), r: EYE_R }, bones: { lamb: LB.map(({ n, p, at }) => ({ n, p, at })), shep: SB.map(({ n, p, at }) => ({ n, p, at })) }, meshes: [] }, bufs = [];
let off = 0; const push = (b) => { const u = Buffer.from(b.buffer, b.byteOffset, b.byteLength), pad = (4 - (u.length % 4)) % 4, o = off; bufs.push(u, Buffer.alloc(pad)); off += u.length + pad; return o; };
for (const m of out) {
  const n = m.P.length / 3, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (let i = 0; i < n * 3; i++) { lo[i % 3] = min(lo[i % 3], m.P[i]); hi[i % 3] = max(hi[i % 3], m.P[i]); }
  const p = new Uint16Array(n * 3), nn = new Int8Array(n * 3);
  for (let i = 0; i < n * 3; i++) { p[i] = Math.round(((m.P[i] - lo[i % 3]) / (hi[i % 3] - lo[i % 3])) * 65535); nn[i] = Math.round(m.N[i] * 127); }
  head.meshes.push({ name: m.name, n, t: m.I.length, lo, hi, p: push(p), nn: push(nn), c: push(m.C), x: push(m.X), j: push(m.J), w: push(m.W), i: push(n < 65536 ? new Uint16Array(m.I) : new Uint32Array(m.I)) });
}
const js = Buffer.from(JSON.stringify(head)), jp = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 32)]), h4 = Buffer.alloc(4); h4.writeUInt32LE(jp.length);
writeFileSync(new URL("../world/models.bin", import.meta.url), Buffer.concat([h4, jp, ...bufs]));
console.log("models.bin", ((off + jp.length) / 1024).toFixed(0) + " KB");
