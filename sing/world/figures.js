// The lamb and the shepherd: loads the sculpted meshes, gives them wool, hair, skin and cloth, and moves their bones.
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js";

export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x), lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const { sin, cos, PI, max, min, abs, hypot } = Math;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

// ---------------------------------------------------------------- loading
export async function loadModels(url) {
  const r = await fetch(url); if (!r.ok) throw new Error("models " + r.status);
  const buf = await r.arrayBuffer(), n = new DataView(buf).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), base = 4 + n, out = { eye: head.eye, bones: head.bones };
  const lin = new Float32Array(256); for (let i = 0; i < 256; i++) { const c = i / 255; lin[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
  for (const m of head.meshes) {
    const g = new THREE.BufferGeometry(), q = new Uint16Array(buf, base + m.p, m.n * 3), P = new Float32Array(m.n * 3), c = new Uint8Array(buf, base + m.c, m.n * 4), C = new Float32Array(m.n * 4);
    for (let i = 0; i < m.n * 3; i++) P[i] = m.lo[i % 3] + (q[i] / 65535) * (m.hi[i % 3] - m.lo[i % 3]);
    for (let i = 0; i < m.n; i++) { for (let a = 0; a < 3; a++) C[i * 4 + a] = lin[c[i * 4 + a]]; C[i * 4 + 3] = c[i * 4 + 3] / 255; }
    const N = new Float32Array(m.n * 3), n8 = new Int8Array(buf, base + m.nn, m.n * 3); for (let i = 0; i < m.n * 3; i++) N[i] = n8[i] / 127;
    g.setAttribute("position", new THREE.BufferAttribute(P, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(N, 3));
    g.setAttribute("tint", new THREE.BufferAttribute(C, 4));
    g.setAttribute("aux", new THREE.BufferAttribute(new Uint8Array(buf, base + m.x, m.n * 4), 4, true));
    g.setAttribute("skinIndex", new THREE.BufferAttribute(new Uint8Array(buf, base + m.j, m.n * 4), 4));
    g.setAttribute("skinWeight", new THREE.BufferAttribute(new Uint8Array(buf, base + m.w, m.n * 4), 4, true));
    g.setIndex(new THREE.BufferAttribute(m.n < 65536 ? new Uint16Array(buf, base + m.i, m.t) : new Uint32Array(buf, base + m.i, m.t), 1));
    out[m.name] = g;
  }
  return out;
}

// a small 3D texture of cells: R = strands, G = soft noise
function strandTexture() {
  const N = 48, C = 6, d = new Uint8Array(N * N * N * 2), pts = [];
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < C * C * C; i++) pts.push([rnd(), rnd(), rnd(), rnd()]);
  const v = Array.from({ length: 512 }, rnd), s = (t) => t * t * (3 - 2 * t);
  let o = 0;
  for (let z = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const px = (x / N) * C, py = (y / N) * C, pz = (z / N) * C, ix = px | 0, iy = py | 0, iz = pz | 0; let best = 9, hh = 1;
    for (let k = -1; k < 2; k++) for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) {
      const p = pts[((ix + i + C) % C) + C * (((iy + j + C) % C) + C * ((iz + k + C) % C))], a = ix + i + p[0] - px, b = iy + j + p[1] - py, c = iz + k + p[2] - pz, q = a * a + b * b + c * c;
      if (q < best) { best = q; hh = p[3]; }
    }
    d[o++] = 255 * clamp((1 - Math.sqrt(best) * 1.05) * (0.72 + 0.4 * hh));
    const fx = (x / N) * 8, fy = (y / N) * 8, fz = (z / N) * 8, a = fx | 0, b = fy | 0, c = fz | 0, u = s(fx - a), w = s(fy - b), t = s(fz - c), g = (i, j, k) => v[((a + i) & 7) + 8 * (((b + j) & 7) + 8 * ((c + k) & 7))];
    d[o++] = 255 * lerp(lerp(lerp(g(0, 0, 0), g(1, 0, 0), u), lerp(g(0, 1, 0), g(1, 1, 0), u), w), lerp(lerp(g(0, 0, 1), g(1, 0, 1), u), lerp(g(0, 1, 1), g(1, 1, 1), u), w), t);
  }
  const T = new THREE.Data3DTexture(d, N, N, N); T.format = THREE.RGFormat; T.wrapS = T.wrapT = T.wrapR = THREE.RepeatWrapping; T.minFilter = THREE.LinearMipmapLinearFilter; T.magFilter = THREE.LinearFilter; T.generateMipmaps = true; T.unpackAlignment = 1; T.needsUpdate = true;
  return T;
}
let strands = null;

