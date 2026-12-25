// Trees, bushes, ferns, rocks, logs, fences: shapes grown in code, and the materials they use.
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js";
import * as Paint from "./paint.js";
const { sin, cos, PI, max, min, abs, hypot, pow, atan2 } = Math;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x), lerp = (a, b, t) => a + (b - a) * t;

// collects triangles; `shade` is baked darkness (1 = open air)
export class Build {
  constructor() { this.p = []; this.n = []; this.u = []; this.c = []; this.i = []; }
  v(p, n, u, v, c = 1) { this.p.push(p.x, p.y, p.z); this.n.push(n.x, n.y, n.z); this.u.push(u, v); this.c.push(c, c, c); return this.p.length / 3 - 1; }
  tube(pts, rad, seg, vRep = 1, shade = () => 1, bump = 0, r = Math.random) {
    let ref = V(0, 0, 1), prev = null, len = 0; const seeds = [r() * 9, r() * 9];
    pts.forEach((q, k) => {
      const t = (pts[k + 1] || q).clone().sub(pts[k - 1] || q).normalize(), a = V().crossVectors(t, abs(t.dot(ref)) > 0.95 ? V(1, 0, 0) : ref).normalize(), b = V().crossVectors(t, a); if (k) len += q.distanceTo(pts[k - 1]);
      const row = []; for (let s = 0; s <= seg; s++) { const w = (s / seg) * PI * 2, n = a.clone().multiplyScalar(cos(w)).addScaledVector(b, sin(w)), R = rad(k / (pts.length - 1), w) * (1 + bump * (sin(w * 3 + seeds[0] + len * 2) * 0.6 + sin(w * 5 + seeds[1] - len * 3) * 0.4)); row.push(this.v(q.clone().addScaledVector(n, R), n, (s / seg) * max(1, Math.round(rad(0, 0) * 5)), len * vRep, shade(q))); }
      if (prev) for (let s = 0; s < seg; s++) this.i.push(prev[s], prev[s + 1], row[s], prev[s + 1], row[s + 1], row[s]);
      prev = row; ref = b.clone().negate(); ref = V(0, 0, 1);
    });
  }
  // a leafy card growing from `o` along `d`; normals point out from `mid` so the crown is lit like one soft shape
  card(o, d, side, w, h, mid, shade, uv = [0, 0, 1, 1], bend = 0) {
    const N = 3, prev = []; const f = V().crossVectors(side, d).normalize();
    for (let k = 0; k < N; k++) {
      const t = k / (N - 1), c = o.clone().addScaledVector(d, h * t).add(V(0, -bend * t * t * h, 0));
      const row = [-0.5, 0.5].map((s, i) => { const p = c.clone().addScaledVector(side, w * s), n = mid ? p.clone().sub(mid).normalize().lerp(f, 0.15).normalize() : f.clone().lerp(V(0, 1, 0), 0.6).normalize(); return this.v(p, n, lerp(uv[0], uv[2], i), lerp(uv[1], uv[3], t), shade * lerp(0.8, 1.08, t)); });
      if (k) this.i.push(prev[0], prev[1], row[0], prev[1], row[1], row[0]); prev[0] = row[0]; prev[1] = row[1];
    }
  }
  geo() { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(this.u, 2)); g.setAttribute("color", new THREE.Float32BufferAttribute(this.c, 3)); g.setIndex(this.i); g.computeBoundingSphere(); return g; }
}

