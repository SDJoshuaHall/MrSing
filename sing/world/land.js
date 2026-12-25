// The land the lamb travels through. Everything is laid out ahead of him as he goes and tidied away behind.
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js";
import * as Paint from "./paint.js";
import { Build, growAll, rockGeo, rockMaterial, leafMaterial, shared } from "./plants.js";
const { sin, cos, PI, max, min, abs, hypot, floor, exp } = Math;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x), lerp = (a, b, t) => a + (b - a) * t, S = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

// ---- what each kind of country is like: [steep hills, forest floor, rocky, flowers]
export const LANDS = {
  meadow: { b: [0.22, 0, 0.05, 0.75], trees: { oakA: 0.35, birch: 0.35, bush: 0.6 }, near: 0.12, ferns: 0, rocks: 0.12, jumps: ["fence", "log", "rocks"] },
  forest: { b: [0.42, 1, 0.12, 0.12], trees: { oakB: 1, oakA: 0.7, birch: 0.5, spruceA: 0.55, sapling: 0.7, bush: 0.5 }, near: 1, ferns: 1.25, rocks: 0.45, jumps: ["log", "log", "rocks", "stump"] },
  brook: { b: [0.3, 0.3, 0.3, 0.55], trees: { birch: 1, oakA: 0.4, bush: 0.9, sapling: 0.2 }, near: 0.45, ferns: 0.35, rocks: 0.8, jumps: ["stream", "rocks", "stream", "log"] },
  hills: { b: [1, 0, 0.8, 0.35], trees: { spruceA: 0.8, spruceB: 1, sapling: 0.5, bush: 0.2 }, near: 0.22, ferns: 0.05, rocks: 1.3, jumps: ["wall", "rocks", "log", "wall"] },
  home: { b: [0.3, 0, 0.02, 1], trees: { oakA: 0.5, birch: 0.3, bush: 0.35 }, near: 0.08, ferns: 0, rocks: 0.05, jumps: ["fence"] },
};
const N = 512, CELL = 1.5, MAXS = 4;
const HGLSL = `
  uniform sampler2D landTex; uniform vec4 uStream[${MAXS}];
  vec4 landAt(float x){ return texture2D(landTex, vec2(x / ${(N * CELL).toFixed(1)}, .5)); }
  float pathZ(float x){ return .9 * sin(x * .07) + .5 * sin(x * .031 + 1.); }
  float streamAt(vec2 p){ float m = 0.; for (int i = 0; i < ${MAXS}; i++) { float e = (p.x - uStream[i].x - .4 * sin(p.y * .55 + uStream[i].x)) / uStream[i].y; m = max(m, exp(-e * e * e * e)); } return m; }
  float heightAt(vec2 p, vec4 b){
    float x = p.x, z = p.y, d = z - pathZ(x), bk = max(0., -d);
    float y = .55 * sin(x * .06 + .4) + .22 * sin(x * .13 + z * .07) + b.x * .9 * sin(x * .1);
    y += b.x * 7.5 * smoothstep(2.5, 36., bk) * (.75 + .35 * sin(x * .045 + z * .03));
    y += smoothstep(1., 5., abs(d)) * (.11 * sin(x * .7 + z * .5) * sin(z * .62 - x * .31) + .05 * sin(x * 1.7 - z * 1.3));
    y -= .035 * (1. - smoothstep(.1, .55, abs(d))) + .3 * smoothstep(1.5, 9., d);
    return y - .34 * streamAt(p);
  }`;

export class Land {
  constructor(scene, q) {
    this.scene = scene; this.q = q; this.t = 0;
    this.bytes = new Uint8Array(N * 4); this.tex = new THREE.DataTexture(this.bytes, N, 1, THREE.RGBAFormat); this.tex.wrapS = THREE.RepeatWrapping; this.tex.minFilter = this.tex.magFilter = THREE.LinearFilter;
    this.streams = Array.from({ length: MAXS }, () => new THREE.Vector4(-9999, 0.62, 0, 0));
    this.u = { landTex: { value: this.tex }, uStream: { value: this.streams }, uCam: { value: V() }, uDry: { value: 0 } };
    this.dirt = Paint.groundDirt(); this.rock = Paint.rockTex(); this.noise = Paint.softNoise(); const g = growAll(q); this.kinds = g.T; this.M = g.M;
    this.makeGround(); this.makeGrass(); this.makeProps(); this.makeWater(); this.makeFar();
    this.reset([{ at: -1e9, land: "meadow" }], 1);
  }
  // ---- height on this side matches the sums above exactly
  at(x) { const f = x / CELL - 0.5, i = floor(f), t = f - i, a = (((i % N) + N) % N) * 4, b = ((((i + 1) % N) + N) % N) * 4, d = this.bytes; return [0, 1, 2, 3].map((k) => lerp(d[a + k], d[b + k], t) / 255); }
  pathZ(x) { return 0.9 * sin(x * 0.07) + 0.5 * sin(x * 0.031 + 1); }
  streamAt(x, z) { let m = 0; for (const s of this.streams) { const e = (x - s.x - 0.4 * sin(z * 0.55 + s.x)) / s.y; m = max(m, exp(-(e ** 4))); } return m; }
  h(x, z, dry) {
    const b = this.at(x)[0], d = z - this.pathZ(x), bk = max(0, -d);
    let y = 0.55 * sin(x * 0.06 + 0.4) + 0.22 * sin(x * 0.13 + z * 0.07) + b * 0.9 * sin(x * 0.1) + b * 7.5 * S(2.5, 36, bk) * (0.75 + 0.35 * sin(x * 0.045 + z * 0.03));
    y += S(1, 5, abs(d)) * (0.11 * sin(x * 0.7 + z * 0.5) * sin(z * 0.62 - x * 0.31) + 0.05 * sin(x * 1.7 - z * 1.3)) - 0.035 * (1 - S(0.1, 0.55, abs(d))) - 0.3 * S(1.5, 9, d);
    return dry ? y : y - 0.34 * this.streamAt(x, z);
  }