// kind: 0 wool and lamb face, 1 hair and beard, 2 skin, 3 cloth
function bodyMaterial(kind, shells) {
  strands = strands || strandTexture();
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0, envMapIntensity: 1 });
  const fur = kind < 2;
  m.defines = { KIND: kind }; if (shells) { m.defines.SHELLS = 1; m.alphaToCoverage = true; }
  m.userData.u = { strandTex: { value: strands }, uT: { value: 0 }, uFluff: { value: 1 }, uSun: { value: V(0, 1, 0) }, uSunCol: { value: new THREE.Color(1, 1, 1) } };
  m.customProgramCacheKey = () => "body" + kind + (shells ? "s" : "");
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, m.userData.u);
    s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>
      attribute vec4 tint, aux; attribute float shell;
      varying vec4 vTint, vAux; varying vec3 vBind; varying float vShell; varying vec3 vWP; uniform float uFluff, uT;`)
      .replace("#include <begin_vertex>", `vec3 transformed = position; vTint = tint; vAux = aux; vBind = position; vShell = 0.;
      #ifdef SHELLS
        vShell = shell; float L = aux.x * .05 * uFluff;
        vec3 dir = normal;
        #if KIND == 1
          dir = normalize(normal * .75 + vec3(0., -.75, 0.) + .25 * sin(position.zxy * 90.));
        #else
          dir = normalize(normal + vec3(-.12, -.32, 0.) * shell);
        #endif
        transformed += dir * L * shell;
      #endif`)
      .replace("#include <project_vertex>", `#include <project_vertex>
        vWP = (modelMatrix * vec4(transformed, 1.)).xyz;`);
    s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>
      precision highp sampler3D;
      uniform sampler3D strandTex; uniform vec3 uSun, uSunCol;
      varying vec4 vTint, vAux; varying vec3 vBind; varying float vShell; varying vec3 vWP;
      float furH; 
      float clump(vec3 p){ vec3 q = p + .004 * (texture(strandTex, p * 14.).ggg - .5); return texture(strandTex, q * 9.5).r * .75 + texture(strandTex, q.zxy * 19. + .37).r * .35; }`)
      .replace("#include <color_fragment>", `
      diffuseColor.rgb *= vTint.rgb * (KIND == 0 ? vec3(.78, .8, .86) : vec3(1.)); float ao = vTint.a; vec3 bumpN = vec3(0.); float fine = clamp(.0042 / max(length(fwidth(vBind)), 1e-6), .15, 1.);
      #if KIND == 0
        float woolly = smoothstep(.12, .34, vAux.x);
        float c0 = clump(vBind);
        float st = texture(strandTex, vBind * 62. + vShell * .05 * vec3(sin(vBind.y * 300.), 0., cos(vBind.x * 300.))).r;
        furH = mix(st * 1.25, c0 * .8 + st * .42, woolly);
        if (woolly > .01) { float e = .0022; bumpN = woolly * vec3(clump(vBind + vec3(e,0,0)) - c0, clump(vBind + vec3(0,e,0)) - c0, clump(vBind + vec3(0,0,e)) - c0) * 2.6; }
        diffuseColor.rgb *= mix(1., mix(.98, mix(.68, 1.08, smoothstep(.1, .8, c0 * .8 + vShell * .3)), fine), woolly);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1., .9, .74), woolly * .3 * fine * (1. - smoothstep(.1, .7, c0 * .6 + vShell * .5)));
      #elif KIND == 1
        float topk = smoothstep(1.76, 1.66, vBind.y);
        vec3 hq = vec3(vBind.x * 80., vBind.y * 5., vBind.z * mix(5., 80., topk)) + .3 * sin(vBind.yyy * vec3(23., 0., 29.) + vBind.zxx * 14.);
        float st = texture(strandTex, hq).r, s2 = texture(strandTex, hq * vec3(.33, .5, .33) + .2).r;
        furH = st * .85 + s2 * .5; float e = .0011;
        float a0 = st + s2;
        bumpN = vec3(texture(strandTex, hq + vec3(e * 95., 0, 0)).r - st, 0., texture(strandTex, hq + vec3(0, 0, e * 95.)).r - st) * .6;
        diffuseColor.rgb *= mix(.62, 1.4, smoothstep(.2, 1.35, a0)) * mix(.8, 1.1, vShell);
      #elif KIND == 2
        float po = texture(strandTex, vBind * 70.).g; diffuseColor.rgb *= .95 + .1 * po; furH = 1.;
      #else
        vec3 cq = vBind * vec3(30., 34., 30.); float sl = texture(strandTex, cq).g, wv = texture(strandTex, vBind * vec3(11., 2.2, 11.)).g; furH = 1.;
        diffuseColor.rgb *= .86 + .12 * sl + .16 * wv; float e = .003;
        bumpN = vec3(texture(strandTex, cq + vec3(e * 30., 0, 0)).g - sl, texture(strandTex, cq + vec3(0, e * 34., 0)).g - sl, texture(strandTex, cq + vec3(0, 0, e * 30.)).g - sl) * .13;
      #endif
      #ifdef SHELLS
        float edge = max(fwidth(furH), mix(.22, .03, fine)) * 1.1;
        diffuseColor.a = smoothstep(-edge, edge, furH - vShell * 1.02 + .02);
        if (vAux.x < .012 || diffuseColor.a < .04) discard;
      #endif
      ao = mix(ao, 1., .05); diffuseColor.rgb *= mix(vec3(.5, .4, .34), vec3(1.), ao);`)
      .replace("#include <roughnessmap_fragment>", `float roughnessFactor = vAux.y;`)
      .replace("#include <normal_fragment_maps>", `
      { // small bumps, carried from the sculpted pose to the moving one by the surface itself
        vec3 dpx = dFdx(vWP), dpy = dFdy(vWP), bpx = dFdx(vBind), bpy = dFdy(vBind);
        float hx = dot(bumpN, bpx) / max(length(bpx), 1e-6), hy = dot(bumpN, bpy) / max(length(bpy), 1e-6);
        vec3 wx = (viewMatrix * vec4(normalize(dpx + 1e-7), 0.)).xyz, wy = (viewMatrix * vec4(normalize(dpy + 1e-7), 0.)).xyz;
        normal = normalize(normal - (wx * hx + wy * hy) * fine * ${fur ? "2.2" : "1.6"});
      }`)
      .replace("#include <aomap_fragment>", `
        reflectedLight.indirectDiffuse *= mix(KIND == 0 ? .62 : .42, 1., ao); reflectedLight.indirectSpecular *= ao * ao;
        { vec3 vd = normalize(vViewPosition), sd = normalize((viewMatrix * vec4(uSun, 0.)).xyz);
          float rim = pow(1. - clamp(dot(normal, vd), 0., 1.), 3.), back = pow(clamp(dot(-vd, sd) * .5 + .5, 0., 1.), 2.);
          #if KIND == 0
            reflectedLight.directDiffuse += diffuseColor.rgb * uSunCol * (rim * (.08 + .75 * back) + .05 * clamp(dot(normal, sd) * .5 + .5, 0., 1.)) * ao * .5;
          #elif KIND == 1
            reflectedLight.directDiffuse += diffuseColor.rgb * uSunCol * rim * (.2 + 1.6 * back) * ao * .6;
          #elif KIND == 2
            float w = clamp(dot(normal, sd) * .6 + .4, 0., 1.);
            reflectedLight.directDiffuse += diffuseColor.rgb * uSunCol * vec3(.9, .34, .2) * (w * (1. - w)) * .22 * ao;
          #else
            reflectedLight.directDiffuse += diffuseColor.rgb * uSunCol * rim * (.05 + .3 * back) * ao * .5;
          #endif
          reflectedLight.directSpecular *= ao;
        }`);
  };
  return m;
}
function shellGeometry(g, n) {
  const q = new THREE.InstancedBufferGeometry(); q.index = g.index; for (const k in g.attributes) q.setAttribute(k, g.attributes[k]);
  const s = new Float32Array(n); for (let i = 0; i < n; i++) s[i] = (i + 1) / n;
  q.setAttribute("shell", new THREE.InstancedBufferAttribute(s, 1)); q.instanceCount = n; return q;
}
function skeleton(list) {
  const bones = list.map((b) => { const o = new THREE.Bone(); o.name = b.n; o.userData.at = V(...b.at); return o; }), by = {};
  list.forEach((b, i) => { by[b.n] = bones[i]; const p = b.p < 0 ? V() : V(...list[b.p].at); bones[i].position.copy(V(...b.at).sub(p)); bones[i].userData.rest = bones[i].position.clone(); if (b.p >= 0) bones[b.p].add(bones[i]); });
  bones[0].updateMatrixWorld(true);
  return { bones, by, sk: new THREE.Skeleton(bones) };
}
class Figure {
  constructor(bones) { this.group = new THREE.Group(); Object.assign(this, skeleton(bones)); this.group.add(this.bones[0]); this.mats = []; }
  skin(g, kind, shells = 0) {
    const add = (geo, mat, sh) => { const m = new THREE.SkinnedMesh(geo, mat); m.frustumCulled = false; m.castShadow = !sh; m.receiveShadow = true; this.group.add(m); m.bind(this.sk, new THREE.Matrix4()); this.mats.push(mat); return m; };
    const base = add(g, bodyMaterial(kind, false));
    if (shells) add(shellGeometry(g, shells), bodyMaterial(kind, true), true);
    return base;
  }
  light(sun, col, t) { for (const m of this.mats) { const u = m.userData.u; u.uSun.value.copy(sun); u.uSunCol.value.copy(col); u.uT.value = t; } }
  rot(n, x, y, z) { this.by[n].rotation.set(x, y, z, "YZX"); }
}

// ================================================================= LAMB
const spring = () => ({ x: 0, v: 0 });
const pull = (s, to, k, d, dt) => { const n = Math.ceil(dt / 0.012); for (let i = 0; i < n; i++) { s.v += ((to - s.x) * k - s.v * d) * (dt / n); s.x += s.v * (dt / n); } return s.x; };
export class Lamb extends Figure {
  constructor(M, q) {
    super(M.bones.lamb);
    this.skin(M.lambBody, 0, q.shells); this.skin(M.lambHead, 0, Math.ceil(q.shells * 0.6));
    // eyes: dark and shiny, with an amber ring
    const c = document.createElement("canvas"); c.width = c.height = 128; const x = c.getContext("2d");
    x.fillStyle = "#1a0f0a"; x.fillRect(0, 0, 128, 128);
    const gr = x.createRadialGradient(64, 64, 8, 64, 64, 50); gr.addColorStop(0, "#5b3417"); gr.addColorStop(0.7, "#6d4520"); gr.addColorStop(1, "#160c08");
    x.fillStyle = gr; x.beginPath(); x.arc(64, 64, 52, 0, 7); x.fill(); x.fillStyle = "#050302"; x.beginPath(); x.ellipse(64, 64, 33, 21, 0, 0, 7); x.fill();
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const eg = new THREE.SphereGeometry(M.eye.r, 24, 18, 0, PI * 2), pos = eg.attributes.position, uv = eg.attributes.uv;
    for (let i = 0; i < pos.count; i++) uv.setXY(i, 0.5 + pos.getX(i) / M.eye.r / 2.1, 0.5 + pos.getY(i) / M.eye.r / 2.1);
    const em = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.06, metalness: 0, envMapIntensity: 1.6 });
    const glint = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const H = this.by.head, at = H.userData.at; this.lids = [];
    for (const s of [-1, 1]) {
      const h = new THREE.Group(); h.position.set(M.eye.c[0] - at.x, M.eye.c[1] - at.y, M.eye.c[2] * s); h.rotation.set(0, s > 0 ? 0.42 : PI - 0.42, 0); H.add(h);
      const e = new THREE.Mesh(eg, em); h.add(e);
      const g = new THREE.Mesh(new THREE.SphereGeometry(0.0019, 8, 6), glint); g.position.set((s > 0 ? 1 : -1) * 0.0045, 0.007, M.eye.r * 0.93); h.add(g);
      const lid = new THREE.Mesh(new THREE.SphereGeometry(M.eye.r * 1.05, 20, 10, 0, PI * 2, 0, PI / 2), new THREE.MeshStandardMaterial({ color: 0xb08f76, roughness: 0.9, side: THREE.DoubleSide })); h.add(lid); this.lids.push(lid);
    }
    this.by.head.position.multiplyScalar(0.8); this.by.head.scale.setScalar(1.13); this.by.neck.position.multiplyScalar(0.97);
    this.S = { ear: spring(), head: spring(), tail: spring(), sq: spring(), pitch: spring(), look: spring() };
    this.phi = 0; this.t = 0; this.blink = 2; this.flick = 1.5; this.earF = 0; this.w = { walk: 0, run: 0 }; this.lookT = 0; this.lookTo = 0; this.graze = 0;
  }
  // o: speed (m/s), air (0..1 or -1 on the ground), happy 0..1, held 0..1, look (turn head to camera), graze 0..1, crouch 0..1
  pose(dt, o) {
    this.t += dt; const t = this.t, by = this.by, S = this.S, held = o.held || 0;
    const run = smooth(1.5, 3, o.speed), walk = smooth(0.05, 0.35, o.speed) * (1 - run);
    this.w.run += (run - this.w.run) * min(1, dt * 7); this.w.walk += (walk - this.w.walk) * min(1, dt * 7);
    const R = this.w.run, W = this.w.walk, still = 1 - max(R, W), air = o.air, inAir = air >= 0 ? 1 : 0;
    this.phi += (dt * PI * 2 * o.speed) / lerp(0.62, 1.3, R) * (inAir ? 0.15 : 1);
    const p = this.phi, h = o.happy, sad = 1 - smooth(0.12, 0.4, h), G = o.graze || 0;
    // legs: walk = four beats, run = a springy bound
    const leg = (up, lo, ho, mid, wp, rp) => {
      const a = p + wp, b = p + rp, front = !mid;
      let sw = W * 0.42 * sin(a) + R * (0.72 * sin(b) + (front ? 0.08 : -0.02)), fx = W * 0.95 * max(0, cos(a)) + R * 1.35 * max(0, cos(b - 0.15));
      let hoof = W * 0.5 * max(0, cos(a - 0.6)) + R * 0.9 * max(0, cos(b - 0.7));
      if (inAir) { // over an obstacle: fronts tuck then reach, backs push then tuck
        const u = air, k = smooth(0, 0.16, u) * (1 - smooth(0.9, 1, u));
        const S1 = front ? lerp(0.95, 0.5, smooth(0.45, 0.95, u)) : lerp(-0.85, 0.55, smooth(0.42, 0.9, u));
        const F1 = front ? lerp(1.75, 0.12, smooth(0.42, 0.9, u)) : lerp(0.1, 1.15, smooth(0.38, 0.75, u)) * (1 - 0.7 * smooth(0.85, 1, u));
        sw = lerp(sw, S1 + (rp % 1) * 0.12, k); fx = lerp(fx, F1, k); hoof = lerp(hoof, front ? 0.7 * (1 - u) : 0.5, k);
      }
      const cr = (o.crouch || 0) * 0.75; fx += cr; sw += front ? cr * 0.35 : cr * 0.45;
      if (held) { sw = lerp(sw, front ? 0.55 + (wp > 2 ? 0.18 : -0.1) : 0.75 + (wp > 4 ? 0.2 : 0), held); fx = lerp(fx, front ? 1.45 - (wp > 2 ? 0.5 : 0) : 0.95, held); hoof = lerp(hoof, 0.75, held); }
      if (front) { this.rot(up, 0, 0, sw + fx * 0.28); this.rot(lo, 0, 0, -fx); this.rot(ho, 0, 0, -hoof * 0.8); }
      else { this.rot(up, 0, 0, sw + fx * 0.38); this.rot(mid, 0, 0, -fx * 0.95); this.rot(lo, 0, 0, fx * 0.85); this.rot(ho, 0, 0, -hoof * 0.7); }
    };
    leg("fUpL", "fLoL", "fHoL", null, 0, 0.0); leg("fUpR", "fLoR", "fHoR", null, PI, 0.55);
    leg("bUpL", "bLoL", "bHoL", "bMiL", PI * 1.5, PI + 0.35); leg("bUpR", "bLoR", "bHoR", "bMiR", PI * 0.5, PI + 0.8);
    // body
    const bound = R * sin(p + 0.5) * (1 - inAir), vyN = inAir ? cos(PI * air) : 0;
    const pitch = pull(S.pitch, bound * 0.13 + vyN * 0.42 * (held ? 0 : 1) - (o.crouch || 0) * 0.05, 260, 24, dt);
    const sq = pull(S.sq, 0, 420, 18, dt), br = sin(t * 2.6) * 0.004 * still;
    const root = by.root; root.position.copy(root.userData.rest);
    root.position.y += br + W * 0.008 * abs(sin(p)) + R * (0.05 * max(0, sin(p + 0.9)) - 0.015) * (1 - inAir) - (o.crouch || 0) * 0.055 - sad * 0.012 * still + sq * 0.5;
    this.rot("root", W * 0.04 * sin(p), 0, pitch * (1 - held));
    this.rot("hips", 0, held * -0.18, R * (0.2 * sin(p + PI * 0.75)) * (1 - inAir) - vyN * 0.1 + held * 0.22); this.rot("chest", 0, held * 0.18, -R * 0.12 * sin(p + PI * 0.75) * (1 - inAir) - held * 0.1);
    // neck and head: level while running, low when it's quiet, curious when standing
    this.lookT -= dt; if (this.lookT < 0) { this.lookT = 1.2 + Math.random() * 2.6; this.lookTo = still > 0.5 ? (Math.random() - 0.4) * 1.1 : (Math.random() - 0.3) * 0.3; }
    const look = pull(S.look, lerp(this.lookTo * (1 - G), o.look || 0, o.lookW || 0), 46, 12, dt);
    const nod = pull(S.head, W * 0.07 * sin(p * 2 + 0.6) + bound * 0.12 + sq * 2, 200, 16, dt);
    const lift = lerp(0.12 * h - 0.55 * sad, 0, held) - G * 1.25 - R * 0.22;
    this.rot("neck", look * 0.25, look * 0.45, lift - pitch * 0.5 + nod * 0.6 + held * 0.02);
    this.rot("head", (o.tilt || 0) + look * 0.1, look * 0.6, -lift * 0.55 - pitch * 0.4 - nod * 0.4 + G * 0.35 - sad * 0.12 + held * 0.05);
    // ears flop behind the movement; tail wiggles when happy
    this.flick -= dt; if (this.flick < 0) { this.flick = 1 + Math.random() * 3; this.earF = 1; } this.earF *= Math.exp(-dt * 9);
    const e = pull(S.ear, bound * 0.5 + vyN * 0.9 + sq * 6 + R * 0.2, 130, 9, dt), fl = this.earF * sin(t * 40) * 0.35, dr = sad * 0.55 - 0.1 * h;
    this.rot("earR", dr + e * 0.5 + fl, R * 0.35, 0); this.rot("earL", -dr - e * 0.5, -R * 0.35, 0);
    const wag = pull(S.tail, sin(t * lerp(5, 21, h)) * lerp(0.1, 0.75, smooth(0.35, 0.9, h)) * (1 - R * 0.5), 500, 26, dt);
    this.rot("tail", wag, 0, -0.1 - R * 0.5 - vyN * 0.4 + sad * 0.12);
    // blink, and happy half-closed eyes in his arms
    this.blink -= dt; if (this.blink < -0.16) this.blink = 1.5 + Math.random() * 3.5;
    const cl = max(this.blink < 0 ? sin((-this.blink / 0.16) * PI) : 0, sad * 0.32, held * (o.cosy || 0) * 0.42);
    for (const l of this.lids) l.rotation.x = lerp(-0.62, 0.95, cl);
  }
  land(v) { this.S.sq.v -= v; }
}

// ================================================================= SHEPHERD
const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), m1 = new THREE.Matrix4(), m2 = new THREE.Matrix4();
const basis = (m, x, yHint) => { const X = x.clone().normalize(), Z = V().crossVectors(X, yHint).normalize(), Y = V().crossVectors(Z, X); return m.makeBasis(X, Y, Z); };
export class Shepherd extends Figure {
  constructor(M, q) {
    super(M.bones.shep);
    this.skin(M.shepBody, 3); this.skin(M.shepFace, 2); this.skin(M.shepHair, 1, Math.ceil(q.shells * 0.8));
    const mat = bodyMaterial(2, false), R = M.hand, Lg = R; this.mats.push(mat);
    const mir = R.clone(); { const P = mir.attributes.position.clone(), N = mir.attributes.normal.clone(); for (let i = 0; i < P.count; i++) { P.setZ(i, -P.getZ(i)); N.setZ(i, -N.getZ(i)); } mir.setAttribute("position", P); mir.setAttribute("normal", N); const I = Array.from(R.index.array); for (let i = 0; i < I.length; i += 3) { const a = I[i]; I[i] = I[i + 1]; I[i + 1] = a; } mir.setIndex(I); }
    this.hands = {};
    for (const [s, g] of [["L", Lg], ["R", mir]]) { const h = new THREE.Mesh(g, mat); h.castShadow = h.receiveShadow = true; this.by["hand" + s].add(h); this.hands[s] = h; }
    this.arm = {};
    for (const s of ["L", "R"]) {
      const a = this.by["arm" + s].userData.at, e = this.by["fore" + s].userData.at, w = this.by["hand" + s].userData.at, d1 = e.clone().sub(a), d2 = w.clone().sub(e), h = V().crossVectors(d1, V(1, 0, 0)).normalize();
      this.arm[s] = { l1: d1.length(), l2: d2.length(), b1: basis(new THREE.Matrix4(), d1, h).invert(), b2: basis(new THREE.Matrix4(), d2, h).invert(), a };
    }
    // the staff, standing beside his left shoulder
    const pts = [V(0, 0, 0), V(0.012, 0.6, 0.006), V(-0.01, 1.2, 0), V(0, 1.72, 0), V(0.002, 1.86, 0), V(0.045, 1.965, 0), V(0.115, 1.98, 0), V(0.165, 1.92, 0), V(0.158, 1.845, 0), V(0.128, 1.815, 0)];
    const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 90, 0.0165, 9), tp = tube.attributes.position; for (let i = 0; i < tp.count; i++) { const y = tp.getY(i), k = 1 + 0.12 * sin(y * 31) * sin(y * 13 + 1); void k; tp.setX(i, tp.getX(i) + 0.003 * sin(y * 19)); }
    const wood = new THREE.MeshStandardMaterial({ color: 0x7a5230, roughness: 0.75 }); this.staff = new THREE.Mesh(tube, wood); this.staff.castShadow = true; this.group.add(this.staff);
    this.t = 0; this.walkP = 0;
  }
  // put a hand at `to` (figure space): f = where the fingers point, back = which way the back of the hand faces
  reach(s, to, pole, f, back) {
    const A = this.arm[s], chest = this.by.chest; chest.updateWorldMatrix(true, false); m1.copy(this.group.matrixWorld).invert().multiply(chest.matrixWorld); // chest in figure space
    const inv = m2.copy(m1).invert(), T = to.clone().applyMatrix4(inv), O = this.by["arm" + s].position.clone(), P = pole.clone().transformDirection(inv);
    const d = T.clone().sub(O); let L = clamp(d.length(), 0.12, (A.l1 + A.l2) * 0.995); d.normalize();
    const ca = (A.l1 * A.l1 + L * L - A.l2 * A.l2) / (2 * A.l1 * L), sa = Math.sqrt(max(0, 1 - ca * ca)); P.addScaledVector(d, -P.dot(d)).normalize();
    const E = O.clone().addScaledVector(d, A.l1 * ca).addScaledVector(P, A.l1 * sa), W = O.clone().addScaledVector(d, L), d1 = E.clone().sub(O), d2 = W.clone().sub(E), h = V().crossVectors(d1, d2); if (h.lengthSq() < 1e-8) h.set(0, 0, 1); h.normalize();
    q1.setFromRotationMatrix(basis(new THREE.Matrix4(), d1, h).multiply(A.b1)); this.by["arm" + s].quaternion.copy(q1);
    q2.setFromRotationMatrix(basis(new THREE.Matrix4(), d2, h).multiply(A.b2)); this.by["fore" + s].quaternion.copy(q1.clone().invert().multiply(q2));
    const X = f.clone().transformDirection(inv), Y = back.clone().transformDirection(inv); const Z = V().crossVectors(X, Y).normalize(); Y.crossVectors(Z, X);
    this.by["hand" + s].quaternion.copy(q2.clone().invert().multiply(new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z))));
  }
  // open 0..1: arms held out, hold 0..1: cradling, speed: walking
  pose(dt, o) {
    this.t += dt; const t = this.t, w = smooth(0.05, 0.5, o.speed); this.walkP += dt * o.speed * 5.2; const p = this.walkP, open = o.open, hold = o.hold;
    const root = this.by.root; root.position.copy(root.userData.rest); root.position.y += w * 0.018 * abs(sin(p)) - 0.008 * w - open * 0.03;
    this.rot("root", w * 0.02 * sin(p), w * 0.05 * sin(p), -open * 0.07); this.rot("chest", 0, -w * 0.08 * sin(p), sin(t * 1.5) * 0.008 - open * 0.1 * (1 - hold) + hold * 0.02);
    this.rot("neck", 0, -hold * 0.14, -0.05 - open * 0.08 - hold * 0.16); this.rot("head", -hold * 0.05 + 0.02 * sin(t * 0.8), hold * -0.22 + 0.03 * sin(t * 0.6), -0.06 - open * 0.12 - hold * 0.2 + sin(t * 1.5 + 0.6) * 0.008);
    this.rot("legL", 0, 0, w * 0.34 * sin(p)); this.rot("legR", 0, 0, -w * 0.34 * sin(p));
    this.staff.position.set(0.05, 0, -0.42); this.staff.rotation.set(0.12, 0, 0.0);
    const mix = (a, b, c) => { const v = V(...a).lerp(V(...b), open); return v.lerp(V(...c), hold); };
    const sway = 0.03 * sin(t * 1.5) * open;
    this.reach("R", mix([0.1 - w * 0.12 * sin(p), 0.93, 0.33], [0.46, 1.0 + sway, 0.3], o.holdR ? o.holdR.at : [0.37, 1.17, 0.19]), mix([-0.6, -0.5, 0.5], [-0.3, -0.8, 0.6], [-0.35, -0.75, 0.65]), mix([0.25, -1, 0.05], [0.93, -0.12, -0.28], o.holdR ? o.holdR.f : [0.12, 0.2, -1]), mix([0.1, 0.1, 1], [-0.1, -0.85, 0.5], o.holdR ? o.holdR.b : [0.92, -0.25, 0.1]));
    this.reach("L", mix([0.1, 1.17, -0.33], [0.46, 1.0 - sway, -0.3], o.holdL ? o.holdL.at : [0.36, 1.05, -0.17]), mix([-0.5, -0.8, -0.5], [-0.3, -0.8, -0.6], [-0.2, -0.85, -0.6]), mix([0.55, -0.12, -0.75], [0.93, -0.12, 0.28], o.holdL ? o.holdL.f : [0.1, 0.12, 1]), mix([0.9, 0.05, 0.3], [-0.1, -0.85, -0.5], o.holdL ? o.holdL.b : [0.8, -0.6, 0]));
  }
}