// ---------------------------------------------------------------- materials
export const shared = { uT: { value: 0 }, uWind: { value: 1 }, uSun: { value: V(0, 1, 0) }, uSunCol: { value: new THREE.Color() }, uLamb: { value: V() } };
export function leafMaterial(map, o = {}) {
  const size = map.image.width, m = new THREE.MeshLambertMaterial({ map, side: THREE.DoubleSide, alphaTest: o.cut || 0.42, vertexColors: true, color: o.color || 0xffffff });
  m.customProgramCacheKey = () => "leaf" + (o.sway || 1) + size;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, shared);
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nuniform float uT, uWind; varying vec3 vWP;")
      .replace("#include <begin_vertex>", `vec3 transformed = position;
      { vec3 o = vec3(0.); 
        #ifdef USE_INSTANCING
          o = instanceMatrix[3].xyz;
        #endif
        float a = uT * 1.3 + o.x * .35 + o.z * .2, sw = ${(o.sway || 1).toFixed(2)} * uWind;
        transformed.xz += sw * vec2(.016, .009) * position.y * (sin(a) + .5 * sin(a * 2.3 + position.y));
        transformed += sw * .028 * sin(uT * 2.9 + position * 3.1 + o.x) * vec3(1., .7, 1.) * uv.y; }`)
      .replace("#include <project_vertex>", `#include <project_vertex>
      vWP = transformed;
      #ifdef USE_INSTANCING
        vWP = (instanceMatrix * vec4(vWP, 1.)).xyz;
      #endif
      vWP = (modelMatrix * vec4(vWP, 1.)).xyz;`);
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nuniform vec3 uSun, uSunCol; varying vec3 vWP;")
      .replace("#include <map_fragment>", `vec4 leaf = texture2D(map, vMapUv); { vec2 d = fwidth(vMapUv) * ${size}.; float lod = max(0., log2(max(d.x, d.y))); leaf.a *= 1. + lod * .28; vec3 fn = normalize(cross(dFdx(vWP), dFdy(vWP)) + 1e-9); leaf.a *= smoothstep(.05, .32, abs(dot(fn, normalize(cameraPosition - vWP)))); leaf.rgb = mix(vec3(dot(leaf.rgb, vec3(.3, .6, .1))), leaf.rgb, .82) * vec3(1.42, 1.32, 1.3); } diffuseColor *= leaf;`)
      .replace("#include <normal_fragment_begin>", "#include <normal_fragment_begin>\n normal = normalize(vNormal);")
      .replace("#include <aomap_fragment>", `{ vec3 vd = normalize(cameraPosition - vWP); float thru = pow(clamp(dot(-vd, uSun), 0., 1.), 2.5);
        float sh = clamp(dot(reflectedLight.directDiffuse, vec3(1.)) * 2.5, .25, 1.);
        reflectedLight.directDiffuse += diffuseColor.rgb * uSunCol * vec3(1., 1.05, .5) * thru * .5 * sh; }`);
  };
  return m;
}
export function barkMaterial(kind) {
  const t = Paint.barkTex(kind); return new THREE.MeshStandardMaterial({ map: t, bumpMap: t, bumpScale: kind === "birch" ? 1.5 : 6, roughness: 0.95, vertexColors: true });
}
// rock seen from any side, with moss or lichen settling on top
export function rockMaterial(tex, moss, tint = 0xffffff) {
  const m = new THREE.MeshStandardMaterial({ color: tint, roughness: 0.92, map: tex, vertexColors: true }); m.customProgramCacheKey = () => "rock" + moss;
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vRP, vRN, vWN;").replace("#include <project_vertex>", `#include <project_vertex>
      vRP = position; vRN = normal; vWN = normal;
      #ifdef USE_INSTANCING
        vWN = mat3(instanceMatrix) * normal; vRP = position * length(instanceMatrix[0].xyz) + instanceMatrix[3].xyz * .37;
      #endif
      vWN = normalize(mat3(modelMatrix) * vWN);`);
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vRP, vRN, vWN; float rh;")
      .replace("#include <map_fragment>", `{ vec3 w = pow(abs(normalize(vRN)), vec3(4.)); w /= w.x + w.y + w.z; vec3 q = vRP * 1.1;
        vec3 r = texture2D(map, q.zy).rgb * w.x + texture2D(map, q.xz).rgb * w.y + texture2D(map, q.xy).rgb * w.z, f = texture2D(map, q.zy * 4.).rgb * w.x + texture2D(map, q.xz * 4.).rgb * w.y + texture2D(map, q.xy * 4.).rgb * w.z;
        r *= .5 + f * 1.6; rh = f.g + r.g; float mo = smoothstep(.25, .75, vWN.y + (f.r - .25) * 1.6 - ${(1 - moss).toFixed(2)});
        r = mix(r, vec3(.075, .105, .022) * (.45 + f.g * 3.2), mo); diffuseColor.rgb *= r; }`)
      .replace("#include <normal_fragment_maps>", `{ vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition); vec3 r1 = cross(dy, normal), r2 = cross(normal, dx); float dt = dot(dx, r1); normal = normalize(abs(dt) * normal - sign(dt) * .02 * (dFdx(rh) * r1 + dFdy(rh) * r2)); }`);
  };
  return m;
}

// ---------------------------------------------------------------- trees
function broadleaf(seed, o) { // {h, r, spread, cards, size, lean, birch}
  const r = Paint.rng(seed), wood = new Build(), leaf = new Build(), tips = [], H = o.h;
  const trunk = [], n = 9; let x = 0, z = 0; for (let k = 0; k <= n; k++) { const t = k / n; trunk.push(V(x, t * H * 0.86 - 0.3, z)); x += (r() - 0.5) * H * 0.035 * (0.4 + t); z += (r() - 0.5) * H * 0.035 * (0.4 + t); }
  wood.tube(trunk, (t, w) => o.r * (pow(1 - t, 0.8) * 0.9 + 0.08) * (1 + 0.9 * pow(1 - min(1, t * 7), 2) * (0.7 + 0.5 * sin(w * 5 + seed))), o.far ? 6 : o.birch ? 9 : 13, 0.42, (q) => lerp(0.65, 1, clamp(q.y / 1.2)) * lerp(1, 0.6, clamp((q.y - H * 0.45) / (H * 0.3))), 0.05, r);
  const at = (t) => { const f = t * n, i = min(n - 1, f | 0); return trunk[i].clone().lerp(trunk[i + 1], f - i); };
  const branch = (o0, d, l, R, depth) => {
    const pts = [o0.clone()], dir = d.clone(), m = 5; for (let k = 1; k <= m; k++) { dir.add(V((r() - 0.5) * 0.4, (r() - 0.35) * 0.3, (r() - 0.5) * 0.4)).normalize(); pts.push(pts[k - 1].clone().addScaledVector(dir, l / m)); if (depth === 0 || k > 2) tips.push([pts[k], dir.clone()]); if (depth && !o.far && k > 1 && r() < 0.85) branch(pts[k], dir.clone().add(V(r() - 0.5, r() * 0.4, r() - 0.5).multiplyScalar(1.7)).normalize(), l * 0.55, R * 0.5, depth - 1); }
    wood.tube(pts, (t) => R * (1 - t * 0.78), o.far ? 3 : depth ? 6 : 4, 0.5, () => 0.62);
  };
  const B = o.branches; for (let k = 0; k < B; k++) { const t = lerp(o.from, 0.97, pow(k / B, 0.85)), a = k * 2.4 + r(), up = lerp(0.25, 1.1, (t - o.from) / (1 - o.from)); branch(at(t), V(cos(a), up * (o.birch ? 1.3 : 1), sin(a)).normalize(), H * o.spread * (1 - 0.55 * pow((t - o.from) / (1 - o.from), 1.5)) * (0.8 + r() * 0.4), o.r * lerp(0.42, 0.16, t), 1); }
  tips.push([trunk[n], V(0, 1, 0)]);
  const box = new THREE.Box3().setFromPoints(tips.map((q) => q[0])), mid = box.getCenter(V()), sz = box.getSize(V()); mid.y -= sz.y * 0.12;
  for (let k = 0; k < o.cards; k++) {
    const [p, d] = tips[(r() * tips.length) | 0], q = p.clone().add(V(r() - 0.5, r() - 0.5, r() - 0.5).multiplyScalar(o.size * 0.7)), e = hypot((q.x - mid.x) / sz.x, (q.y - mid.y) / sz.y, (q.z - mid.z) / sz.z) * 2;
    const dir = d.clone().multiplyScalar(0.5).add(V(r() - 0.5, (r() - 0.45) * 0.9, r() - 0.5).multiplyScalar(1.6)); if (o.birch) dir.y -= 0.6; dir.normalize(); const side = V().crossVectors(dir, V(r() - 0.5, r() - 0.5, r() - 0.5)).normalize(), s = o.size * (0.75 + r() * 0.5);
    leaf.card(q.addScaledVector(dir, -s * 0.35), dir, side, s, s, mid, clamp(lerp(0.45, 1.05, pow(clamp(e), 1.5)) * lerp(0.8, 1.08, clamp((q.y - box.min.y) / sz.y))), undefined, 0.12);
  }
  return { wood: wood.geo(), leaf: leaf.geo() };
}
function conifer(seed, H, cardsPer, R0, far) {
  const r = Paint.rng(seed), wood = new Build(), leaf = new Build();
  wood.tube([V(0, -0.3, 0), V(0.02, H * 0.1, 0), V(0.03, H * 0.5, 0.02), V(0, H, 0)], (t, w) => H * 0.021 * (1 - t * 0.95) * (1 + 0.6 * pow(1 - min(1, t * 9), 2) * (1 + 0.4 * sin(w * 4))), 9, 0.42, (q) => lerp(0.8, 0.45, clamp(q.y / (H * 0.3))));
  const rows = Math.round(H * (far ? 1.5 : 2.6)); for (let k = 0; k < rows; k++) {
    const t = lerp(0.13, 0.985, pow(k / rows, 0.92)), y = t * H, L = H * R0 * pow(1 - t, 0.82) + 0.22, m = Math.max(4, Math.round(cardsPer * (far ? 1 : 1.3) * (1 - t * 0.5)));
    for (let j = 0; j < m; j++) { const a = (j / m) * PI * 2 + k * 1.7 + r() * 0.5, l = L * (0.78 + r() * 0.4), up = lerp(-0.22, 0.6, pow(t, 1.6)), d = V(cos(a), up + (r() - 0.5) * 0.15, sin(a)).normalize(), s = V(-sin(a), (r() - 0.5) * 0.5, cos(a)).normalize(); const sh = lerp(0.6, 1.05, t) * (0.8 + r() * 0.3), md = V(0, y - L * 0.55, 0); leaf.card(V(0, y, 0), d, s, l * (far ? 0.95 : 0.66), l, md, sh, undefined, 0.2);
      const dn = V(-sin(a) * 0.5, -1, cos(a) * 0.5).normalize(), hang = d.clone().multiplyScalar(0.8).add(V(0, -0.55, 0)).normalize(); if (!far) leaf.card(V(0, y, 0).addScaledVector(d, l * 0.12), hang, V().crossVectors(dn, hang).lerp(s, 0.5).normalize(), l * 0.7, l * 0.88, md, sh * 0.9, undefined, 0.1); }
  }
  // darker toward the trunk
  const c = leaf.c, p = leaf.p; for (let i = 0; i < p.length; i += 3) { const d = hypot(p[i], p[i + 2]) / (H * R0 * pow(max(0.02, 1 - p[i + 1] / H), 0.82) + 0.2), k = lerp(0.42, 1.15, clamp(d)); c[i] *= k; c[i + 1] *= k; c[i + 2] *= k; }
  return { wood: wood.geo(), leaf: leaf.geo() };
}
function bush(seed) { const r = Paint.rng(seed), L = new Build(); for (let k = 0; k < 46; k++) { const a = r() * 6.28, e = r(), R = 0.55 * Math.sqrt(r()), q = V(cos(a) * R, 0.05 + e * 0.5 * (1 - R), sin(a) * R), d = V(cos(a) * (0.4 + R), 0.5 + e, sin(a) * (0.4 + R)).normalize(); L.card(q, d, V().crossVectors(d, V(r() - 0.5, r() - 0.5, r() - 0.5)).normalize(), 0.62, 0.62, V(0, 0.1, 0), lerp(0.42, 1, clamp(q.y * 1.1 + R * 0.7))); } return L.geo(); }
function fern(seed) { const r = Paint.rng(seed), L = new Build(), n = 11; for (let k = 0; k < n; k++) { const a = (k / n) * 6.28 + r() * 0.4, up = 0.75 + r() * 0.9, d = V(cos(a), up, sin(a)).normalize(), h = 0.55 + r() * 0.3; const s = V(-sin(a), 0, cos(a)), N = 5, prev = []; let p = V(cos(a) * 0.02, 0, sin(a) * 0.02), dir = d.clone(); for (let q = 0; q < N; q++) { const t = q / (N - 1); [-0.5, 0.5].forEach((w, i) => { const id = L.v(p.clone().addScaledVector(s, w * 0.2), V(cos(a) * 0.35, 1, sin(a) * 0.35).normalize(), i, t, lerp(0.4, 1.05, t)); prev.push(id); }); dir.y -= 0.42; dir.normalize(); p = p.clone().addScaledVector(dir, h / (N - 1)); if (q) { const b = prev.length - 4; L.i.push(prev[b], prev[b + 1], prev[b + 2], prev[b + 1], prev[b + 3], prev[b + 2]); } } } return L.geo(); }
export function rockGeo(seed, flat = 0.75, detail = 4) {
  let g = new THREE.IcosahedronGeometry(1, detail); const r = Paint.rng(seed), pl = Array.from({ length: 13 }, () => [V(r() - 0.5, (r() - 0.4) * 0.9, r() - 0.5).normalize(), 0.62 + r() * 0.3]), p = g.attributes.position, key = {}, sums = [], idx = [], P = [];
  for (let i = 0; i < p.count; i++) { const v = V().fromBufferAttribute(p, i), k = v.toArray().map((q) => q.toFixed(4)).join(); if (!(k in key)) { key[k] = P.length; let R = 1; for (const [n, d] of pl) { const c = v.dot(n); if (c > 0.01) { const q = d / c; if (q < R) R = lerp(R, q, 0.86); } } R *= 1 + 0.035 * sin(v.x * 7 + seed) * sin(v.y * 6 + 1) + 0.022 * sin(v.z * 15 + v.x * 11); P.push(v.multiplyScalar(R)); P[P.length - 1].y *= flat; } idx.push(key[k]); }
  g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(P.flatMap((v) => v.toArray()), 3)); g.setIndex(idx); g.computeVertexNormals(); g.setAttribute("color", new THREE.Float32BufferAttribute(P.flatMap((v) => { const s = lerp(0.42, 1, clamp((v.y + 0.45) / 0.8)); return [s, s, s]; }), 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(P.flatMap((v) => [v.x, v.z]), 2)); void sums; return g;
}
export function growAll(q) {
  const k = q.leaves, M = { leaf: leafMaterial(Paint.leafSpray("oak")), birchLeaf: leafMaterial(Paint.leafSpray("birch"), { sway: 1.4 }), needle: leafMaterial(Paint.needleSpray(), { sway: 0.6 }), fern: leafMaterial(Paint.fernFrond(), { sway: 0.9 }), bark: barkMaterial("oak"), birch: barkMaterial("birch") };
  const T = {}, add = (n, g, wm, lm) => { T[n] = [[g.wood, wm], [g.leaf, lm]]; };
  add("oakA", broadleaf(3, { h: 10, r: 0.34, spread: 0.36, from: 0.3, branches: 15, cards: 620 * k | 0, size: 1.75 }), M.bark, M.leaf);
  add("oakB", broadleaf(12, { h: 12.5, r: 0.38, spread: 0.3, from: 0.4, branches: 16, cards: 640 * k | 0, size: 1.8 }), M.bark, M.leaf);
  add("birch", broadleaf(24, { h: 9.5, r: 0.14, spread: 0.2, from: 0.34, branches: 17, cards: 430 * k | 0, size: 1.25, birch: true }), M.birch, M.birchLeaf);
  add("spruceA", conifer(5, 13, 9 * k + 1 | 0, 0.2), M.bark, M.needle);
  add("spruceB", conifer(8, 9, 9 * k + 1 | 0, 0.25), M.bark, M.needle);
  add("sapling", conifer(2, 2.2, 7, 0.36), M.bark, M.needle);
  // lighter copies for trees far from the path
  add("oakA_f", broadleaf(3, { h: 10, r: 0.34, spread: 0.36, from: 0.3, branches: 11, cards: 150, size: 3.1, far: 1 }), M.bark, M.leaf);
  add("oakB_f", broadleaf(12, { h: 12.5, r: 0.38, spread: 0.3, from: 0.4, branches: 11, cards: 150, size: 3.2, far: 1 }), M.bark, M.leaf);
  add("birch_f", broadleaf(24, { h: 9.5, r: 0.14, spread: 0.2, from: 0.34, branches: 11, cards: 120, size: 2.1, birch: true, far: 1 }), M.birch, M.birchLeaf);
  add("spruceA_f", conifer(5, 13, 7, 0.21, 1), M.bark, M.needle); add("spruceB_f", conifer(8, 9, 7, 0.26, 1), M.bark, M.needle);
  T.bush = [[bush(4), M.leaf]]; T.fern = [[fern(6), M.fern]];
  return { T, M };
}
