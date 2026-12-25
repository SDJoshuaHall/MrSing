// The 3D world for the singing game: camera, sunlight, the lamb's journey and the reunion.
// The game calls createWorld() once, then frame() every frame.
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js";
import { loadModels, Lamb, Shepherd, clamp, lerp, smooth } from "./figures.js";
import { Land } from "./land.js";
import { Build, shared } from "./plants.js";
import * as Paint from "./paint.js";
const { sin, cos, PI, max, min, abs, exp, floor, sqrt, atan2 } = Math;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), damp = (a, b, k, dt) => a + (b - a) * (1 - exp(-k * dt));
const SIZE = 0.86; // the lamb's size against the shepherd

// sunlight and air in each kind of country
const C = (h) => new THREE.Color(h);
const LIGHT = {
  meadow: { d: [0.55, 0.72, 0.48], c: C(0xffe6c2), i: 3.5, f: C(0xbfd3e2), k: 0.0062, top: C(0x3f7fc6), h: 1.15, e: 1.0 },
  forest: { d: [0.3, 0.8, 0.3], c: C(0xfff0c8), i: 4.2, f: C(0xa9bfa0), k: 0.017, top: C(0x6f9fc4), h: 1.25, e: 1.06 },
  brook: { d: [0.2, 0.78, 0.5], c: C(0xffedd0), i: 3.6, f: C(0xb9d2da), k: 0.0085, top: C(0x4a8acb), h: 1.2, e: 1.0 },
  hills: { d: [0.6, 0.55, 0.45], c: C(0xffdcb0), i: 3.6, f: C(0xc6d0dc), k: 0.0055, top: C(0x4579bd), h: 1.1, e: 1.0 },
  home: { d: [0.62, 0.46, 0.66], c: C(0xffd09c), i: 3.8, f: C(0xe9cfb0), k: 0.008, top: C(0x5f8fc8), h: 1.3, e: 1.02 },
};
const ROUTE = [[0, "meadow"], [0.13, "forest"], [0.42, "brook"], [0.6, "hills"], [0.8, "home"]];
// where the camera sits beside the lamb, and where it looks
const SHOTS = [
  { o: [0.75, 0.62, 3.1], a: [0.5, 0.42, 0] },
  { o: [2.5, 0.5, 2.3], a: [0.45, 0.4, 0] },
  { o: [-1.9, 0.95, 2.7], a: [1.25, 0.32, 0] },
  { o: [0.6, 1.45, 5.0], a: [0.9, 0.7, 0] },
  { o: [1.5, 0.34, 2.7], a: [0.5, 0.5, 0] },
];

