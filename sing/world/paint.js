// Pictures made in code at load time: ground, bark, leaves, needles, ferns, petals. Nothing is downloaded.
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js";
export function rng(seed) { let s = seed | 0 || 1; return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const cv = (w, h = w) => { const c = document.createElement("canvas"); c.width = w; c.height = h; const x = c.getContext("2d", { willReadFrequently: true }); return [c, x]; };
const hsl = (h, s, l, a = 1) => `hsla(${h.toFixed(1)},${s.toFixed(1)}%,${l.toFixed(1)}%,${a})`;
function tex(c, o = {}) {
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = o.data ? THREE.NoColorSpace : THREE.SRGBColorSpace; t.anisotropy = o.aniso || 4; return t;
}
// cut-out pictures: colour bleeds past the edges so far-away leaves don't get dark outlines
function cutout(c, x, avg) {
  const w = c.width, h = c.height, im = x.getImageData(0, 0, w, h), d = im.data;
  for (let i = 0; i < d.length; i += 4) { const a = d[i + 3] / 255; if (a < 0.9) { const k = Math.min(1, a * 1.1); for (let q = 0; q < 3; q++) d[i + q] = d[i + q] * k + avg[q] * (1 - k); } }
  const f = new Uint8Array(d.length), r = w * 4; for (let y = 0; y < h; y++) f.set(d.subarray(y * r, y * r + r), (h - 1 - y) * r);
  const t = new THREE.DataTexture(f, w, h, THREE.RGBAFormat); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true; return t;
}
// draw something so it wraps round the edges and tiles
function tiled(x, n, px, py, r, fn) { for (const ox of [0, px < r ? n : px > n - r ? -n : null]) for (const oy of [0, py < r ? n : py > n - r ? -n : null]) if (ox !== null && oy !== null) { x.save(); x.translate(px + ox, py + oy); fn(); x.restore(); } }

function leafShape(x, l, w) { x.beginPath(); x.moveTo(0, 0); x.bezierCurveTo(w, -l * 0.25, w * 0.9, -l * 0.7, 0, -l); x.bezierCurveTo(-w * 0.9, -l * 0.7, -w, -l * 0.25, 0, 0); x.closePath(); }

export function groundGrass() {
  const n = 512, [c, x] = cv(n), r = rng(3); x.fillStyle = "#3d4a1f"; x.fillRect(0, 0, n, n);
  for (let i = 0; i < 9000; i++) { const px = r() * n, py = r() * n, l = 8 + r() * 18, a = r() * 6.28; x.lineWidth = 0.8 + r() * 1.5; x.strokeStyle = hsl(68 + r() * 34, 32 + r() * 26, 17 + (i / 9000) * 16 + r() * 13, 0.85); tiled(x, n, px, py, 30, () => { x.rotate(a); x.beginPath(); x.moveTo(0, 0); x.quadraticCurveTo(l * 0.5, l * 0.25, l, 0); x.stroke(); }); }
  for (let i = 0; i < 260; i++) { x.strokeStyle = hsl(44, 38, 48 + r() * 14, 0.6); x.lineWidth = 1; tiled(x, n, r() * n, r() * n, 26, () => { x.rotate(r() * 6.28); x.beginPath(); x.moveTo(0, 0); x.lineTo(10 + r() * 14, 2); x.stroke(); }); }
  return tex(c, { aniso: 8 });
}
export function groundLitter() {
  const n = 512, [c, x] = cv(n), r = rng(9); x.fillStyle = "#2b2016"; x.fillRect(0, 0, n, n);
  for (let i = 0; i < 2600; i++) {
    const px = r() * n, py = r() * n, k = i / 2600, l = 13 + r() * 17, w = l * (0.28 + r() * 0.16), a = r() * 6.28, h = r() < 0.12 ? 70 + r() * 20 : 20 + r() * 20, li = 13 + k * 15 + r() * 12;
    tiled(x, n, px, py, 34, () => { x.rotate(a); x.save(); x.translate(1.6, 2); leafShape(x, l, w); x.fillStyle = "rgba(10,6,3,.45)"; x.fill(); x.restore(); leafShape(x, l, w); const g = x.createLinearGradient(-w, 0, w, 0); g.addColorStop(0, hsl(h, 38, li * 0.8)); g.addColorStop(0.5, hsl(h, 42, li * 1.15)); g.addColorStop(1, hsl(h, 38, li * 0.7)); x.fillStyle = g; x.fill(); x.strokeStyle = hsl(h, 30, li * 0.5, 0.7); x.lineWidth = 0.7; x.beginPath(); x.moveTo(0, 0); x.lineTo(0, -l); x.stroke(); });
  }
  for (let i = 0; i < 130; i++) { const l = 20 + r() * 50, a = r() * 6.28; tiled(x, n, r() * n, r() * n, 70, () => { x.rotate(a); x.strokeStyle = "rgba(12,8,4,.5)"; x.lineWidth = 2.6; x.beginPath(); x.moveTo(0, 2); x.lineTo(l, 3); x.stroke(); x.strokeStyle = hsl(26, 22, 24 + r() * 16); x.lineWidth = 1.8; x.beginPath(); x.moveTo(0, 0); x.quadraticCurveTo(l * 0.5, 4, l, 0); x.stroke(); }); }
  return tex(c, { aniso: 8 });
}
export function groundDirt() {
  const n = 512, [c, x] = cv(n), r = rng(21); x.fillStyle = "#75593c"; x.fillRect(0, 0, n, n);
  for (let i = 0; i < 700; i++) { const R = 10 + r() * 50, l = 22 + r() * 22; tiled(x, n, r() * n, r() * n, 60, () => { const g = x.createRadialGradient(0, 0, 0, 0, 0, R); g.addColorStop(0, hsl(29 + r() * 7, 30, l, 0.2)); g.addColorStop(1, hsl(29, 30, l, 0)); x.fillStyle = g; x.fillRect(-R, -R, 2 * R, 2 * R); }); }
  for (let i = 0; i < 5200; i++) { const s = r(); x.fillStyle = hsl(30 + r() * 8, 18 + r() * 14, 16 + r() * 42, 0.6); x.fillRect(r() * n, r() * n, 1 + s * 1.6, 1 + s * 1.6); }
  for (let i = 0; i < 260; i++) { const R = 1.8 + Math.pow(r(), 4) * 9, a = r() * 6.28, l = 34 + r() * 20, q = 0.65 + r() * 0.3; tiled(x, n, r() * n, r() * n, 14, () => { x.rotate(a); x.fillStyle = "rgba(20,12,6,.45)"; x.beginPath(); x.ellipse(R * 0.18, R * 0.3, R * 1.1, R * q * 1.1, 0, 0, 7); x.fill(); const g = x.createRadialGradient(-R * 0.3, -R * 0.35, 0, 0, 0, R * 1.1); g.addColorStop(0, hsl(34, 12, l + 14)); g.addColorStop(1, hsl(30, 14, l - 12)); x.fillStyle = g; x.beginPath(); x.ellipse(0, 0, R, R * q, 0, 0, 7); x.fill(); }); }
  return tex(c, { aniso: 8 });
}
export function rockTex() {
  const n = 512, [c, x] = cv(n), r = rng(33); x.fillStyle = "#86807a"; x.fillRect(0, 0, n, n);
  for (let i = 0; i < 1500; i++) { const R = 6 + Math.pow(r(), 2) * 80, l = r() < 0.5 ? 28 + r() * 12 : 56 + r() * 18; tiled(x, n, r() * n, r() * n, 90, () => { const g = x.createRadialGradient(0, 0, 0, 0, 0, R); g.addColorStop(0, hsl(28 + r() * 20, 5 + r() * 8, l, 0.17)); g.addColorStop(1, hsl(30, 6, l, 0)); x.fillStyle = g; x.fillRect(-R, -R, 2 * R, 2 * R); }); }
  for (let i = 0; i < 9000; i++) { x.fillStyle = hsl(30, 6, r() < 0.5 ? 18 + r() * 14 : 66 + r() * 22, 0.32); const s = 0.8 + r() * 1.8; x.fillRect(r() * n, r() * n, s, s); }
  for (let i = 0; i < 26; i++) { let a = r() * 6.28, px = 0, py = 0; const pts = [[0, 0]], m = 10 + r() * 20; for (let k = 0; k < m; k++) { a += (r() - 0.5) * 0.9; px += Math.cos(a) * 6; py += Math.sin(a) * 6; pts.push([px, py]); } const X = r() * n, Y = r() * n; for (const [col, o, w] of [["rgba(210,205,198,.35)", 1.2, 1.4], ["rgba(28,24,20,.6)", 0, 1.4]]) tiled(x, n, X, Y, 190, () => { x.strokeStyle = col; x.lineWidth = w; x.beginPath(); pts.forEach((p, k) => (k ? x.lineTo(p[0] + o, p[1] + o) : x.moveTo(o, o))); x.stroke(); }); }
  for (let i = 0; i < 90; i++) { const R = 3 + r() * 11; x.globalAlpha = 0.35; tiled(x, n, r() * n, r() * n, 20, () => { x.fillStyle = r() < 0.6 ? "#a9ab8d" : "#b89a5b"; for (let k = 0; k < 9; k++) { x.beginPath(); x.arc((r() - 0.5) * R * 1.4, (r() - 0.5) * R * 1.4, R * 0.35 * r(), 0, 7); x.fill(); } }); x.globalAlpha = 1; }
  return tex(c);
}
export function barkTex(kind) {
  const w = 256, h = 512, [c, x] = cv(w, h), r = rng(kind === "birch" ? 5 : 11);
  if (kind === "birch") {
    x.fillStyle = "#d9d3c6"; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) { x.fillStyle = hsl(34, 14, 62 + r() * 32, 0.25); x.fillRect(r() * w - 30, r() * h, 20 + r() * 90, 1 + r() * 3); }
    for (let i = 0; i < 120; i++) { x.fillStyle = hsl(24, 14, 14 + r() * 18, 0.85); const q = Math.pow(r(), 3); x.beginPath(); x.ellipse(r() * w, r() * h, 5 + q * 34, 0.8 + q * 5, (r() - 0.5) * 0.12, 0, 7); x.fill(); }
  } else {
    x.fillStyle = "#3a2c21"; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 1500; i++) { const X = r() * w, Y = r() * h, l = 18 + r() * 66, W = 2.5 + r() * 6, k = i / 1500, li = 17 + k * 17 + r() * 9; for (const oy of [0, Y + l > h ? -h : 0]) for (const ox of [0, X > w - 14 ? -w : 0]) { x.fillStyle = "rgba(14,9,6,.5)"; x.beginPath(); x.ellipse(X + ox + 1.6, Y + oy + l / 2, W * 0.62, l / 2, (r() - 0.5) * 0.1, 0, 7); x.fill(); x.fillStyle = hsl(26 + r() * 10, 16 + r() * 10, li); x.beginPath(); x.ellipse(X + ox, Y + oy + l / 2, W * 0.5, l / 2 - 1, (r() - 0.5) * 0.12, 0, 7); x.fill(); } }
    for (let i = 0; i < 60; i++) { x.fillStyle = "rgba(112,126,78,.13)"; x.beginPath(); x.ellipse(r() * w, r() * h, 6 + r() * 20, 10 + r() * 30, 0, 0, 7); x.fill(); }
  }
  return tex(c);
}
export function ringsTex() {
  const n = 256, [c, x] = cv(n), r = rng(8); x.fillStyle = "#b58d5c"; x.fillRect(0, 0, n, n); x.translate(128, 128);
  for (let i = 124; i > 2; i -= 2.6 + r() * 2.5) { x.strokeStyle = hsl(28, 40, 32 + r() * 22, 0.75); x.lineWidth = 0.8 + r() * 1.6; x.beginPath(); for (let a = 0; a <= 6.3; a += 0.15) { const q = i + 2.5 * Math.sin(a * 3 + 1) + 1.6 * Math.sin(a * 7); a ? x.lineTo(q * Math.cos(a), q * Math.sin(a)) : x.moveTo(q, 0); } x.closePath(); x.stroke(); }
  for (let i = 0; i < 9; i++) { const a = r() * 6.28; x.strokeStyle = "rgba(60,36,18,.7)"; x.lineWidth = 1.4; x.beginPath(); x.moveTo(8 * Math.cos(a), 8 * Math.sin(a)); x.lineTo(90 * Math.cos(a + 0.1), 90 * Math.sin(a + 0.1)); x.stroke(); }
  x.strokeStyle = "#3b2a1c"; x.lineWidth = 12; x.beginPath(); x.arc(0, 0, 124, 0, 7); x.stroke(); return tex(c);
}
// a spray of leaves on a twig
export function leafSpray(kind) {
  const n = 512, [c, x] = cv(n), r = rng(kind === "birch" ? 71 : 45), birch = kind === "birch"; x.lineCap = "round";
  const H = birch ? 78 : 88, leaf = (X, Y, a, l, k) => {
    const w = l * (birch ? 0.42 : 0.34), h = H + (r() - 0.5) * 20, s = 38 + r() * 16, L = (birch ? 27 : 20) + k * 14 + r() * 8;
    x.save(); x.translate(X, Y); x.rotate(a); leafShape(x, l, w); const g = x.createLinearGradient(-w * 0.8, 0, w * 0.8, 0); g.addColorStop(0, hsl(h, s, L * 0.82)); g.addColorStop(0.49, hsl(h, s, L * 1.02)); g.addColorStop(0.51, hsl(h, s, L * 1.22)); g.addColorStop(1, hsl(h, s, L)); x.fillStyle = g; x.fill();
    x.strokeStyle = hsl(h - 8, s * 0.8, L * 1.5, 0.6); x.lineWidth = 1; x.beginPath(); x.moveTo(0, 0); x.lineTo(0, -l * 0.93); for (let q = 1; q < 5; q++) { x.moveTo(0, -l * q * 0.18); x.lineTo(w * 0.5, -l * (q * 0.18 + 0.14)); x.moveTo(0, -l * q * 0.18); x.lineTo(-w * 0.5, -l * (q * 0.18 + 0.14)); } x.stroke(); x.restore();
  };
  const twigs = []; const grow = (X, Y, a, l, d) => { const m = 7; for (let i = 0; i < m; i++) { const nx = X + Math.sin(a) * (l / m), ny = Y - Math.cos(a) * (l / m); x.strokeStyle = hsl(28, 24, 18); x.lineWidth = 1 + d * 1.5; x.beginPath(); x.moveTo(X, Y); x.lineTo(nx, ny); x.stroke(); X = nx; Y = ny; a += (r() - 0.5) * 0.22; twigs.push([X, Y, a, d]); if (d > 0 && i < m - 1) grow(X, Y, a + (i % 2 ? 1 : -1) * (0.55 + r() * 0.45), l * (0.34 + 0.16 * r()), d - 1); } };
  grow(256, 500, 0, 380, 2);
  for (const k of [0, 0.5, 1]) for (const t of twigs) if (t[3] < 2 && r() < (birch ? 0.42 : 0.5)) leaf(t[0], t[1], t[2] + (r() - 0.5) * 2.6, (birch ? 25 : 34) * (0.75 + r() * 0.5), k);
  return cutout(c, x, birch ? [104, 122, 48] : [70, 92, 34]);
}
export function needleSpray() {
  const n = 512, [c, x] = cv(n), r = rng(17); x.lineCap = "round";
  const twig = (X, Y, a, l) => { const m = Math.max(4, l / 7) | 0; const q = []; for (let i = 0; i < m; i++) { q.push([X, Y, a, i / m]); X += Math.sin(a) * (l / m); Y -= Math.cos(a) * (l / m); a += (r() - 0.5) * 0.06; } x.strokeStyle = "#4a3523"; x.lineWidth = 2.6; x.beginPath(); q.forEach((p, i) => (i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1]))); x.stroke(); for (const p of q) for (let k = 0; k < 7; k++) { const s = k % 2 ? 1 : -1, b = p[2] + s * (0.45 + r() * 0.6), L = 13 + r() * 8; x.strokeStyle = hsl(92 + r() * 30, 28 + r() * 14, 18 + p[3] * 11 + r() * 16); x.lineWidth = 1.5 + r() * 0.8; x.beginPath(); x.moveTo(p[0], p[1]); x.lineTo(p[0] + Math.sin(b) * L, p[1] - Math.cos(b) * L); x.stroke(); } };
  for (let i = 0; i < 16; i++) { const t = i / 16, Y = 490 - t * 420, l = (1 - t) * 215 * (0.8 + r() * 0.3) + 22; twig(256, Y, 0.95 + r() * 0.2, l); twig(256, Y - 9, -0.95 - r() * 0.2, l); }
  twig(256, 505, 0, 480);
  return cutout(c, x, [58, 74, 36]);
}
export function fernFrond() {
  const w = 256, h = 512, [c, x] = cv(w, h), r = rng(29);
  x.strokeStyle = "#5c6b2c"; x.lineWidth = 4; x.beginPath(); x.moveTo(128, 512); x.lineTo(128, 10); x.stroke();
  for (let i = 0; i < 34; i++) { const t = i / 34, y = 490 - t * 478, l = 112 * Math.pow(Math.sin(Math.PI * (0.14 + 0.86 * (1 - t)) * 0.62), 1.1) * (1 - t * 0.55); for (const s of [-1, 1]) { x.save(); x.translate(128, y); x.rotate(s * (1.2 - t * 0.35)); for (let k = 0; k < 13; k++) { const u = k / 13, L = l * 0.2 * (1 - u * 0.75) + 2; for (const q of [-1, 1]) { x.save(); x.translate(0, -l * u); x.rotate(q * 1.15); leafShape(x, L, L * 0.34 + 1); x.fillStyle = hsl(82 + r() * 16, 42 + r() * 10, 21 + t * 9 + r() * 9 + (q === s ? 4 : 0)); x.fill(); x.restore(); } } x.strokeStyle = "#6f8036"; x.lineWidth = 1.4; x.beginPath(); x.moveTo(0, 0); x.lineTo(0, -l); x.stroke(); x.restore(); } }
  return cutout(c, x, [74, 98, 36]);
}
// four wild flowers side by side: daisy, poppy, bluebell, buttercup
export function wildflowers() {
  const [c, x] = cv(512, 256), r = rng(51);
  const stem = (X, y, bend) => { x.strokeStyle = "#5d7d32"; x.lineWidth = 3; x.beginPath(); x.moveTo(X, 256); x.quadraticCurveTo(X + bend, 170, X, y); x.stroke(); for (const s of [-1, 1]) { x.save(); x.translate(X + bend * 0.4, 205 + s * 12); x.rotate(s * 0.7); leafShape(x, 40, 7); x.fillStyle = "#55792f"; x.fill(); x.restore(); } };
  stem(64, 60, 6); x.save(); x.translate(64, 52); x.scale(1, 0.72); for (let k = 0; k < 2; k++) for (let i = 0; i < 17; i++) { x.save(); x.rotate((i / 17) * 6.283 + k * 0.18); leafShape(x, 46 - k * 5, 8.5); x.fillStyle = k ? "#fdfcf6" : "#dcdccf"; x.fill(); x.restore(); } let g = x.createRadialGradient(-4, -4, 1, 0, 0, 15); g.addColorStop(0, "#ffd84a"); g.addColorStop(1, "#c98a12"); x.fillStyle = g; x.beginPath(); x.arc(0, 0, 14, 0, 7); x.fill(); x.restore();
  stem(192, 70, -8); x.save(); x.translate(192, 56); for (const [a, s, l] of [[-0.9, 1, 36], [0.9, 1, 36], [0, 1.15, 40], [3.1, 0.9, 28]]) { x.save(); x.rotate(a); x.scale(s, 1); leafShape(x, l + 6, 32); g = x.createRadialGradient(0, 0, 3, 0, -10, 44); g.addColorStop(0, "#5e0d0a"); g.addColorStop(0.35, "#c22a1a"); g.addColorStop(1, "#e8573a"); x.fillStyle = g; x.fill(); x.restore(); } x.fillStyle = "#1d1410"; x.beginPath(); x.arc(0, 0, 7, 0, 7); x.fill(); x.restore();
  stem(320, 30, 10); for (let i = 0; i < 9; i++) { x.save(); x.translate(320 + (i % 2 ? 13 : -13) * (1 - i * 0.05), 118 - i * 11); x.rotate((i % 2 ? -1 : 1) * 2.5); leafShape(x, 27 - i, 10); x.fillStyle = hsl(236 + r() * 18, 48, 48 + r() * 16); x.fill(); x.restore(); }
  stem(448, 64, -5); x.save(); x.translate(448, 56); x.scale(1, 0.75); for (let i = 0; i < 5; i++) { x.save(); x.rotate((i / 5) * 6.283); leafShape(x, 30, 19); g = x.createLinearGradient(0, 0, 0, -30); g.addColorStop(0, "#c98f08"); g.addColorStop(1, "#ffd92e"); x.fillStyle = g; x.fill(); x.restore(); } x.fillStyle = "#b5820c"; x.beginPath(); x.arc(0, 0, 6, 0, 7); x.fill(); x.restore();
  return cutout(c, x, [98, 118, 58]);
}
// gentle tiling noise, used for patches of colour, tall and short grass, and ripples
export function softNoise() {
  const n = 256, d = new Uint8Array(n * n * 4), r = rng(61), oct = [4, 8, 16, 32].map((c) => [c, Array.from({ length: c * c }, r)]), s = (t) => t * t * (3 - 2 * t);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) for (let ch = 0; ch < 3; ch++) { let v = 0, a = 0.5; for (const [c, g] of oct) { const fx = (x / n) * c, fy = (y / n) * c, i = fx | 0, j = fy | 0, u = s(fx - i), w = s(fy - j), q = (p, o) => g[(((j + o + ch * 3) % c) * c + ((i + p + ch) % c))]; v += a * ((q(0, 0) * (1 - u) + q(1, 0) * u) * (1 - w) + (q(0, 1) * (1 - u) + q(1, 1) * u) * w); a *= 0.5; } d[(y * n + x) * 4 + ch] = 255 * Math.min(1, Math.max(0, 0.23 + (v - 0.47) * 0.62)); d[(y * n + x) * 4 + 3] = 255; }
  const t = new THREE.DataTexture(d, n, n, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}
export function glowDot() { const [c, x] = cv(64); const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.25, "rgba(255,250,230,.55)"); g.addColorStop(1, "rgba(255,240,200,0)"); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return tex(c); }