  makeGround() {
    const xs = 250, dx = 0.5, zs = []; for (let z = 13; z > -9; z -= z > 5 ? 0.8 : 0.28) zs.push(z); for (let z = -9, d = 0.35; z > -120; d *= 1.09, z -= d) zs.push(z);
    const P = new Float32Array((xs + 1) * zs.length * 3), I = []; let o = 0; zs.forEach((z) => { for (let i = 0; i <= xs; i++) { P[o++] = (i - 95) * dx; P[o++] = 0; P[o++] = z; } });
    for (let j = 0; j < zs.length - 1; j++) for (let i = 0; i < xs; i++) { const a = j * (xs + 1) + i, b = a + xs + 1; I.push(a, a + 1, b, a + 1, b + 1, b); }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(P, 3)); g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(P.length).fill(0).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setIndex(I);
    const m = new THREE.MeshStandardMaterial({ roughness: 1, envMapIntensity: 0.6 }), T = { tGrass: { value: Paint.groundGrass() }, tLitter: { value: Paint.groundLitter() }, tDirt: { value: this.dirt }, tRock: { value: this.rock }, tNoise: { value: this.noise } };
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.u, T);
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vW; varying vec4 vL; varying float vS;" + HGLSL)
        .replace("#include <beginnormal_vertex>", `vec2 wp = (modelMatrix * vec4(position, 1.)).xz; vL = landAt(wp.x); float h0 = heightAt(wp, vL), e = .12;
          vec3 objectNormal = normalize(vec3(h0 - heightAt(wp + vec2(e, 0.), vL), e, h0 - heightAt(wp + vec2(0., e), vL))); vS = streamAt(wp);`)
        .replace("#include <begin_vertex>", "vec3 transformed = vec3(position.x, h0, position.z); vW = vec3(wp.x, h0, wp.y);");
      s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>
        uniform sampler2D tGrass, tLitter, tDirt, tRock, tNoise; varying vec3 vW; varying vec4 vL; varying float vS; float gh;
        float pathZ(float x){ return .9 * sin(x * .07) + .5 * sin(x * .031 + 1.); }
        vec3 two(sampler2D t, vec2 p, float k){ return texture2D(t, p * k).rgb * .62 + texture2D(t, mat2(.8, -.6, .6, .8) * p * k * .37).rgb * .38; }`)
        .replace("#include <map_fragment>", `{ vec2 p = vW.xz; float big = texture2D(tNoise, p * .021).g, mid = texture2D(tNoise, p * .13).g, far = smoothstep(6., 40., -vW.z);
          vec3 gr = two(tGrass, p, .55); gr = mix(gr, vec3(.082, .115, .024), .25 + .5 * far); gr *= mix(vec3(.72, .8, .8), vec3(1.45, 1.22, .85), smoothstep(.14, .32, big + mid * .25)); gr *= mix(vec3(1.), vec3(1.2, 1.02, .85), vL.z);
          vec3 li = two(tLitter, p, .62) * 1.25; vec3 di = two(tDirt, p, .7) * 1.05; vec3 ro = two(tRock, p, .4) * vec3(.95, .92, .86);
          float f = smoothstep(.32, .72, vL.y + (mid - .22) * 1.5 - .12 * smoothstep(2., 7., vW.z)); vec3 c = mix(gr, li, f);
          float steep = 1. - normalize(vNormal).y * 0. - 1.; float rk = smoothstep(.6, .8, vL.z * .72 + (big - .22) * 1.5 + (mid - .22) * 1.3); c = mix(c, ro, rk * .8);
          float d = abs(p.y - pathZ(p.x)) + (mid - .22) * .9 + .1 * sin(p.x * 2.1) * sin(p.x * .7); float pa = 1. - smoothstep(.2, .62, d); c = mix(c, di, pa * .92);
          float wet = smoothstep(.04, .5, vS); c = mix(c, di * vec3(.62, .58, .52), wet); gh = dot(c, vec3(.4, .5, .1)); diffuseColor.rgb = c; }`)
        .replace("#include <normal_fragment_maps>", `{ vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition), r1 = cross(dy, normal), r2 = cross(normal, dx); float dt = dot(dx, r1); normal = normalize(abs(dt) * normal - sign(dt) * .09 * (dFdx(gh) * r1 + dFdy(gh) * r2)); }`);
    };
    this.ground = new THREE.Mesh(g, m); this.ground.frustumCulled = false; this.ground.receiveShadow = true; this.scene.add(this.ground);
  }

  makeGrass() {
    const blades = (n, seed, segs) => { const r = Paint.rng(seed), p = [], b = [], I = []; for (let k = 0; k < n; k++) { const a = r() * 6.28, R = 0.055 * Math.sqrt(r()) * (n > 4 ? 1.4 : 1), ox = cos(a) * R, oz = sin(a) * R, f = r() * 6.28, ln = 0.6 + r() * 0.5, bd = 0.1 + r() * 0.4, id = p.length / 3; for (let s = 0; s <= segs; s++) { const t = s / segs, w = 0.0038 * (1 - t * t * 0.9) * (segs < 2 ? 1.5 : 1); for (const q of s === segs ? [0] : [-1, 1]) { p.push(ox + cos(f) * w * q - sin(f) * bd * t * t * 0.5, t * ln, oz + sin(f) * w * q + cos(f) * bd * t * t * 0.5); b.push(cos(f + 1.57), k / n, t); } } for (let s = 0; s < segs; s++) { const a0 = id + s * 2; if (s === segs - 1) I.push(a0, a0 + 1, a0 + 2); else I.push(a0, a0 + 1, a0 + 2, a0 + 1, a0 + 3, a0 + 2); } } return [p, b, I]; };
    this.grass = [];
    const layer = (n, seed, bl, segs, W, z0, z1, bias, size, wide) => {
      const [p, b, I] = blades(bl, seed, segs), r = Paint.rng(seed + 1), g = new THREE.InstancedBufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3)); g.setAttribute("blade", new THREE.Float32BufferAttribute(b, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(p.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setIndex(I);
      const off = new Float32Array(n * 4); for (let i = 0; i < n; i++) { off[i * 4] = r() * W; off[i * 4 + 1] = z0 + (z1 - z0) * Math.pow(r(), bias); off[i * 4 + 2] = r(); off[i * 4 + 3] = r(); } g.setAttribute("off", new THREE.InstancedBufferAttribute(off, 4)); g.instanceCount = n;
      const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }); m.customProgramCacheKey = () => "grass" + W;
      m.onBeforeCompile = (s) => {
        Object.assign(s.uniforms, this.u, shared, { tNoise: { value: this.noise } });
        s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>
          attribute vec4 off; attribute vec3 blade; uniform float uT, uWind; uniform vec3 uCam, uLamb; uniform sampler2D tNoise; varying vec3 vCol, vWP;` + HGLSL)
          .replace("#include <begin_vertex>", `float wx = off.x + ${W.toFixed(1)} * floor((uCam.x - off.x) / ${W.toFixed(1)} + .5); vec2 g0 = vec2(wx, off.y + pathZ(wx) * ${wide ? "0." : "1."});
            vec4 L = landAt(wx); float d = abs(g0.y - pathZ(wx)), st = streamAt(g0); float big = texture2D(tNoise, g0 * .021).g, mid = texture2D(tNoise, g0 * .13).g;
            float hgt = mix(.1, .3, clamp((mid - .1) * 2.6 + off.z * .55 - .1, 0., 1.)) * ${size.toFixed(2)} * (1. - .45 * L.z);
            hgt *= smoothstep(.2, .95, d + (off.w - .5) * .25) * .85 + .15; hgt *= 1. - .5 * smoothstep(1.1, 2.3, g0.y - pathZ(wx)); float keep = step(.17 + .16 * off.w, d) * step(st, .25);
            keep *= step(off.w, 1.04 - smoothstep(.3, .8, L.y + (mid - .22) * 1.4) * .82) * step(off.z * .8, 1.1 - smoothstep(.45, .8, L.z * .75 + (big - .22) * 1.6) * .9);
            float a = off.z * 6.2832, c = cos(a), sn = sin(a); vec3 q = position; q.xz = mat2(c, -sn, sn, c) * q.xz * ${wide ? "3.4" : "1.25"}; q.y *= hgt; q.xz *= mix(.6, 1., hgt * 3.);
            float w = uWind * (.5 + .5 * sin(uT * 1.1 - wx * .45 + g0.y * .3)) * .55 + .14 * uWind * sin(uT * 3.7 + wx * 2.3 + off.z * 9.); float t2 = blade.z * blade.z; q.x += w * t2 * hgt; q.z += w * .3 * t2 * hgt;
            vec2 aw = g0 - uLamb.xz; float pd = length(aw * vec2(.8, 1.3)); float ps = (1. - smoothstep(.12, .42, pd)) * (1. - smoothstep(.12, .4, uLamb.y)); q.xz += normalize(aw + 1e-4) * ps * t2 * .16; q.y *= 1. - .55 * ps;
            vec3 transformed = q * keep; transformed += vec3(g0.x, heightAt(g0, L) - .01, g0.y); vWP = transformed;
            vec3 tip = mix(vec3(.115, .175, .03), vec3(.29, .27, .085), smoothstep(.45, 1., off.w * .8 + (big - .15) * 1.7)); tip = mix(tip, vec3(.3, .26, .11), .4 * L.z);
            vCol = mix(vec3(.022, .036, .008), tip, blade.z * .85 + .1) * mix(vec3(.75, .85, .85), vec3(1.25, 1.12, .9), smoothstep(.14, .32, big + mid * .25)) * (.8 + .4 * blade.y);`);
        s.vertexShader = s.vertexShader.replace("#include <beginnormal_vertex>", "vec3 objectNormal = normalize(vec3(blade.x * .35, 1., .25));");
        s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vCol, vWP; uniform vec3 uSun, uSunCol;").replace("#include <map_fragment>", "diffuseColor.rgb = vCol;").replace("#include <normal_fragment_begin>", "vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal; float faceDirection = 1.;")
          .replace("#include <aomap_fragment>", `{ vec3 vd = normalize(cameraPosition - vWP); float thru = pow(clamp(dot(-vd, uSun), 0., 1.), 2.); float lit = clamp(dot(reflectedLight.directDiffuse, vec3(6.)), 0., 1.); reflectedLight.directDiffuse += vCol * uSunCol * vec3(1.05, 1., .4) * thru * .7 * lit; }`);
      };
      const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.receiveShadow = true; this.scene.add(o); this.grass.push(o); o.userData.n = n; return o;
    };
    const k = this.q.grass; layer(floor(15000 * k), 1, 4, 3, 17, -5.5, 2.4, 0.72, 1, false); layer(floor(9000 * k), 5, 7, 2, 52, -30, -3.2, 0.62, 1.15, true);
    // wild flowers, scattered the same way
    const F = new THREE.InstancedBufferGeometry(), B = new Build(); B.card(V(0, 0, 0), V(0, 1, 0), V(1, 0, 0), 0.5, 1, null, 1); B.card(V(0, 0, 0), V(0, 1, 0), V(0.3, 0, 0.95).normalize(), 0.5, 1, null, 1); const bg = B.geo(); for (const a of ["position", "normal", "uv", "color"]) F.setAttribute(a, bg.attributes[a]); F.setIndex(bg.index);
    const n = floor(1500 * k), off = new Float32Array(n * 4), r = Paint.rng(77); for (let i = 0; i < n; i++) { off[i * 4] = r() * 34; off[i * 4 + 1] = -13 + 15.4 * Math.pow(r(), 0.7); off[i * 4 + 2] = r(); off[i * 4 + 3] = r(); } F.setAttribute("off", new THREE.InstancedBufferAttribute(off, 4)); F.instanceCount = n;
    const m = leafMaterial(Paint.wildflowers(), { sway: 0.1, cut: 0.35 }), base = m.onBeforeCompile; m.customProgramCacheKey = () => "flowers";
    m.onBeforeCompile = (s) => { base(s); Object.assign(s.uniforms, this.u, { tNoise: { value: this.noise } });
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec4 off; uniform vec3 uCam; uniform sampler2D tNoise;" + HGLSL).replace("#include <uv_vertex>", "#include <uv_vertex>\n { float wx = off.x + 34. * floor((uCam.x - off.x) / 34. + .5); float kind = floor(texture2D(tNoise, vec2(wx, off.y) * .017).r * 9. + off.w * 1.6); vMapUv.x = (vMapUv.x + mod(kind, 4.)) * .25; }")
        .replace("#include <project_vertex>", `{ float wx = off.x + 34. * floor((uCam.x - off.x) / 34. + .5); vec2 g0 = vec2(wx, off.y + pathZ(wx)); vec4 L = landAt(wx); float d = abs(off.y), patchy = texture2D(tNoise, g0 * .05).g; float keep = step(.5, d) * step(off.y, 1.5) * step(streamAt(g0), .2) * step(off.z, L.w * smoothstep(.12, .3, patchy) * (1. - .8 * L.y));
          float a = off.w * 6.28, w = uWind * .05 * sin(uT * 1.6 + wx); transformed = vec3(position.x * cos(a), position.y, position.x * sin(a) + position.z) * mix(.13, .25, off.w) * keep; transformed.x += w * position.y; transformed += vec3(g0.x, heightAt(g0, L), g0.y); }
          #include <project_vertex>`); };
    const fl = new THREE.Mesh(F, m); fl.frustumCulled = false; fl.receiveShadow = true; this.scene.add(fl); this.grass.push(fl); fl.userData.n = n;
  }

  makeProps() {
    this.inst = {}; const cap = { oakA: 16, oakB: 20, birch: 20, spruceA: 20, spruceB: 24, oakA_f: 70, oakB_f: 70, birch_f: 80, spruceA_f: 80, spruceB_f: 90, sapling: 60, bush: 90, fern: 230, rockA: 60, rockB: 60, pebble: 160 };
    const rm = rockMaterial(this.rock, 0.5); this.kinds.rockA = [[rockGeo(1), rm]]; this.kinds.rockB = [[rockGeo(5, 0.6), rm]]; this.kinds.pebble = [[rockGeo(9, 0.55, 2), rockMaterial(this.rock, 0.15)]]; this.rockMat = rm;
    for (const k in cap) this.inst[k] = this.kinds[k].map(([g, m]) => { const o = new THREE.InstancedMesh(g, m, cap[k]); o.frustumCulled = false; o.castShadow = k !== "pebble" && !k.endsWith("_f"); o.receiveShadow = true; o.count = 0; o.setColorAt(0, new THREE.Color(1, 1, 1)); this.scene.add(o); return o; });
    // ---- things to jump over, each a pool of ready-made meshes
    const bark = this.M.bark, rings = new THREE.MeshStandardMaterial({ map: Paint.ringsTex(), roughness: 0.9 }), moss = rockMaterial(this.rock, 1.5), stone = rockMaterial(this.rock, 0.22, 0xe8e0d2), old = this.M.bark.clone(); old.color.set(0xd8d2c8);
    const mesh = (g, m) => { const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; return o; };
    const log = (seed) => { const r = Paint.rng(seed), b = new Build(), G = new THREE.Group(), R = 0.15 + r() * 0.05, L = 1.9 + r() * 0.7, pts = []; for (let k = 0; k <= 9; k++) pts.push(V(sin(k * 0.7 + seed) * 0.03, R * 0.82 + sin(k * 0.5 + seed) * 0.02, lerp(-L * 1.35, 0.72, k / 9))); const rad = (t) => R * lerp(0.86, 1.1, t); b.tube(pts, rad, 22, 1.1, (q) => 0.95, 0.045, r); for (let i = 0; i < b.u.length; i += 2) b.u[i] *= 2; for (let k = 0; k < 4; k++) { const z = lerp(-L, -0.35, r()), a = 0.5 + r() * 2; b.tube([V(0, R, z), V(cos(a) * R * 1.5, R + sin(a) * R * 1.3, z + 0.03), V(cos(a) * R * 2.1, R + sin(a) * R * (1.7 + r()), z + 0.1)], (t) => 0.03 * (1 - t * 0.6), 7, 0.5); } G.add(mesh(b.geo(), bark)); for (const e of [0, 9]) { const c = mesh(new THREE.CircleGeometry(rad(e / 9) * 1.02, 22), rings); c.position.copy(pts[e]); c.rotation.y = e ? 0 : PI; c.position.z += e ? 0.004 : -0.004; G.add(c); } const mg = rockGeo(seed + 3, 0.3, 3); for (let k = 0; k < 3; k++) { const c = mesh(mg, moss); c.position.set(0, R * 1.72, lerp(-L, 0.6, (k + r() * 0.6) / 3)); c.scale.set(R * 0.8, R * 0.62, 0.2 + r() * 0.25); G.add(c); } G.userData = { top: R * 1.95, half: R }; return G; };
    const rocks = (seed) => { const r = Paint.rng(seed), G = new THREE.Group(); [[0, 0, 0.27], [0.12, 0.42, 0.2], [-0.12, -0.44, 0.22], [0.05, -0.85, 0.26], [0.0, 0.66, 0.12], [0.24, 0.16, 0.1]].forEach(([x, z, s], i) => { const c = mesh(this.kinds[i % 2 ? "rockA" : "rockB"][0][0], this.rockMat); c.position.set(x, s * 0.42, z); c.scale.set(s * (0.9 + r() * 0.3), s * (0.95 + r() * 0.3), s * (1 + r() * 0.3)); c.rotation.y = r() * 6; G.add(c); }); G.userData = { top: 0.33, half: 0.27 }; return G; };
    const stump = (seed) => { const r = Paint.rng(seed), b = new Build(), G = new THREE.Group(); b.tube([V(0, -0.1, 0), V(0, 0.06, 0), V(0.01, 0.18, 0), V(0.01, 0.31, 0)], (t, w) => 0.2 * (1 + 0.75 * Math.pow(1 - t, 3) * (0.8 + 0.5 * sin(w * 5 + seed))), 26, 0.5, (q) => lerp(0.6, 1, clamp(q.y * 4)), 0.05, r); G.add(mesh(b.geo(), bark)); const c = mesh(new THREE.CircleGeometry(0.205, 26), rings); c.rotation.x = -PI / 2; c.position.set(0.01, 0.31, 0); G.add(c); G.userData = { top: 0.33, half: 0.24 }; return G; };
    const fence = () => { const G = new THREE.Group(); G.userData = { top: 0.42, half: 0.06, long: true, posts: [] }; const pg = new Build(); pg.tube([V(0, -0.25, 0), V(0.01, 0.2, 0), V(0, 0.62, 0), V(0, 0.635, 0)], (t) => (t > 0.99 ? 0.01 : 0.058), 8, 0.6, (q) => lerp(0.6, 1, clamp(q.y * 3)), 0.06); const rg = new Build(); rg.tube([V(0, 0, -1.12), V(0.012, -0.012, -0.4), V(-0.01, 0, 0.4), V(0, 0, 1.12)], (t) => 0.034, 7, 0.6, () => 0.95, 0.08); const a = pg.geo(), b = rg.geo(); for (let k = 0; k < 10; k++) { const p = mesh(a, old); G.add(p); G.userData.posts.push([p, k, -1]); if (k < 9) for (const y of [0.2, 0.39]) { const q = mesh(b, old); G.add(q); G.userData.posts.push([q, k + 0.5, y]); } } return G; };
    const wall = (seed) => { const r = Paint.rng(seed), G = new THREE.Group(), g = [rockGeo(3, 0.62, 3), rockGeo(14, 0.62, 3)], n = 150, A = g.map((q) => { const o = new THREE.InstancedMesh(q, stone, n); o.castShadow = o.receiveShadow = true; o.frustumCulled = false; o.count = 0; G.add(o); return o; }); const L = []; for (let c = 0; c < 3; c++) for (let z = -13; z < 1.6; z += 0.2 + r() * 0.12) { const s = 0.115 + r() * 0.05; L.push([(r() - 0.5) * 0.07 + (c === 0 ? (r() < 0.5 ? 0.06 : -0.06) : 0), 0.055 + c * 0.125, z, s * 1.05, s * (0.95 + r() * 0.2), s * (1.1 + r() * 0.4), r() * 6]); } G.userData = { top: 0.41, half: 0.13, long: true, stones: L, A }; return G; };
    this.pool = { log: [1, 2, 3].map((i) => log(i * 7)), rocks: [1, 2, 3].map(rocks), stump: [1, 2].map(stump), fence: [1, 2].map(fence), wall: [1, 2].map(wall) };
    for (const k in this.pool) for (const o of this.pool[k]) { o.visible = false; this.scene.add(o); }
  }
  makeWater() {
    this.water = []; const T = this.u;
    for (let i = 0; i < MAXS; i++) {
      const g = new THREE.PlaneGeometry(1, 1, 8, 90), m = new THREE.MeshStandardMaterial({ color: 0x24343a, roughness: 0.07, metalness: 0, transparent: true, envMapIntensity: 2.2 }); m.customProgramCacheKey = () => "water";
      m.onBeforeCompile = (s) => { Object.assign(s.uniforms, { uT: shared.uT, tNoise: { value: this.noise } });
        s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vW; varying vec2 vQ;").replace("#include <begin_vertex>", "vec3 transformed = position; vW = position; vQ = uv;");
        s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nuniform float uT; uniform sampler2D tNoise; varying vec3 vW; varying vec2 vQ; float wn(vec2 p){ return texture2D(tNoise, p * .9 + vec2(0., -uT * .16)).g + texture2D(tNoise, p * vec2(1.9, 1.3) + vec2(.05 * uT, -uT * .27)).g; }")
          .replace("#include <map_fragment>", "float edge = abs(vQ.x - .5) * 2.; float w0 = wn(vW.xz); float foam = smoothstep(.62, .75, w0 * .8 + edge * edge * .33); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.8, .86, .88), foam * .55); diffuseColor.a = mix(.8, .3, edge * edge) + foam * .3;")
          .replace("#include <normal_fragment_maps>", "{ float e = .03; vec3 nw = normalize(vec3((w0 - wn(vW.xz + vec2(e, 0.))) * 2.2, 1., (w0 - wn(vW.xz + vec2(0., e))) * 2.2)); normal = normalize((viewMatrix * vec4(nw, 0.)).xyz); }"); };
      const o = new THREE.Mesh(g, m); o.visible = false; o.frustumCulled = false; o.receiveShadow = true; this.scene.add(o); this.water.push(o);
    } void T;
  }
  makeFar() { // hills and mountains on the horizon
    this.far = [[-128, 14, 0.021, 0x3f5530, 1], [-210, 34, 0.0105, 0x4d6349, 0.9], [-420, 105, 0.0052, 0x71838f, 0.2]].map(([z, h, f, col, tr], i) => {
      const n = 640, W = -z * 6, P = [], I = []; for (let k = 0; k <= n; k++) for (const y of [0, 0.5, 1]) P.push((k / n - 0.5) * W, y, 0); for (let k = 0; k < n; k++) for (const o of [0, 1]) { const a = k * 3 + o; I.push(a, a + 3, a + 1, a + 1, a + 3, a + 4); }
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I);
      const m = new THREE.ShaderMaterial({ fog: true, uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { col: { value: new THREE.Color(col) }, sunC: { value: new THREE.Color() }, sd: { value: V() } }]),
        vertexShader: `varying vec2 q; varying float top; #include <fog_pars_vertex>
          float r(float x){ return .5 + .27 * sin(x) + .15 * sin(x * 2.3 + 1.7) + ${i === 2 ? ".2 * (1. - abs(sin(x * 2.1 + .6))) + .11 * (1. - abs(sin(x * 5.7))) + .05 * (1. - abs(sin(x * 13.))) - .16" : ".06 * sin(x * 5.1)"}; }
          void main(){ vec4 w = modelMatrix * vec4(position, 1.); float x = w.x * ${f} + ${i * 4}.; top = ${h.toFixed(1)} * r(x); w.y = -4. + (top + 4.) * position.y ${tr > 0.5 ? `+ position.y * ${(-z * 0.007).toFixed(2)} * (abs(fract(w.x * ${(110 / -z).toFixed(3)}) - .5) * 1.4 + abs(sin(w.x * ${(97 / -z).toFixed(3)})) )` : ""}; q = vec2(w.x, w.y); vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition; #include <fog_vertex>
          }`.replace(/#include <fog_vertex>\s*}/, "\n#include <fog_vertex>\n}").replace("top; #include", "top;\n#include").replace("<fog_pars_vertex>", "<fog_pars_vertex>\n"),
        fragmentShader: `uniform vec3 col, sunC, sd; varying vec2 q; varying float top;\n#include <common>\n#include <fog_pars_fragment>
          float h1(vec2 p){ return fract(sin(dot(p, vec2(12.99, 78.23))) * 43758.5); } float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h1(i), h1(i + vec2(1, 0)), f.x), mix(h1(i + vec2(0, 1)), h1(i + 1.), f.x), f.y); }
          void main(){ vec2 p = q * ${(60 / -z).toFixed(3)}; float t = n2(p * vec2(1., .8)) * .6 + n2(p * 2.7) * .4, b = n2(p * .13 + 3.); vec3 c = col * (.55 + .8 * t) * mix(.8, 1.25, b);
            ${i === 2 ? "float sn = smoothstep(.62, .86, q.y / 105. + (t - .5) * .35); c = mix(c, vec3(.74, .79, .86), sn); c *= .75 + .5 * n2(vec2(q.x * .05 + q.y * .06, q.y * .02));" : ""}
            c *= sunC; gl_FragColor = vec4(c, 1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n#include <fog_fragment>\n}` });
      // fog is mixed in before tone mapping, like the rest of the world
      m.fragmentShader = m.fragmentShader.replace("#include <tonemapping_fragment>\n#include <colorspace_fragment>\n#include <fog_fragment>", "float ff = 1. - exp(-pow(vFogDepth * fogDensity * ${[0.62, 0.52, 0.34][i]}, 2.)); gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, ff);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>".replace("${[0.62, 0.52, 0.34][i]}", ["0.62", "0.52", "0.34"][i]));
      const o = new THREE.Mesh(g, m); o.position.z = z; o.frustumCulled = false; this.scene.add(o); o.userData.fogK = [0.55, 0.66, 0.8][i]; return o;
    });
  }

  // ---- laying out the journey: plan = [{at: x where it starts, land}], built in strips as the lamb goes
  reset(plan, seed) {
    this.plan = plan; this.seed = seed; this.strips = []; this.obst = []; this.lastJump = 0; this.jumpN = {}; this.nextStrip = -7; this.stopJumps = 1e9; this.nogo = null; this.written = floor(-90 / CELL);
    for (const s of this.streams) s.x = -9999; this.water.forEach((w) => (w.visible = false)); for (const k in this.pool) this.pool[k].forEach((o) => { o.visible = false; o.userData.busy = false; });
    this.advance(0);
  }
  landAt(x) { let l = this.plan[0]; for (const p of this.plan) if (p.at <= x) l = p; return l; }
  get builtTo() { return this.nextStrip * 10; }
  writeTo(x) { let ch = false; while (this.written * CELL < x) { const X = this.written * CELL, i = ((this.written % N) + N) % N, w = [0, 0, 0, 0]; for (let k = -4; k <= 4; k++) { const b = LANDS[this.landAt(X + k * 2.4).land].b; for (let a = 0; a < 4; a++) w[a] += b[a] / 9; } for (let a = 0; a < 4; a++) this.bytes[i * 4 + a] = w[a] * 255; this.written++; ch = true; } if (ch) this.tex.needsUpdate = true; }
  advance(x) {
    let ch = false; while (this.builtTo < x + 95) { this.writeTo(this.builtTo + 60); this.strip(this.nextStrip++); ch = true; }
    if (this.strips.length && (this.strips[0].i + 1) * 10 < x - 45) { this.strips = this.strips.filter((s) => (s.i + 1) * 10 >= x - 45); ch = true; }
    for (const o of this.obst) if (!o.gone && o.x < x - 26) { o.gone = true; if (o.mesh) { o.mesh.visible = false; o.mesh.userData.busy = false; } if (o.stream !== undefined) { this.streams[o.stream].x = -9999; this.water[o.stream].visible = false; } }
    this.obst = this.obst.filter((o) => !o.gone); if (ch) this.fill();
  }
  strip(i) {
    const r = Paint.rng(this.seed * 7919 + i * 104729), x0 = i * 10, name0 = this.landAt(x0 + 5).land, L = LANDS[name0], items = [];
    // something to jump, every 9 to 15 metres
    if (x0 > 5 && x0 < this.stopJumps && x0 - this.lastJump >= 9) { const x = x0 + 1 + r() * 6, name = this.landAt(x0 + 5).land, n = (this.jumpN[name] = (this.jumpN[name] ?? -1) + 1); if (this.obstacle(L.jumps[n % L.jumps.length], x)) this.lastJump = x; }
    const put = (k, x, z, s, extra = {}) => { if (name0 === "home" && z > this.pathZ(x) - 6.5 && z < 6 && k !== "pebble") return; if (z < this.pathZ(x) - 13 && this.inst[k + "_f"]) k += "_f"; if (this.streamAt(x, z) > 0.1 && k !== "pebble") return; items.push({ k, x, z, s, a: r() * 6.28, tilt: extra.tilt || 0, y: extra.y || 0, c: 0.82 + r() * 0.36, w: r() }); };
    const pz = this.pathZ(x0 + 5), clear = (x) => !this.obst.some((o) => o.long && abs(o.x - x) < 1.6), pick = () => { const e = Object.entries(L.trees); let t = r() * e.reduce((a, q) => a + q[1], 0); for (const [k, w] of e) { t -= w; if (t <= 0) return k; } return e[0][0]; };
    // trees: a few near the path, more behind, thickest far back
    for (let k = 0; k < 14; k++) { const z = lerp(-3.6, -13, r()), x = x0 + r() * 10; if (r() < L.near * 0.36 && clear(x)) put(pick(), x, pz + z, 0.8 + r() * 0.45); }
    for (let k = 0; k < 9; k++) { if (r() < 0.12 + L.near * 0.5 + L.b[0] * 0.12) put(pick(), x0 + r() * 10, pz + lerp(-13, -38, r()), 0.85 + r() * 0.5); }
    for (let k = 0; k < 5; k++) if (r() < 0.55 + L.near * 0.3) put(pick(), x0 + r() * 10, lerp(-38, -85, r()), 0.95 + r() * 0.5);
    // trees behind the camera: we only see the shade they throw
    if (name0 !== "home" && r() < L.near * 0.9) put(r() < 0.6 ? "oakA" : "oakB", x0 + r() * 10, pz + 8.5 + r() * 4, 0.9 + r() * 0.3);
    for (let k = 0; k < 15; k++) if (r() < L.ferns * 0.75) { const s = r() < 0.75 ? -1 : 1; put("fern", x0 + r() * 10, pz + s * (s < 0 ? 0.95 + r() * 6 : 0.8 + r() * 0.4), (s < 0 ? 0.75 : 0.45) + r() * (s < 0 ? 0.6 : 0.25)); }
    for (let k = 0; k < 4; k++) if (r() < L.rocks * 0.5) { const s = 0.18 + Math.pow(r(), 2) * 0.95; put(r() < 0.5 ? "rockA" : "rockB", x0 + r() * 10, pz - 1.3 - s - r() * 9, s, { y: -s * 0.12, tilt: (r() - 0.5) * 0.5 }); }
    for (let k = 0; k < 9; k++) if (r() < 0.25 + L.rocks * 0.45) put("pebble", x0 + r() * 10, pz + (r() - 0.5) * 3.4, 0.02 + Math.pow(r(), 3) * 0.075, { y: 0 });
    for (const o of this.obst) if (o.kind === "stream" && o.x >= x0 && o.x < x0 + 10) for (let k = 0; k < 13; k++) { const z = pz - 9 + r() * 11.5, e = (r() < 0.5 ? -1 : 1) * (0.55 + r() * 0.35), s = 0.07 + r() * 0.2; if (abs(z - pz) > 0.5) items.push({ k: r() < 0.5 ? "rockA" : "rockB", x: o.x + 0.4 * sin(z * 0.55 + o.x) + e, z, s, a: r() * 6, tilt: 0.2, y: 0, c: 0.8, w: r() }); }
    this.strips.push({ i, items });
  }
  obstacle(kind, x) {
    const z = this.pathZ(x), o = { kind, x, z, top: 0.3, half: 0.3 };
    if (kind === "stream") { const s = this.streams.findIndex((q) => q.x < -9000); if (s < 0) return false; this.streams[s].x = x - 0.4 * sin(z * 0.55 + x); for (let q = 0; q < 6; q++) this.streams[s].x = x - 0.4 * sin(z * 0.55 + this.streams[s].x); o.stream = s; o.sx = this.streams[s].x; o.top = 0.05; o.half = 0.62; this.layWater(s, o); }
    else {
      const m = this.pool[kind].find((q) => !q.userData.busy); if (!m) return false; m.userData.busy = true; m.visible = true; o.mesh = m; Object.assign(o, { top: m.userData.top, half: m.userData.half, long: m.userData.long });
      const y = this.h(x, z, true); m.position.set(x, y, z); m.rotation.set(0, 0, 0);
      if (m.userData.posts) for (const [p, k, yy] of m.userData.posts) { const zz = 1.5 - k * 2.05, Y = this.h(x, z + zz, true) - y; if (yy < 0) { p.position.set(0, Y, zz); p.rotation.y = k * 2; } else { const a = this.h(x, z + zz - 1, true), b = this.h(x, z + zz + 1, true); p.position.set(0.03, Y + yy, zz); p.rotation.set(-Math.atan2(b - a, 2), 0, 0); } }
      else if (m.userData.stones) { const M = new THREE.Matrix4(), q = new THREE.Quaternion(), cnt = [0, 0]; m.userData.stones.forEach((s, i) => { const k = i % 2; q.setFromEuler(new THREE.Euler(0, s[6], 0)); M.compose(V(s[0], s[1] + this.h(x, z + s[2], true) - y, s[2]), q, V(s[3], s[4], s[5])); if (cnt[k] < 150) m.userData.A[k].setMatrixAt(cnt[k]++, M); }); m.userData.A.forEach((a, k) => { a.count = cnt[k]; a.instanceMatrix.needsUpdate = true; }); }
      else m.rotation.set(Math.atan2(this.h(x, z - 0.6, true) - this.h(x, z + 0.6, true), 1.2), (sin(x * 3) * 0.25), 0);
    }
    o.base = this.h(x, z, true); this.obst.push(o); return true;
  }
  layWater(s, o) { const w = this.water[s], p = w.geometry.attributes.position, uv = w.geometry.attributes.uv, sx = this.streams[s].x; for (let i = 0; i < p.count; i++) { const u = uv.getX(i), v = uv.getY(i), z = o.z + lerp(8, -46, v), c = sx + 0.4 * sin(z * 0.55 + sx); p.setXYZ(i, c + (u - 0.5) * 1.5, this.h(c, z, true) - 0.17, z); } p.needsUpdate = true; w.geometry.computeVertexNormals(); w.visible = true; }
  fill() {
    const n = {}, M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), c = new THREE.Color(); for (const k in this.inst) n[k] = 0;
    for (const s of this.strips) for (const t of s.items) { const I = this.inst[t.k], i = n[t.k]; if (i >= I[0].instanceMatrix.count) continue; n[t.k]++; e.set(t.tilt, t.a, t.tilt * 0.6); q.setFromEuler(e); M.compose(V(t.x, this.h(t.x, t.z) + t.y, t.z), q, V(t.s, t.s * (0.9 + t.w * 0.2), t.s)); c.setRGB(t.c * (0.94 + t.w * 0.16), t.c, t.c * (1 - t.w * 0.12)); I.forEach((o, w) => { o.setMatrixAt(i, M); o.setColorAt(i, w || I.length === 1 ? c : c.setRGB(1, 1, 1)); }); }
    for (const k in this.inst) for (const o of this.inst[k]) { o.count = n[k]; o.instanceMatrix.needsUpdate = true; if (o.instanceColor) o.instanceColor.needsUpdate = true; }
  }
  update(dt, x, camX) {
    this.t += dt; shared.uT.value = this.t; this.advance(x); this.u.uCam.value.set(camX, 0, 0); this.ground.position.x = floor(camX / 0.5) * 0.5; for (const f of this.far) f.position.x = floor(camX / 3) * 3;
  }
  setGrass(k) { for (const g of this.grass) g.geometry.instanceCount = floor(g.userData.n * k); }
}