export async function createWorld(canvas, opt) {
  const small = opt.small, Q = small ? { grass: 0.55, leaves: 0.55, shells: 12, shadow: 1536, dpr: 1.75 } : { grass: 1, leaves: 1, shells: 15, shadow: 2048, dpr: 2 };
  const R = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance", preserveDrawingBuffer: !!opt.keep });
  R.toneMapping = THREE.ACESFilmicToneMapping; R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(34, 1, 0.08, 900); scene.fog = new THREE.FogExp2(0xbfd3e2, 0.006);
  const sun = new THREE.DirectionalLight(0xffffff, 3.5), hemi = new THREE.HemisphereLight(0xbfd6ee, 0x77725a, 1.1);
  sun.castShadow = true; sun.shadow.mapSize.set(Q.shadow, Q.shadow); Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, near: 1, far: 70 }); sun.shadow.bias = -0.0006; sun.shadow.normalBias = small ? 0.04 : 0.022; scene.add(sun, sun.target, hemi);

  // ---- sky
  const skyU = { top: { value: C(0x3f7fc6) }, low: { value: C(0xbfd3e2) }, sd: { value: V(0, 1, 0) }, sc: { value: C(0xffffff) }, t: { value: 0 }, dull: { value: 0 } };
  const sky = new THREE.Mesh(new THREE.SphereGeometry(700, 40, 24), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyU,
    vertexShader: "varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
    fragmentShader: `varying vec3 d; uniform vec3 top, low, sd, sc; uniform float t, dull;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); } float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + 1.), f.x), f.y); }
      float fb(vec2 p){ float a = .5, s = 0.; for (int i = 0; i < 5; i++) { s += a * n(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; a *= .5; } return s; }
      void main(){ vec3 v = normalize(d); float y = max(v.y, 0.); vec3 c = mix(low, top, pow(smoothstep(-.04, .36, y), .75)); float s = max(dot(v, normalize(sd)), 0.); c += sc * (pow(s, 8.) * .1 + pow(s, 90.) * .3);
        vec2 p = v.xz / (v.y + .16) * 1.25 + t * .004; float f = fb(p * 1.5 + 4.), g = fb(p * 1.5 + vec2(.12, .1) * normalize(sd.xz) + 4.); float cl = smoothstep(.48, .78, f) * smoothstep(.015, .16, v.y); vec3 cc = mix(vec3(1.05, 1.05, 1.06), vec3(.68, .74, .84), smoothstep(-.02, .1, g - f + .02 + f * .06)) * mix(vec3(1.), sc, .55); c = mix(c, cc, cl * .88);
        c = mix(c, vec3(dot(c, vec3(.3, .6, .1))) * .82, dull * .6); gl_FragColor = vec4(c, 1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` })); sky.frustumCulled = false; sky.renderOrder = -5;
  { const s2 = new THREE.Scene(), m = sky.clone(), g = new THREE.Mesh(new THREE.CircleGeometry(600, 24), new THREE.MeshBasicMaterial({ color: 0x3c4220 })); g.rotation.x = -PI / 2; g.position.y = -4; s2.add(m, g); skyU.sd.value.set(0.5, 0.7, 0.45); const pm = new THREE.PMREMGenerator(R), tm = R.toneMapping; R.toneMapping = THREE.NoToneMapping; scene.environment = pm.fromScene(s2, 0.02, 0.1, 1000).texture; R.toneMapping = tm; pm.dispose(); scene.environmentIntensity = 0.42; }
  scene.add(sky);

  const M = await loadModels(opt.models), land = new Land(scene, Q), lamb = new Lamb(M, Q), shep = new Shepherd(M, Q);
  lamb.group.scale.setScalar(SIZE); shep.group.visible = false; scene.add(lamb.group, shep.group);

  // ---- a few grown sheep grazing near the shepherd
  const flock = []; {
    const tmp = new Lamb(M, { shells: 2 }), sets = [[1, 0.0], [0.35, 0.5]].map(([gz, hp]) => { for (let i = 0; i < 90; i++) tmp.pose(1 / 60, { speed: 0, air: -1, happy: 0.5 + hp * 0.2, graze: gz, look: gz < 0.5 ? 0.7 : 0.1, lookW: 1 }); tmp.group.updateMatrixWorld(true);
      return tmp.group.children.filter((o) => o.isSkinnedMesh && !o.geometry.isInstancedBufferGeometry).map((o) => { const g = o.geometry.clone(), p = g.attributes.position.clone(), v = V(), N = g.attributes.normal, A = g.attributes.aux; for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); o.applyBoneTransform(i, v); p.setXYZ(i, v.x, v.y, v.z); } g.setAttribute("position", p); g.computeVertexNormals(); void N; for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) + g.attributes.normal.getX(i) * A.getX(i) * 0.05 * 0.8, p.getY(i) + g.attributes.normal.getY(i) * A.getX(i) * 0.05 * 0.8, p.getZ(i) + g.attributes.normal.getZ(i) * A.getX(i) * 0.05 * 0.8); g.deleteAttribute("skinIndex"); g.deleteAttribute("skinWeight"); return [g, o.material]; }); });
    [[-3.4, -3.8, 0.4, 0], [-1.2, -5.4, 2.6, 1], [2.3, -3.6, 3.5, 0], [4.6, -6.0, 0.9, 1], [-6.4, -6.6, 5.2, 0], [0.8, -8.6, 1.2, 0]].forEach(([x, z, a, k]) => { const G = new THREE.Group(); for (const [g, m] of sets[k]) { const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; G.add(o); } G.userData = { x, z, a, s: 1.35 + (x % 1) * 0.12 }; G.visible = false; scene.add(G); flock.push(G); lamb.mats.push(...sets[k].map((q) => q[1])); });
  }

  // ---- the flowers the children earn
  const FL = 72, flowers = []; let petalI, stemI, eyeI; {
    const pt = new Build(), st = new Build(); for (let ring = 0; ring < 2; ring++) for (let k = 0; k < 11; k++) { const a = (k / 11 + ring * 0.045) * PI * 2, c = cos(a), s = sin(a), L = 0.062 - ring * 0.009, W = 0.0155, P = []; for (let j = 0; j < 5; j++) { const t = j / 4, r = 0.008 + L * t, y = 0.004 + ring * 0.005 + 0.013 * sin(t * 2.4) - 0.004 * t, w = W * sin(PI * (0.14 + t * 0.78)); for (const q of [-1, 0, 1]) P.push(pt.v(V(c * r - s * w * q, y - (q ? 0 : 0.0035), s * r + c * w * q), V(c * 0.25 - s * q * 0.25, 1, s * 0.25 + c * q * 0.25).normalize(), 0, 0, lerp(0.62, 1, t) * (q ? 1 : 0.9))); if (j) for (const q of [0, 1]) { const b = P.length - 6 + q; pt.i.push(P[b], P[b + 1], P[b + 3], P[b + 1], P[b + 4], P[b + 3]); } } }
    st.tube([V(0, 0, 0), V(0.012, 0.35, 0), V(0.004, 0.7, 0.006), V(0, 1, 0)], (t) => 0.0042 * (1.25 - t * 0.4), 6, 1); for (const [y, a] of [[0.22, 0.6], [0.4, 3.4], [0.1, 5]]) { const d = V(cos(a), 0.9, sin(a)).normalize(); st.card(V(0.008, y, 0), d, V(-sin(a), 0, cos(a)), 0.018, 0.3, null, 0.9, undefined, 0.5); }
    const pm = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.6 }), sm = new THREE.MeshStandardMaterial({ color: 0x5c8a34, vertexColors: true, side: THREE.DoubleSide, roughness: 0.8 }), em = new THREE.MeshStandardMaterial({ color: 0xf0b21e, roughness: 0.85 });
    const eg = new THREE.SphereGeometry(0.0145, 14, 8, 0, 7, 0, 1.6); eg.scale(1, 0.62, 1); eg.translate(0, 0.006, 0); const mk = (g, m) => { const o = new THREE.InstancedMesh(g, m, FL); o.count = 0; o.castShadow = o.receiveShadow = true; o.frustumCulled = false; scene.add(o); return o; };
    petalI = mk(pt.geo(), pm); stemI = mk(st.geo(), sm); eyeI = mk(eg, em); petalI.setColorAt(0, C(0xffffff));
  }
  const PETAL = [0xffffff, 0xff9fbe, 0xffd84f, 0xb9a2ff, 0xff9a6a, 0x9fc9ff].map(C);
  function plant(x, z, delay, big = 1) { if (flowers.length >= FL) flowers.shift(); flowers.push({ x, z, age: -delay, h: (0.17 + Math.random() * 0.09) * big, s: (0.82 + Math.random() * 0.3) * big, a: Math.random() * 6.28, tilt: 0.35 + Math.random() * 0.35, c: PETAL[(Math.random() * PETAL.length) | 0] }); }
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = V();
  function drawFlowers(dt) {
    flowers.forEach((f, i) => { f.age += dt; const p = clamp(f.age / 0.7), q = p - 1, k = p <= 0 ? 0.0001 : opt.reduceMotion ? 1 : 1 + 2.4 * q * q * q + 1.4 * q * q, y = land.h(f.x, f.z), sw = sin(T * 1.7 + f.x * 2) * 0.05; f.y = y;
      _e.set(0, f.a, sw); _q.setFromEuler(_e); _m.compose(V(f.x, y - 0.01, f.z), _q, _s.set(f.s * k, f.h * k, f.s * k)); stemI.setMatrixAt(i, _m); const topp = V(0, f.h * k, 0).applyQuaternion(_q).add(V(f.x, y - 0.01, f.z)); _e.set(f.tilt, 0.15 * sin(f.a), sw * 2); _q.setFromEuler(_e); _m.compose(topp, _q, _s.setScalar(f.s * k * 1.05)); petalI.setMatrixAt(i, _m); eyeI.setMatrixAt(i, _m); petalI.setColorAt(i, f.c); });
    for (const o of [petalI, stemI, eyeI]) { o.count = flowers.length; o.instanceMatrix.needsUpdate = true; } petalI.instanceColor.needsUpdate = true;
  }

  // ---- light through the trees, drifting pollen, butterflies
  const dot = Paint.glowDot(), nd = small ? 70 : 130, dp = new Float32Array(nd * 3), ds = Array.from({ length: nd }, () => [Math.random() * 9, Math.random() * 2.4, Math.random() * 6 - 4.5, Math.random() * 6]);
  const dg = new THREE.BufferGeometry(); dg.setAttribute("position", new THREE.BufferAttribute(dp, 3)); const dust = new THREE.Points(dg, new THREE.PointsMaterial({ map: dot, size: 0.028, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xffe9b8, opacity: 0.6, fog: false })); dust.frustumCulled = false; scene.add(dust);
  const rays = Array.from({ length: 7 }, (_, i) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { a: { value: 0 }, c: skyU.sc, t: skyU.t, s: { value: i * 3.7 } }, vertexShader: "varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }", fragmentShader: "varying vec2 u; uniform float a, t, s; uniform vec3 c; void main(){ float e = smoothstep(0., .5, u.x) * smoothstep(1., .5, u.x), b = .6 + .4 * sin(u.x * 17. + s + t * .25) * sin(u.x * 7. - t * .13); gl_FragColor = vec4(c * a * e * b * smoothstep(0., .25, u.y) * smoothstep(1., .55, u.y), 1.); }" })); m.scale.set(1.1 + (i % 3) * 0.7, 11, 1); m.userData = { x: i * 3.1, z: -2.2 - ((i * 1.9) % 6) }; m.frustumCulled = false; scene.add(m); return m; });
  const flies = [0xf2a23a, 0xf4f0e4, 0x7fa6e8].map((c, i) => { const G = new THREE.Group(), s = new THREE.Shape(); s.moveTo(0, 0); s.bezierCurveTo(0.012, 0.03, 0.045, 0.035, 0.04, 0.012); s.bezierCurveTo(0.036, 0.002, 0.02, 0, 0.03, -0.012); s.bezierCurveTo(0.03, -0.03, 0.006, -0.022, 0, 0); const g = new THREE.ShapeGeometry(s, 5); g.rotateX(-PI / 2); const m = new THREE.MeshStandardMaterial({ color: c, side: THREE.DoubleSide, roughness: 0.7 }); const a = new THREE.Mesh(g, m), b = new THREE.Mesh(g, m), w = new THREE.Group(); w.add(b); w.scale.x = -1; G.add(a, w); G.userData = { a, b, i }; scene.add(G); return G; });

  // ---------------------------------------------------------------- the journey
  let T = 0, mode = "rest", D = 1, vNom = 2.4; // rest | run | home | leap | held
  const L = { x: 0, v: 0, y: 0, jump: null, cd: 1, crouch: 0, yaw: 0, hopN: 0 }, Sx = { x: 40, yaw: PI, open: 0, hold: 0, walk: 0 };
  const cs = { o: V(...SHOTS[1].o), a: V(...SHOTS[1].a), shot: 1, t: 0, x: 0, y: 0, z: 0, fov: 34, tilt: 0 };
  const LT = { d: V(0.55, 0.72, 0.48), c: C(0xffe6c2), i: 3.5, f: C(0xbfd3e2), k: 0.0062, top: C(0x3f7fc6), h: 1.1, e: 1 }; let odd = false, thin = false, dull = 0, heldT = 0, leapT = 0, cut = true, jumps = 0;
  const from = { p: V(), q: new THREE.Quaternion() };
  const HOLD = { p: V(0.235, 0.955, 0.0), q: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -1.5, 0.13, "YXZ")) };

  function begin(seconds) { // lay out a new journey that takes `seconds` at normal singing
    D = max(20, seconds); const len = clamp(D * 2.4, 70, 900), seed = (Math.random() * 1e6) | 0; Sx.x = len + 9; vNom = len / D;
    land.reset(ROUTE.map(([f, n]) => ({ at: f ? f * len : -1e9, land: n })), seed); land.stopJumps = Sx.x - 24;
    Object.assign(L, { x: 0, v: 0, y: 0, jump: null, cd: 1, crouch: 0 }); Object.assign(Sx, { open: 0, hold: 0, yaw: PI }); mode = "rest"; flowers.length = 0; jumps = 0; heldT = 0; cut = true; cs.shot = 1;
    shep.group.visible = true; for (const G of flock) { const u = G.userData, x = Sx.x + u.x; G.visible = true; G.position.set(x, land.h(x, land.pathZ(x) + u.z), land.pathZ(x) + u.z); G.rotation.y = u.a; G.scale.setScalar(u.s); }
  }
  function goHome(earned) { // the song is over: run the last few steps to him
    if (Sx.x - L.x > 17) { L.x = Sx.x - 12; land.advance(L.x); cut = true; } mode = "home"; L.jump = null;
    for (let i = 0; i < min(earned, 54); i++) { const a = (i * 2.4) % 6.283, r = 1.05 + 0.3 * sqrt(i) + Math.random() * 0.2; let x = Sx.x + cos(a) * r * 1.5, z = land.pathZ(Sx.x) + sin(a) * r * 0.62 + (sin(a) > 0 ? 0.15 : -0.15); if (abs(z - land.pathZ(x)) < 0.4 && x < Sx.x) z += 0.75; plant(x, z, 0.4 + i * 0.09, 0.95); }
  }
  function bloom(n) { for (let k = 0; k < n; k++) { const x = L.x + 1.0 + Math.random() * 2.6 + L.v * 0.45, s = Math.random() < 0.6 ? 1 : -1; plant(x, land.pathZ(x) + s * (0.42 + Math.random() * 0.55), k * 0.14); } }

  function moveLamb(dt, st) {
    const m = st.mood, joy = smooth(0.6, 0.95, m); let want = 0;
    if (mode === "run") {
      const left = max(0.6, st.left), need = (Sx.x - 9 - L.x) / left;
      // singing sets the pace; as the song goes on he makes sure he'll be home when it ends
      want = clamp(lerp(vNom * lerp(0.62, 1.3, smooth(0.08, 0.85, m)), need, smooth(0.1, 0.8, 1 - st.left / D)), 0.7, 5);
    } else if (mode === "home") want = clamp((Sx.x - 0.95 - L.x) * 1.9, 1.3, 4.2);
    if (!st.moving && mode === "run") want = 0;
    const next = land.obst.find((o) => o.x > L.x - 0.1 && !o.done);
    if (!L.jump) {
      L.v = damp(L.v, want, want < L.v ? 2.6 : 2.2, dt); L.cd -= dt;
      const start = (peak, len, over) => { const t = 2 * sqrt((2 * peak) / 8.6); L.jump = { t: 0, T: t, peak, v: max(L.v, len / t), over }; if (over) over.done = true; jumps++; };
      if (next && L.v > 0.15) {
        const peak = (next.top + 0.14 + 0.16 * joy) * (opt.reduceMotion ? 0.9 : 1), t = 2 * sqrt((2 * peak) / 8.6), len = max(L.v * t, 2 * next.half + 0.75), off = next.x - len / 2, dist = off - L.x;
        // leave the ground right on a beat when it's close enough to manage
        if (st.beat > 0 && dist > 0.1 && dist < 9) { const tt = dist / max(0.3, L.v), n = Math.round((tt - st.toBeat) / st.beat), goal = st.toBeat + n * st.beat; if (goal > 0.15) L.v *= 1 + clamp(tt / goal - 1, -0.16, 0.16) * min(1, dt * 5); }
        L.crouch = smooth(0.16 * L.v + 0.12, 0, dist) * (dist > -0.1 ? 1 : 0); if (dist <= 0) start(peak, len, next);
      } else L.crouch = damp(L.crouch, 0, 8, dt);
      const far = !next || next.x - L.x > 3.4 + L.v;
      if (!L.jump && far && m > 0.55 && L.cd <= 0 && mode !== "leap" && (mode !== "home" || Sx.x - L.x > 5)) { start((0.1 + 0.3 * joy) * (opt.reduceMotion ? 0.4 : 1), 0, null); L.cd = lerp(2.6, 0.9, joy) + Math.random(); }
      L.y = 0;
    }
    if (L.jump) { const j = L.jump; j.t += dt; const u = j.t / j.T; L.crouch = 0; if (u >= 1) { L.y = 0; lamb.land(0.35 + j.peak * 0.9); L.v = max(L.v, j.v * 0.85); L.jump = null; } else { L.y = j.peak * 4 * u * (1 - u); L.x += j.v * dt * (st.moving || mode !== "run" ? 1 : 0.6); } } else L.x += L.v * dt;
  }

  function frame(dt, st) {
    T += dt; const m = st.mood; skyU.t.value = T;
    if (mode === "rest" && st.moving) { mode = "run"; cs.shot = 0; cs.t = 0; }
    if (mode !== "leap" && mode !== "held") moveLamb(dt, st);
    const gx = L.x, gz = land.pathZ(gx), gy = land.h(gx, gz, true), slope = atan2(land.h(gx + 0.25, land.pathZ(gx + 0.25), true) - land.h(gx - 0.25, land.pathZ(gx - 0.25), true), 0.5), head = -atan2(land.pathZ(gx + 0.3) - land.pathZ(gx - 0.3), 0.6);
    const near = Sx.x - L.x;
    // the shepherd
    const wantOpen = (mode === "home" && near < 9) || mode === "leap" ? 1 : 0; Sx.open = damp(Sx.open, mode === "held" ? 0 : wantOpen, 3, dt); Sx.hold = damp(Sx.hold, mode === "held" || (mode === "leap" && leapT > 0.5) ? 1 : 0, 9, dt);
    Sx.yaw = damp(Sx.yaw, mode === "held" ? PI * 1.5 - 0.3 : PI * (mode === "rest" || near > 9 ? 1.06 : 1), mode === "held" ? 1.6 : 2, dt);
    const sz = land.pathZ(Sx.x); shep.group.position.set(Sx.x, land.h(Sx.x, sz) + 0.0, sz); shep.group.rotation.y = Sx.yaw; shep.group.updateMatrixWorld(true);
    const showS = near < 60; shep.group.visible = showS; for (const f of flock) f.visible = showS; if (showS) shep.pose(dt, { open: Sx.open * (1 - Sx.hold), hold: Sx.hold, speed: 0 });

    // the lamb
    const G = lamb.group, base = V(gx, gy + L.y, gz), bq = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, head, slope * (L.jump ? 0.4 : 1), "YXZ"));
    if (mode === "home" && near < 1.45 && !L.jump) { mode = "leap"; leapT = 0; from.p.copy(base); from.q.copy(bq); }
    if (mode === "leap" || mode === "held") {
      const hp = HOLD.p.clone().applyMatrix4(shep.group.matrixWorld), hq = shep.group.quaternion.clone().multiply(HOLD.q); if (mode === "held") hp.y += 0.004 * sin(T * 1.5);
      if (mode === "leap") { leapT += dt / 0.85; const u = clamp(leapT), e = u * u * (3 - 2 * u); G.position.lerpVectors(from.p, hp, e); G.position.y += sin(PI * u) * 0.36; G.quaternion.slerpQuaternions(from.q, hq, smooth(0.25, 1, u)); if (u >= 1) { mode = "held"; heldT = 0; opt.onHeld && opt.onHeld(); } }
      else { heldT += dt; G.position.copy(hp); G.quaternion.copy(hq); }
      lamb.pose(dt, { speed: 0, air: mode === "leap" ? clamp(leapT * 0.8) : -1, happy: 0.9, held: mode === "held" ? smooth(0, 0.35, heldT + 0.12) : smooth(0.55, 1, leapT) * 0.35, cosy: smooth(1.2, 3, heldT), look: heldT % 9 < 5.5 ? 0.75 : 0.1, lookW: mode === "held" ? 1 : 0, tilt: mode === "held" ? 0.12 : 0 });
    } else {
      G.position.copy(base); G.quaternion.copy(bq);
      const resting = mode === "rest" || L.v < 0.06; lamb.pose(dt, { speed: L.v, air: L.jump ? L.jump.t / L.jump.T : -1, happy: m, crouch: L.crouch, look: -0.95, lookW: resting && (T % 11 < 6 || m > 0.3) ? 0.9 : m > 0.5 && T % 13 < 2.2 ? 0.6 : 0, graze: resting && m < 0.18 && T % 11 > 7.5 ? smooth(7.5, 8.3, T % 11) * (1 - smooth(10.2, 11, T % 11)) : 0 });
    }
    shared.uLamb.value.set(G.position.x + (mode === "held" ? 0 : 0.05), mode === "held" ? 9 : L.y, G.position.z); shared.uWind.value = lerp(0.6, 1.15, m) * (opt.reduceMotion ? 0.25 : 1);

    // ---- camera
    cs.t += dt; if (mode === "run" && !opt.reduceMotion && cs.t > 9.5 && !L.jump) { cs.t = 0; cs.shot = [0, 2, 0, 3, 1, 0, 4][(floor(T / 9.5) + 1) % 7]; }
    const asp = R.domElement.clientWidth / max(1, R.domElement.clientHeight), sh = SHOTS[cs.shot]; let o = V(...sh.o), a = V(...sh.a), fx = L.x, fz = gz, fy = gy, k = 0.75;
    if (mode === "run") o.x += L.v * 0.1;
    if (mode === "home" || mode === "leap") { fx = L.x; const far = clamp((near - 3) / 6); fx = lerp(L.x, Sx.x, 0.62 + 0.33 * far); o = V(-0.1, 1.15, 4.2 + far * 1.7); a = V(0.1, 0.95, 0); k = 1.7; }
    if (mode === "held") { fx = Sx.x; fz = sz; fy = land.h(Sx.x, sz); const g = sin(heldT * 0.16) * 0.32; o = V(0.35 + sin(g) * 2.5, 1.45, cos(g) * lerp(3.3, 2.9, smooth(0, 6, heldT))); a = V(0.03, 1.33, 0); k = 1.25; }
    const kk = cut ? 1 : 1 - exp(-k * dt); cs.o.lerp(o, kk); cs.a.lerp(a, kk); const kf = cut ? 1 : 1 - exp(-(mode === "run" || mode === "rest" ? 9 : 4.2) * dt); cs.x += (fx - cs.x) * kf; cs.y += (fy - cs.y) * (cut ? 1 : 1 - exp(-3 * dt)); cs.z += (fz - cs.z) * kf; cut = false;
    cs.tilt = damp(cs.tilt, st.tilt || 0, 3, dt); const cx = cs.x + cs.o.x + cs.tilt * 0.5, cz = cs.z + cs.o.z, hc = land.h(cx, cz) + 0.3; const bob = opt.reduceMotion ? 0 : 0.012 * sin(T * 0.9);
    cam.position.set(cx, max(hc, cs.y + cs.o.y) + bob, cz); cam.lookAt(cs.x + cs.a.x, cs.y + cs.a.y + (L.jump ? L.y * 0.25 : 0), cs.z + cs.a.z);
    const half = Math.tan((17 * PI) / 180) * clamp(1.32 / asp, 0.82, 1.42); cam.fov = (Math.atan(half) * 360) / PI; cam.aspect = asp; cam.updateProjectionMatrix(); cam.updateMatrixWorld();

    // ---- light and air follow the country he's in
    land.update(dt, L.x, cx); const Lt = LIGHT[land.landAt(L.x + 6).land], kl = T < 0.5 ? 1 : 1 - exp(-dt * 0.45); LT.d.lerp(V(...Lt.d).normalize(), kl).normalize(); LT.c.lerp(Lt.c, kl); LT.f.lerp(Lt.f, kl); LT.top.lerp(Lt.top, kl); for (const q of ["i", "k", "h", "e"]) LT[q] = lerp(LT[q], Lt[q], kl);
    dull = damp(dull, st.moving && mode === "run" ? 1 - smooth(0.05, 0.4, m) : 0, 0.9, dt);
    sun.intensity = LT.i * lerp(1, 0.6, dull); sun.color.copy(LT.c); hemi.intensity = LT.h * lerp(1, 0.9, dull); hemi.color.copy(LT.top).lerp(C(0xffffff), 0.62); scene.fog.color.copy(LT.f); if (dull > 0.01) scene.fog.color.lerp(C(0x9aa4ab), dull * 0.6); scene.fog.density = LT.k * lerp(1, 1.5, dull); R.toneMappingExposure = 0.92 * LT.e;
    skyU.top.value.copy(LT.top); skyU.low.value.copy(scene.fog.color).multiplyScalar(0.92); skyU.sd.value.copy(LT.d); skyU.sc.value.copy(LT.c); skyU.dull.value = dull; sky.position.copy(cam.position);
    const sc = shared.uSunCol.value.copy(LT.c).multiplyScalar(sun.intensity / 3.4); shared.uSun.value.copy(LT.d); lamb.light(LT.d, sc, T); shep.light(LT.d, sc, T);
    for (const f of land.far) { f.material.uniforms.sunC.value.copy(LT.c).multiplyScalar(lerp(0.95, 0.6, dull)); }
    { // keep the shadow picture steady: move it in whole pixels
      const tx = lerp(cs.x + 0.8, cs.x, 0.3), c = sun.shadow.camera, px = 20 / Q.shadow, zd = LT.d, X = V().crossVectors(V(0, 1, 0), zd).normalize(), Y = V().crossVectors(zd, X), p = V(tx, cs.y, cs.z - 1.2), u = p.dot(X), v = p.dot(Y); p.addScaledVector(X, floor(u / px) * px - u).addScaledVector(Y, floor(v / px) * px - v); sun.target.position.copy(p); sun.position.copy(p).addScaledVector(zd, 36); void c; }
    const fw = land.at(cx + 3)[1]; for (const r of rays) { const u = r.userData, x = u.x + 21.7 * floor((cx - u.x) / 21.7 + 0.5); r.position.set(x + 1.2, land.h(x, land.pathZ(x) + u.z, true) + 3.6, land.pathZ(x) + u.z); r.rotation.set(0, 0, -0.38); r.material.uniforms.a.value = fw * 0.2 * (1 - dull); r.visible = fw > 0.05; }
    for (let i = 0; i < nd; i++) { const d = ds[i]; dp[i * 3] = d[0] + sin(T * 0.3 + d[3]) * 0.4 + 9 * floor((cx + 0.5 - d[0]) / 9 + 0.5); dp[i * 3 + 1] = cs.y + 0.1 + d[1] + 0.12 * sin(T * 0.5 + d[3] * 3); dp[i * 3 + 2] = cs.z + d[2] + sin(T * 0.23 + d[3]) * 0.3; } dg.attributes.position.needsUpdate = true; dust.material.opacity = 0.5 * (1 - dull);
    for (const f of flies) { const i = f.userData.i, t = T * 0.7 + i * 21, x = cs.x + 0.9 + 1.5 * sin(t * 0.43 + i * 2) + 0.3 * sin(t * 1.9), z = cs.z - 0.6 + 0.9 * sin(t * 0.57 + i); const W = land.at(x); f.visible = W[3] > 0.4 && dull < 0.6 && !opt.reduceMotion; f.position.set(x, land.h(x, z) + 0.55 + 0.16 * sin(t * 2.3) + 0.1 * i, z); f.rotation.y = t * 0.8 + sin(t) * 1.4; const w = sin(T * 21 + i) * 0.95 + 0.25; f.userData.a.rotation.z = w; f.userData.b.rotation.z = w; }
    drawFlowers(dt);
    if (thin && (odd = !odd)) R.shadowMap.needsUpdate = true; // on slow phones the shadows refresh every other frame
    R.render(scene, cam);
  }

  // ---- size, and staying smooth on slower phones
  let dpr = min(opt.dpr || window.devicePixelRatio || 1, Q.dpr), gk = 1, acc = 0, cnt = 0, W = 0, H = 0;
  function resize() { const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h || (w === W && h === H)) return; W = w; H = h; R.setPixelRatio(dpr); R.setSize(w, h, false); }
  function pace(ms) { if (ms > 200) return; acc += ms; if (++cnt < 50) return; const avg = acc / cnt; acc = cnt = 0; if (avg > 23) { if (dpr > 1.05) dpr = max(1, dpr * 0.82); else if (gk > 0.4) { gk *= 0.72; land.setGrass(gk); } else if (!thin) { thin = true; R.shadowMap.autoUpdate = false; } else if (avg > 34 && dpr > 0.75) dpr *= 0.85; else return; W = 0; resize(); } }
  resize();
  { // draw everything once now, so nothing hitches when it first appears in the song
    begin(60); const all = [...land.water, ...Object.values(land.pool).flat()], was = all.map((o) => o.visible); all.forEach((o) => (o.visible = true)); L.x = Sx.x - 3; frame(0.016, { mood: 0.5, moving: false, left: 1 }); all.forEach((o, i) => (o.visible = was[i])); T = 0;
  }
  const _v = V();
  return {
    begin, goHome, bloom, frame, resize, pace,
    clear() { flowers.length = 0; },
    // a point on the screen, in page pixels inside the scene
    spot(what) { if (what === "shep") _v.set(Sx.x, shep.group.position.y + 1.45, shep.group.position.z); else { lamb.by.head.getWorldPosition(_v); _v.y += 0.1; } _v.project(cam); return { x: ((_v.x + 1) / 2) * canvas.clientWidth, y: ((1 - _v.y) / 2) * canvas.clientHeight }; },
    get info() { return { mode, x: L.x, v: L.v, y: L.y, shepX: Sx.x, land: land.landAt(L.x).land, jumps, dpr, grass: gk, flowers: flowers.length, tris: R.info.render.triangles, calls: R.info.render.calls }; },
    _: { land, lamb, shep, L, Sx, cs, cam, R, scene, sun, set mode(m) { mode = m; } },
  };
}
