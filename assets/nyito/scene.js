/* AI-tananyagok — a nyitóoldal 3D modellje (three.js 0.169, helyi másolat: /assets/vendor/)
   © 2026 Csaplár Dániel · CC BY-NC-SA 4.0 */
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";

const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const $ = (s, r) => (r || document).querySelector(s);
const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
function cssVar(n) { return getComputedStyle(document.documentElement).getPropertyValue(n).trim(); }
function isLight() { const t = document.documentElement.getAttribute("data-theme"); return t ? t === "light" : matchMedia("(prefers-color-scheme: light)").matches; }

/* determinisztikus véletlen, hogy minden betöltéskor ugyanaz legyen */
let seed = 7;
function rnd() { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }

export function mountModel(host, opts = {}) {
  const canvas = document.createElement("canvas");
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "Egy nyelvi modell térbeli vázlata alulról felfelé: tokenek, beágyazás, reziduális sáv, figyelem, MLP és kimenet. " + (reduce ? "" : "A jel felfut a rétegeken, a kiválasztott szó pedig visszakerül a bemenetre. ") + "Húzással forgatható.");
  canvas.tabIndex = 0;
  host.appendChild(canvas);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(1.75, devicePixelRatio || 1));
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 200);
  const root = new THREE.Group(); scene.add(root);

  /* ---------------- anyagok (témától függő színekkel) ---------------- */
  const C = {};
  function readColors() {
    const L = isLight();
    C.light = L;
    C.gold = new THREE.Color(cssVar("--gold") || "#e8b44c");
    C.q = new THREE.Color(cssVar("--q") || "#86b4ff");
    C.k = new THREE.Color(cssVar("--k") || "#f39a5b");
    C.v = new THREE.Color(cssVar("--v") || "#62d296");
    C.edge = new THREE.Color(L ? "#3b3f46" : "#d8dde6");
    C.glass = new THREE.Color(L ? "#ffffff" : "#9fb4d8");
    C.ink = cssVar("--ink") || "#ece9e3";
  }
  readColors();
  // háttér: sötét módban a ragyogás-utófeldolgozás átlátszatlan képet ad, ezért a vászon
  // pontosan az oldal hátterével töltődik ki; világosban átlátszó marad
  function applyClear() {
    const c = new THREE.Color(cssVar("--bg") || "#0b0c0e");
    // a sötét mód utófeldolgozási lánca a háttérszínt még egyszer sRGB-be alakítja, ezért előre visszaalakítjuk
    if (!C.light) c.convertSRGBToLinear();
    renderer.setClearColor(c, C.light ? 0 : 1);
  }
  applyClear();

  /* ---------------- közös, időben változó értékek (minden árnyaló ezt látja) ---------------- */
  const U = {
    uTime: { value: 0 },          // az élő mozgás órája (megállítva áll)
    uWave: { value: -2 },         // milyen magasan jár éppen a felfelé futó jel
    uAmt: { value: 0 },           // a jel ereje (0: nincs)
    uReveal: { value: reduce ? 1 : 0 },
    uLight: { value: C.light ? 1 : 0 },
    uGold: { value: C.gold.clone() }, uHead: { value: new THREE.Color() }
  };
  const waveAt = y => U.uAmt.value * Math.exp(-Math.pow((U.uWave.value - y) / 0.85, 2));

  const regions = {}; // név → { edges, faces, vox, solids, on, hot }
  function reg(name) { return regions[name] || (regions[name] = { edges: [], faces: [], vox: [], solids: [], on: 1, hot: 0, y: 0 }); }

  /* üveglap: peremfény (Fresnel) és a széle felé erősödő fény */
  const GLASS_V = `varying vec3 vN; varying vec3 vP; varying vec3 vL; uniform vec3 uHalf;
    void main(){ vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position,1.0); vP = -mv.xyz; vL = position / uHalf; gl_Position = projectionMatrix * mv; }`;
  const GLASS_F = `varying vec3 vN; varying vec3 vP; varying vec3 vL; uniform vec3 uCol; uniform vec3 uGold; uniform float uOp, uHot, uW;
    void main(){ float f = pow(clamp(1.0 - abs(dot(normalize(vN), normalize(vP))), 0.0, 1.0), 2.2);
      float rim = pow(max(abs(vL.x), abs(vL.z)), 9.0);
      float a = uOp * (0.30 + 1.1 * f + 1.2 * rim) + uW * (0.04 + 0.14 * rim + 0.08 * f);
      gl_FragColor = vec4(mix(uCol, uGold, clamp(uHot * 0.7 + uW * 0.8, 0.0, 1.0)), min(a, 0.7));
      #include <colorspace_fragment>
    }`;
  const barGeo = new THREE.BoxGeometry(1, 1, 1), M4 = new THREE.Matrix4();
  /* az élek vékony hasábok, nem 1 képpontos vonalak: közelről vastagabbak, és simán rajzolódnak */
  function edgeBars(w, h, d, t, mat) {
    const inst = new THREE.InstancedMesh(barGeo, mat, 12); let k = 0;
    const put = (sx, sy, sz, x, y, z) => inst.setMatrixAt(k++, M4.makeScale(sx, sy, sz).setPosition(x, y, z));
    [-1, 1].forEach(a => [-1, 1].forEach(b => {
      put(w + t, t, t, 0, a * h / 2, b * d / 2); put(t, h + t, t, a * w / 2, 0, b * d / 2); put(t, t, d + t, a * w / 2, b * h / 2, 0);
    }));
    inst.frustumCulled = false; return inst;
  }
  function glassBox(name, w, h, d, x, y, z, o = {}) {
    const g = new THREE.Group(); g.position.set(x, y, z); (o.parent || root).add(g);
    const face = new THREE.ShaderMaterial({ vertexShader: GLASS_V, fragmentShader: GLASS_F, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { uCol: { value: C.glass.clone() }, uGold: U.uGold, uOp: { value: 0 }, uHot: { value: 0 }, uW: { value: 0 }, uHalf: { value: new THREE.Vector3(w / 2, h / 2, d / 2) } } });
    g.add(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), face));
    const edge = new THREE.MeshBasicMaterial({ color: C.edge.clone(), transparent: true, opacity: 0.5, depthWrite: false });
    g.add(edgeBars(w, h, d, o.t || 0.022, edge));
    const r = reg(name), item = { y, op: o.opacity ?? 0.07, vis: 1, flash: 0 };
    r.faces.push({ m: face, item }); r.edges.push({ m: edge, item });
    return Object.assign(g, { item });
  }

  /* oszlopmező egy lap tetején: alulról nő, a jel áthaladásakor megemelkedik és felfénylik */
  const VOX_V = `attribute float aR; uniform float uTime, uWave, uAmt, uY, uGrow; varying float vS, vH, vW; float sq(float x){ return x * x; }
    void main(){ vec4 c = instanceMatrix * vec4(0.0,0.0,0.0,1.0); float far = length(c.xz);
      vW = uAmt * exp(-sq((uWave - uY - far * 0.16 + 0.3) / 0.75));
      vec3 p = position; float lift = 1.0 + vW * (0.5 + aR * uGrow) + 0.10 * sin(uTime * 1.1 + aR * 6.283 + far);
      p.y *= lift; vH = position.y; vec3 n = abs(normal); vS = n.y * 1.0 + n.x * 0.62 + n.z * 0.40;
      gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(p, 1.0); }`;
  const VOX_F = `uniform vec3 uCol, uGold; uniform float uOp, uLight; varying float vS, vH, vW;
    void main(){ float s = mix(vS * (0.35 + 0.65 * vH), 0.62 + 0.38 * vS, uLight);
      vec3 col = uCol * s * mix(0.95, 1.0, uLight); col = mix(col, uGold * mix(1.25, 1.0, uLight) * (0.4 + 0.6 * vS), clamp(vW * (0.25 + 0.75 * vH), 0.0, 1.0) * 0.85);
      gl_FragColor = vec4(col, uOp);
      #include <colorspace_fragment>
    }`;
  const voxGeo = new THREE.BoxGeometry(1, 1, 1); voxGeo.translate(0, 0.5, 0);
  function voxels(name, nx, nz, w, d, x, y, z, color, size, hmax, density, grow = 1.5) {
    const geo = voxGeo.clone(), R = new Float32Array(nx * nz);
    const mat = new THREE.ShaderMaterial({ vertexShader: VOX_V, fragmentShader: VOX_F, transparent: true,
      uniforms: { ...U, uCol: { value: color().clone() }, uOp: { value: 0.95 }, uY: { value: y }, uGrow: { value: grow } } });
    const inst = new THREE.InstancedMesh(geo, mat, nx * nz); let k = 0;
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      if (rnd() > density) continue;
      // lágy domborzat a teljes véletlen helyett: így összefüggő mintának látszik
      const u = i / nx, v = j / nz, hill = 0.5 + 0.5 * Math.sin(u * 7.1 + v * 3.3) * Math.cos(v * 5.7 - u * 2.1);
      const h = 0.04 + hmax * (0.25 + 0.55 * hill + 0.35 * rnd());
      R[k] = rnd(); inst.setMatrixAt(k++, M4.makeScale(size, h, size).setPosition(x - w / 2 + (i + 0.5) * w / nx, y, z - d / 2 + (j + 0.5) * d / nz));
    }
    inst.count = k; geo.setAttribute("aR", new THREE.InstancedBufferAttribute(R, 1)); inst.frustumCulled = false;
    root.add(inst); reg(name).vox.push({ m: mat, color }); return inst;
  }

  /* szó egy átlátszó lapon */
  function wordTexture(word) {
    const cv = document.createElement("canvas"); cv.width = 256; cv.height = 256;
    const x = cv.getContext("2d");
    x.font = `600 ${word.length > 6 ? 50 : 76}px Literata, Georgia, serif`; x.textAlign = "center"; x.textBaseline = "middle";
    x.lineJoin = "round"; x.lineWidth = 14; x.strokeStyle = C.light ? "rgba(255,255,255,.8)" : "rgba(10,12,16,.75)"; x.strokeText(word, 128, 132);
    x.fillStyle = C.light ? "#15171b" : "#fbf6ea"; x.fillText(word, 128, 132);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
  }

  /* ---------------- a modell ---------------- */
  const LAY = { tok: 0.45, emb: 1.55, res: 3.05, att: 4.75, mlp: 6.55, out: 8.2, top: 9.35 };
  const words = ["A", "tudás", "mindenkié", "lehet", "."], START = 2;
  const texes = words.map(wordTexture);
  const slots = words.map((wd, i) => {
    const x = -2.6 + i * 1.3, g = glassBox("tokens", 1.0, 0.9, 0.9, x, LAY.tok, 1.25, { opacity: 0.12 });
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(0.98, 0.98), new THREE.MeshBasicMaterial({ map: texes[i], transparent: true, depthWrite: false }));
    plane.position.set(0, 0, 0.47); plane.renderOrder = 5; g.add(plane);
    return { x, g, plane, item: g.item, vis: 1, flash: 0 };
  });
  const cBlue = () => C.q, cGold = () => C.gold, slate = new THREE.Color(), cSlate = () => slate.set(C.light ? "#6d7a90" : "#8fa3c4");
  glassBox("embed", 6.4, 0.32, 4.2, 0, LAY.emb, 0);
  voxels("embed", 22, 14, 6.0, 3.8, 0, LAY.emb + 0.16, 0, cBlue, 0.19, 0.3, 0.92, 2.2);
  glassBox("stream", 6.8, 0.5, 4.4, 0, LAY.res, 0, { opacity: 0.08 });
  glassBox("attn", 6.4, 0.08, 4.2, 0, LAY.att - 0.55, 0, { opacity: 0.05 });
  // figyelem: két kocka-fürt, köztük ívek
  function solid(name, w, h, d, x, y, z, color, o = {}) {
    // a felső lap világosabb, az oldalak sötétebbek, hogy a kocka térbelinek hasson
    const mat = new THREE.ShaderMaterial({ transparent: true, uniforms: { uCol: { value: color().clone() }, uGold: U.uGold, uOp: { value: 0.95 }, uW: { value: 0 }, uLight: U.uLight },
      vertexShader: "varying float vS; void main(){ vec3 n = abs(normal); vS = n.y + n.x * 0.62 + n.z * 0.42; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
      fragmentShader: `uniform vec3 uCol, uGold; uniform float uOp, uW, uLight; varying float vS; void main(){ vec3 c = uCol * mix(vS * 0.85, 0.6 + 0.4 * vS, uLight); c = mix(c, c * 1.7 + uGold * 0.15, uW * (1.0 - uLight)); gl_FragColor = vec4(c, uOp);
      #include <colorspace_fragment>
      }` });
    const geo = new THREE.BoxGeometry(w, h, d); if (o.base) geo.translate(0, h / 2, 0);
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); root.add(m); reg(name).solids.push({ m: mat, color, y }); return m;
  }
  const leftC = [], rightC = [];
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    const lx = -2.9 + i * 0.32, rz = -1.3 + j * 0.8, rx = 1.95 + i * 0.32, hL = 0.25 + ((i * 7 + j * 3) % 5) * 0.08;
    [[lx, cGold, leftC], [rx, cBlue, rightC]].forEach(([xx, col, arr]) => {
      const m = solid("attn", 0.22, hL, 0.22, xx, LAY.att - 0.4 + hL / 2, rz, col); arr.push(m.position.clone().setY(LAY.att - 0.4 + hL));
    });
  }
  // Q, K, V oszlopok a figyelem-réteg elején
  [["q", -0.5], ["k", 0], ["v", 0.5]].forEach(([c, x]) => solid("attn", 0.16, 0.9, 0.16, x, LAY.att, 2.2, () => C[c]));
  glassBox("mlp", 6.4, 0.7, 4.2, 0, LAY.mlp, 0);
  voxels("mlp", 26, 16, 6.0, 3.8, 0, LAY.mlp - 0.34, 0, cSlate, 0.15, 0.55, 0.88, 1.1);
  glassBox("out", 5.4, 0.32, 3.6, 0, LAY.out, 0);
  voxels("out", 16, 10, 5.0, 3.2, 0, LAY.out + 0.16, 0, cGold, 0.18, 0.18, 0.75, 1.4);
  // a kimenet jelöltjei: öt oszlop, a legmagasabb lesz a következő token (szemléltető magasságok)
  const cands = [0, 1, 2, 3, 4].map(i => solid("top", 0.15, 1, 0.15, -0.44 + i * 0.22, LAY.top - 0.5, 0, cGold, { base: true }));
  const CAND = [[.25, .4, .95, .3, .18], [.3, .9, .35, .5, .2], [.2, .3, .25, 1, .4], [.45, .2, .3, .25, .9]];
  glassBox("top", 1.3, 1.3, 1.3, 0, LAY.top + 0.05, 0, { opacity: 0.05 });
  // dokumentumok (RAG) balra lent
  for (let i = 0; i < 3; i++) glassBox("docs", 0.9, 1.2, 0.04, -5.2 + i * 0.12, 0.7 + i * 0.05, -0.6 - i * 0.25, { opacity: 0.12 });

  /* ---------------- áramlás: ívek, rajtuk végigfutó fénnyel ----------------
     Minden ív egyetlen közös geometria, így a sok vonal egy rajzolási hívás. */
  const GROUPS = ["flow", "attn", "top", "docs", "loop"], L = { p: [], t: [], o: [], b: [], c: [], g: [] }, paths = [];
  function addCurve(points, blue, opacity, name) {
    const pts = new THREE.CatmullRomCurve3(points).getPoints(72), off = rnd(), g = GROUPS.indexOf(name);
    for (let i = 0; i < 72; i++) [i, i + 1].forEach(k => { L.p.push(pts[k].x, pts[k].y, pts[k].z); L.t.push(k / 72); L.o.push(off); L.b.push(opacity); L.c.push(blue ? 1 : 0); L.g.push(g); });
    paths.push({ pts, off, name, blue }); return pts;
  }
  // tokenekből felfelé, szétterülve
  for (let n = 0; n < 60; n++) {
    const x0 = -2.6 + (n % 5) * 1.3 + (rnd() - 0.5) * 0.5, side = rnd() < 0.5 ? -1 : 1, reach = 3.6 + rnd() * 2.6, yEnd = LAY.res + rnd() * 5.5;
    addCurve([new THREE.Vector3(x0, LAY.tok + 0.45, 1.25), new THREE.Vector3(x0 * 0.7, LAY.emb, 0.8 + rnd()), new THREE.Vector3(x0 * 0.4 + side * rnd(), LAY.res, rnd() - 0.5),
      new THREE.Vector3(side * (2.5 + rnd() * 1.5), yEnd - 0.8, (rnd() - 0.5) * 3), new THREE.Vector3(side * reach, yEnd + rnd(), (rnd() - 0.5) * 5)], false, 0.16 + rnd() * 0.24, "flow");
  }
  // a rétegeken át a kimenetig összetartó szálak
  for (let n = 0; n < 26; n++) {
    const a = rnd() * 6.283, r = 0.5 + rnd() * 1.9, q = k => new THREE.Vector3(Math.cos(a + k) * r * (1 - k * 0.12), 0, Math.sin(a + k) * r * 0.7);
    addCurve([[LAY.emb, 0], [LAY.res, .5], [LAY.att, 1], [LAY.mlp, 1.6], [LAY.out, 2.2]].map(([y, k]) => q(k).setY(y)), false, 0.14 + rnd() * 0.16, "flow");
  }
  // figyelem-köteg a két fürt között
  for (let n = 0; n < 84; n++) {
    const a = leftC[Math.floor(rnd() * leftC.length)], b = rightC[Math.floor(rnd() * rightC.length)];
    const mid = a.clone().lerp(b, 0.5); mid.y += 0.25 + rnd() * 0.95; mid.z += (rnd() - 0.5) * 1.4;
    addCurve([a.clone(), a.clone().lerp(mid, 0.5).setY(a.y + 0.5 + rnd() * 0.4), mid, b.clone().lerp(mid, 0.5).setY(b.y + 0.5 + rnd() * 0.4), b.clone()], rnd() < 0.72, 0.09 + rnd() * 0.18, "attn");
  }
  // a kimenettől felfelé a következő tokenhez
  for (let n = 0; n < 10; n++) addCurve([new THREE.Vector3((rnd() - 0.5) * 3.4, LAY.out + 0.3, (rnd() - 0.5) * 2.2), new THREE.Vector3((rnd() - 0.5) * 1.2, LAY.out + 0.6, (rnd() - 0.5)), new THREE.Vector3((rnd() - 0.5) * 0.5, LAY.top - 0.5, 0)], false, 0.45, "top");
  // dokumentumokból a tokenekbe
  for (let n = 0; n < 7; n++) addCurve([new THREE.Vector3(-4.8, 0.9 + rnd() * 0.4, -0.8), new THREE.Vector3(-3.8, 0.4 + rnd() * 0.6, 0.4), new THREE.Vector3(-2.8, LAY.tok + 0.1, 1.25)], false, 0.35, "docs");
  // visszacsatolás: a kimenetből újra bemenet (csak az ágenseknél látszik)
  for (let n = 0; n < 9; n++) { const s = n * 0.09, z = 1.6 + s; addCurve([new THREE.Vector3(-0.6, LAY.top + 0.2, 0.2), new THREE.Vector3(-3.4 - s, LAY.top + 0.3 + s, z), new THREE.Vector3(-5 - s, 5.4, z + 0.6), new THREE.Vector3(-4.6 - s, 1.6, z + 0.4), new THREE.Vector3(-3.1, LAY.tok + 0.1, 1.25)], false, 0.55, "loop"); }
  const lineGeo = new THREE.BufferGeometry();
  [["position", L.p, 3], ["aT", L.t, 1], ["aO", L.o, 1], ["aB", L.b, 1], ["aC", L.c, 1], ["aG", L.g, 1]].forEach(([n, a, s]) => lineGeo.setAttribute(n, new THREE.Float32BufferAttribute(a, s)));
  const groupOn = [1, 1, 1, 1, 0], groupTo = [1, 1, 1, 1, 0];
  const lineMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { ...U, uBlue: { value: C.q.clone() }, uOn: { value: groupOn } },
    vertexShader: `attribute float aT, aO, aB, aC, aG; uniform float uOn[5]; varying float vT, vO, vB, vC, vY;
      void main(){ int g = int(aG + 0.5); float on = 0.0; for (int i = 0; i < 5; i++) if (i == g) on = uOn[i]; vT = aT; vO = aO; vB = aB * on; vC = aC; vY = position.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `uniform float uTime, uWave, uAmt, uReveal, uLight; uniform vec3 uGold, uBlue, uHead; varying float vT, vO, vB, vC, vY; float sq(float x){ return x * x; }
      void main(){ if (vT > uReveal || vB < 0.004) discard;
        float d = fract(uTime * (0.10 + 0.07 * vO) + vO) * 1.35 - vT; float tail = d > 0.0 ? exp(-d * 11.0) : exp(d * 70.0);
        float w = uAmt * exp(-sq((uWave - vY) / 0.7)); float glow = max(tail, w * 0.75);
        vec3 col = mix(mix(uGold, uBlue, vC), uHead, tail * 0.45 * (1.0 - uLight)); float end = (1.0 - smoothstep(0.82, 1.0, vT)) * 0.75 + 0.25;
        gl_FragColor = vec4(col, min(1.0, vB * end * (mix(0.62, 1.0, uLight) + glow * 1.9)));
        #include <colorspace_fragment>
      }` });
  const lines = new THREE.LineSegments(lineGeo, lineMat); lines.frustumCulled = false; root.add(lines);

  /* fő adatút: fénylő arany oszlop, puha udvarral */
  const beamMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...U, uOn: { value: 1 } },
    vertexShader: "varying vec2 vUv; varying float vY; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position,1.0); vY = w.y; gl_Position = projectionMatrix * viewMatrix * w; }",
    fragmentShader: `uniform float uWave, uAmt, uLight, uOn, uReveal; uniform vec3 uGold, uHead; varying vec2 vUv; varying float vY; float sq(float x){ return x * x; }
      void main(){ if (vUv.y > uReveal) discard; float x = abs(vUv.x - 0.5) * 2.0, core = 1.0 - smoothstep(0.05, 0.13, x), halo = pow(max(0.0, 1.0 - x), 3.0) * mix(0.22, 0.12, uLight);
        float w = uAmt * exp(-sq((uWave - vY) / 0.8)), ends = smoothstep(0.0, 0.04, vUv.y) * (1.0 - smoothstep(0.96, 1.0, vUv.y));
        gl_FragColor = vec4(mix(uGold, uHead, w * 0.6 * (1.0 - uLight)), (core * 0.8 + halo * (0.8 + 1.6 * w)) * ends * uOn);
        #include <colorspace_fragment>
      }` });
  const beam = new THREE.Mesh(new THREE.PlaneGeometry(0.9, LAY.out - LAY.emb), beamMat); beam.position.y = (LAY.out + LAY.emb) / 2; root.add(beam);

  /* az íveken utazó szikrák */
  const NS = 150, sparks = Array.from({ length: NS }, () => ({ p: paths[Math.floor(rnd() * paths.length)], o: rnd(), v: 0.07 + rnd() * 0.09 }));
  const sPos = new Float32Array(NS * 3), sA = new Float32Array(NS), sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute("position", new THREE.BufferAttribute(sPos, 3)); sparkGeo.setAttribute("aA", new THREE.BufferAttribute(sA, 1));
  const sparkMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { ...U, uSize: { value: 60 } },
    vertexShader: "attribute float aA; uniform float uSize; varying float vA; void main(){ vA = aA; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = uSize / -mv.z; gl_Position = projectionMatrix * mv; }",
    fragmentShader: `uniform vec3 uGold, uHead; uniform float uLight; varying float vA; void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; if (d > 1.0) discard; float g = pow(1.0 - d, 2.0);
      gl_FragColor = vec4(mix(uGold, uHead, g * 0.7 * (1.0 - uLight)), g * vA);
      #include <colorspace_fragment>
      }` });
  const sparkPts = new THREE.Points(sparkGeo, sparkMat); sparkPts.frustumCulled = false; root.add(sparkPts);
  function stepSparks() {
    sparks.forEach((s, i) => {
      const u = (s.o + U.uTime.value * s.v) % 1, f = u * 72, k = Math.min(71, Math.floor(f)), a = s.p.pts[k], b = s.p.pts[k + 1], r = f - k;
      sPos[i * 3] = a.x + (b.x - a.x) * r; sPos[i * 3 + 1] = a.y + (b.y - a.y) * r; sPos[i * 3 + 2] = a.z + (b.z - a.z) * r;
      sA[i] = Math.sin(u * Math.PI) * groupOn[GROUPS.indexOf(s.p.name)] * (u < U.uReveal.value ? 1 : 0);
    });
    sparkGeo.attributes.position.needsUpdate = sparkGeo.attributes.aA.needsUpdate = true;
  }

  /* talaj: a széle felé elhalványuló háló és a modell alatti fényfolt (csak sötétben) */
  const floorMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uGold: U.uGold, uWave: U.uWave, uAmt: U.uAmt },
    vertexShader: "varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
    fragmentShader: `uniform vec3 uGold; uniform float uWave, uAmt; varying vec2 vP; float sq(float x){ return x * x; } void main(){ vec2 g = abs(fract(vP) - 0.5), w = fwidth(vP); float l = max(smoothstep(0.5 - w.x * 1.2, 0.5, g.x), smoothstep(0.5 - w.y * 1.2, 0.5, g.y));
      float r = length(vP), fade = exp(-r * r / 90.0), pool = exp(-r * r / 14.0); float p = 0.05 + 0.10 * uAmt * exp(-sq((uWave - 0.2) / 1.2));
      gl_FragColor = vec4(mix(vec3(0.30,0.34,0.42), uGold, pool * 0.8), l * 0.045 * fade + pool * p);
      #include <colorspace_fragment>
    }` });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(64, 64), floorMat); floor.rotation.x = -Math.PI / 2; floor.position.y = -0.1; floor.visible = !C.light; root.add(floor);

  /* a kész token útja: a kimenettől vissza a bemenetre */
  const flyer = new THREE.Sprite(new THREE.SpriteMaterial({ map: texes[2], transparent: true, depthWrite: false, depthTest: false })); flyer.renderOrder = 9; flyer.visible = false; root.add(flyer);
  const trailMat = new THREE.SpriteMaterial({ color: C.gold.clone(), transparent: true, depthWrite: false, depthTest: false }), halo = new THREE.Sprite(trailMat);
  { const cv = document.createElement("canvas"); cv.width = cv.height = 128; const x = cv.getContext("2d"), g = x.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, "rgba(255,255,255,.75)"); g.addColorStop(.35, "rgba(255,255,255,.22)"); g.addColorStop(1, "rgba(255,255,255,0)"); x.fillStyle = g; x.fillRect(0, 0, 128, 128); trailMat.map = new THREE.CanvasTexture(cv); }
  halo.renderOrder = 8; halo.visible = false; root.add(halo);
  const flights = slots.map(s => new THREE.CatmullRomCurve3([new THREE.Vector3(0, LAY.top + 0.1, 0.2), new THREE.Vector3(0.9, LAY.top + 0.4, 2), new THREE.Vector3(1.8, 6.4, 3.6), new THREE.Vector3(s.x * 0.6 + 0.8, 2.4, 3.3), new THREE.Vector3(s.x, LAY.tok, 1.75)]));

  // az ágenseknél a szó a visszacsatoló íven megy; a többi kiemelt nézetben nem repül, hogy ne takarja a listát
  const loopFlights = slots.map(s => new THREE.CatmullRomCurve3([new THREE.Vector3(-0.6, LAY.top + 0.2, 0.2), new THREE.Vector3(-3.6, LAY.top + 0.6, 1.9), new THREE.Vector3(-5.3, 5.4, 2.5), new THREE.Vector3(-4.9, 1.8, 2.3), new THREE.Vector3(s.x, LAY.tok, 1.75)]));
  let flyOn = 1, inLoop = false;

  /* ---------------- a történet: egy token születése, újra és újra ----------------
     A jel felfut a rétegeken, a kimenet kiválaszt egy szót, a szó visszakerül a bemenetre,
     és a következő kör már vele együtt indul. A teljes mondat után rövid szünet, majd elölről. */
  const STEP = 5.4, REST = 3.4;
  const story = { n: START, t: 0, done: false };
  const ss = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
  function finishStory() { story.n = words.length; story.t = 0; story.done = true; }
  if (reduce) finishStory();
  function stepStory(dt) {
    const S = story; S.t += dt;
    if (S.done) { if (dt && S.t > REST) { S.done = false; S.t = 0; S.n = START; } }
    else if (S.t > STEP) { S.t = 0; S.n++; if (S.n >= words.length) S.done = true; }
    const t = S.done ? 0 : S.t, i = S.n;
    U.uWave.value = -0.6 + 10.8 * Math.min(1, t / 3.0); U.uAmt.value = S.done ? 0 : ss(0, 0.35, t) * (1 - ss(2.75, 3.1, t));
    const pick = ss(2.4, 3.1, t) * (1 - ss(5.0, 5.4, t)), row = CAND[(i - START + CAND.length) % CAND.length], best = row.indexOf(Math.max(...row));
    cands.forEach((m, k) => { m.scale.y = 0.16 + (row[k] * 0.72) * (0.25 + 0.75 * ss(2.0, 2.9, t) * (1 - ss(5.0, 5.4, t))); m.material.uniforms.uW.value = k === best ? pick * 1.4 : 0; m.userData.dim = k === best ? 1 : 1 - pick * 0.6; });
    const f = S.done ? 0 : ss(3.2, 4.85, t), fly = !S.done && t > 3.0 && t < 5.1;
    flyer.visible = halo.visible = fly;
    if (fly) {
      if (flyer.material.map !== texes[i]) { flyer.material.map = texes[i]; }
      (inLoop ? loopFlights : flights)[i].getPoint(f, flyer.position); halo.position.copy(flyer.position);
      const s = 0.9 + 0.75 * Math.sin(Math.PI * Math.min(1, 0.15 + f * 0.85)); flyer.scale.setScalar(s); halo.scale.setScalar(s * 1.5);
      const a = ss(3.0, 3.35, t) * (1 - ss(4.85, 5.1, t)); flyer.material.opacity = a * flyOn; trailMat.opacity = a * flyOn * (C.light ? 0.35 : 0.5);
    }
    slots.forEach((s, k) => {
      const back = S.n === START && !S.done && k >= START ? 1 - ss(0, 0.7, t) : 0; // az új mondat elején a régi szavak elhalványulnak
      const land = k === i && !S.done ? ss(4.75, 5.1, t) : 0;
      s.vis = k < i ? 1 : Math.max(back, land); s.item.vis = 0.28 + 0.72 * s.vis; s.item.flash = k === i && !S.done ? ss(4.7, 4.95, t) * (1 - 0.6 * ss(5.0, 5.4, t)) : (k === i - 1 && !S.done && i > START ? 0.4 * (1 - ss(0, 0.8, t)) : 0);
    });
  }

  /* ---------------- kamera, vezérlés ---------------- */
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true; controls.dampingFactor = 0.08; controls.enablePan = false;
  controls.minDistance = host.clientWidth < 700 ? 19 : 19; controls.maxDistance = 34; controls.minPolarAngle = 0.25; controls.maxPolarAngle = 1.75;
  controls.rotateSpeed = 0.7; controls.enableZoom = true; controls.zoomSpeed = 0.8;
  // Érintés: egy ujj forgat (minden irányba), két ujj csippentve nagyít.
  controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
  canvas.style.touchAction = "none";
  // Egér: a sima görgő az OLDALT görgesse, ne a modellt nagyítsa. Csak Ctrl/⌘ + görgő (érintőpadon csippentés) jut el a vezérlőig.
  host.addEventListener("wheel", e => { if (!(e.ctrlKey || e.metaKey)) e.stopPropagation(); }, { capture: true });
  // Dupla koppintás / dupla kattintás: vissza az alapnézetbe.
  canvas.addEventListener("dblclick", () => go("home", true));
  // Dupla koppintás érintőképernyőn (nem minden mobilböngésző küld dblclick-et).
  let lastTap = 0, downAt = null;
  canvas.addEventListener("pointerdown", e => { if (e.pointerType === "touch") downAt = [e.clientX, e.clientY]; });
  canvas.addEventListener("pointerup", e => {
    if (e.pointerType !== "touch" || !downAt) return;
    const moved = Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 12; downAt = null; if (moved) return;
    const now = performance.now(); if (now - lastTap < 320) { lastTap = 0; go("home", true); } else lastTap = now;
  });

  const VIEWS = {
    home:  { pos: [19.5, 8.2, 16.2], tgt: [0.3, 4.9, 0], lit: null },
    llm:   { pos: [11, 6, 16], tgt: [0, 4.4, 0], lit: ["tokens", "embed", "attn", "mlp", "out", "stream", "flow"] },
    t3d:   { pos: [-15, 11, 14], tgt: [0, 4.8, 0], lit: "all" },
    loss:  { pos: [10, 13, 15], tgt: [0, 7.6, 0], lit: ["out", "top"] },
    fail:  { pos: [-12, 11.5, 15], tgt: [0, 7.2, 0], lit: ["out", "top"], warn: true },
    atlas: { pos: [9, 6, 18], tgt: [0, 4.2, 0], lit: ["tokens", "top", "out"] },
    py:    { pos: [12, 8, 15], tgt: [0, 4.8, 0], lit: "all", wire: true },
    rag:   { pos: [-13, 6, 15], tgt: [-1.8, 2.2, 0], lit: ["docs", "tokens", "embed"] },
    cad:   { pos: [13, 9, 16], tgt: [0, 4.6, 0], lit: ["tokens", "out"] },
    agent: { pos: [-14, 9, 15], tgt: [0, 4.8, 0], lit: ["top", "out", "tokens", "loop"] }
  };
  // keskenyebb asztali kijelzőn (1280–1480 px) kicsit távolabbról nézünk, hogy a modell a szövegoszlopok közé férjen
  // az elrendezés határait az ablakszélességhez mérjük, mint a CSS (a tároló a görgetősáv miatt keskenyebb)
  function viewDist() { const w = innerWidth; return w < 700 ? 30 : w < 1280 ? 25 : 25 * Math.min(1.34, Math.max(1, 1 + (1500 - w) * 0.00155)); }
  function setCam(v) { controls.target.set(...v.tgt); camera.position.set(...v.pos).sub(controls.target).setLength(viewDist()).add(controls.target); }
  setCam(VIEWS.home);

  /* ---------------- utófeldolgozás: finom ragyogás (csak sötétben) ---------------- */
  let composer = null, bloom = null;
  function setupComposer() {
    composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(256, 256, { type: THREE.HalfFloatType, samples: 4 })); // élsimítás a ragyogás mellett is
    composer.addPass(new RenderPass(scene, camera));
    bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.34, 0.5, 0.55);
    composer.addPass(bloom); composer.addPass(new OutputPass());
  }
  setupComposer();

  /* ---------------- kiemelés ---------------- */
  let state = VIEWS.home, wire = 0;
  const mixC = new THREE.Color();
  function setHead() { U.uHead.value.set(C.light ? "#4a3300" : "#fff1cf"); }
  setHead();
  function applyLit() { // a célértékek; az átmenetet a stepLit() lépteti
    const lit = state.lit, all = lit === "all", none = !lit;
    Object.entries(regions).forEach(([name, r]) => { r.onTo = none || all || lit.includes(name) ? 1 : 0; r.hotTo = !none && r.onTo ? 1 : 0; });
    GROUPS.forEach((g, i) => { groupTo[i] = g === "loop" ? (lit && lit.includes("loop") ? 1 : 0) : (none || all || lit.includes(g) ? 1 : 0.18); });
  }
  let litDone = false;
  function stepLit(k) {
    let rest = 0; const to = (v, t) => { const n = v + (t - v) * k; if (Math.abs(t - n) > 0.004) { rest = 1; return n; } return t; };
    const none = !state.lit, warm = state.warn ? C.k : C.gold;
    wire = to(wire, state.wire ? 1 : 0);
    const loop = !!state.lit && state.lit.includes("loop"); if (loop !== inLoop && flyOn < 0.05) inLoop = loop; // útvonalat csak láthatatlanul vált
    flyOn = to(flyOn, loop === inLoop && (none || loop) ? 1 : 0);
    Object.values(regions).forEach(r => {
      r.on = to(r.on, r.onTo); r.hot = to(r.hot, r.hotTo);
      r.edges.forEach(({ m, item }) => { const w = Math.min(1, waveAt(item.y) * 0.8 + item.flash); m.color.copy(C.edge).lerp(warm, Math.min(1, r.hot + w * r.on)); m.opacity = Math.min(1, (0.16 + 0.32 * r.on + 0.42 * r.hot + 0.4 * w * r.on)) * item.vis; });
      r.faces.forEach(({ m, item }) => { const u = m.uniforms; u.uOp.value = item.op * (0.4 + 0.6 * r.on + 0.5 * r.hot) * (1 - wire) * item.vis; u.uHot.value = C.light ? 0 : r.hot; u.uW.value = (waveAt(item.y) * r.on + item.flash) * (1 - wire); });
      r.vox.forEach(({ m }) => { m.uniforms.uOp.value = (0.12 + 0.83 * r.on) * (1 - 0.82 * wire); });
      r.solids.forEach(({ m, y }) => { m.uniforms.uOp.value = (0.12 + 0.83 * r.on) * (1 - 0.82 * wire); if (r !== regions.top) m.uniforms.uW.value = waveAt(y); });
    });
    cands.forEach(c => { c.material.uniforms.uOp.value *= c.userData.dim ?? 1; });
    groupTo.forEach((t, i) => { groupOn[i] = to(groupOn[i], t); });
    beamMat.uniforms.uOn.value = Math.max(0.25, regions.stream.on);
    slots.forEach(s => { s.plane.material.opacity = s.vis * (0.25 + 0.75 * regions.tokens.on); });
    return !!rest;
  }
  applyLit();

  /* ---------------- címkék (HTML, a 3D pontokhoz rögzítve) ---------------- */
  const labels = (opts.labels || []).map(l => {
    const el = document.createElement("div"); el.className = "tag3d"; el.innerHTML = l.html; host.appendChild(el);
    return { el, p: new THREE.Vector3(...l.at), region: l.region };
  });
  const v3 = new THREE.Vector3();
  function placeLabels() {
    const w = host.clientWidth, h = host.clientHeight;
    labels.forEach(l => {
      v3.copy(l.p).project(camera);
      const x = (v3.x * 0.5 + 0.5) * w, y = (-v3.y * 0.5 + 0.5) * h;
      const vis = v3.z < 1 && x > 0 && x < w && y > 0 && y < h;
      l.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-100%, -50%) translateX(-22px)`;
      l.el.style.opacity = vis ? "" : "0";
      const lit = state.lit; l.el.classList.toggle("on", !!lit && (lit === "all" || lit.includes(l.region)));
      l.el.classList.toggle("dim", !!lit && lit !== "all" && !lit.includes(l.region));
    });
  }

  /* ---------------- rajzolás ----------------
     Az élő mozgás csak akkor fut, ha a modell látszik, a lap előtérben van, nincs megállítva,
     és az utolsó egy percben volt valamilyen felhasználói jel. Különben csak igény szerint rajzolunk. */
  const IDLE = 60000;
  let active = 0, raf = 0, sized = false, lastT = 0, lastAct = performance.now(), paused = reduce, slow = 0, quality = 0;
  const awake = () => !paused && T.seen && !document.hidden && (performance.now() - lastAct < IDLE || !story.done || flyer.visible);
  function frame() {
    raf = 0;
    if (!sized) return;
    const now = performance.now(), gap = now - (lastT || now), dt = Math.min(0.05, gap / 1000); lastT = now;
    const live = awake();
    if (live) { U.uTime.value += dt; if (gap > 0) tuneQuality(gap); }
    const moving = controls.update();
    if (tween) stepTween();
    if (reveal < 1) stepReveal();
    stepStory(live && reveal > 0.6 ? dt : 0);
    const fading = stepLit(reduce ? 1 : 1 - Math.exp(-(dt || 0.016) * 7));
    stepSparks();
    const tilting = stepTilt();
    withTilt(() => {
      beam.rotation.y = Math.atan2(camera.position.x, camera.position.z); // az oszlop mindig a néző felé fordul
      if (C.light || !composer) renderer.render(scene, camera); else composer.render();
      placeLabels();
    });
    if (live || moving || tween || fading || reveal < 1 || tilting || active > now) kick(); else lastT = 0;
  }
  function kick() { if (!raf) raf = requestAnimationFrame(frame); }
  /* gyengébb gépen előbb a felbontás csökken, végül az élő mozgás is megáll */
  function tuneQuality(gap) {
    if (gap > 1000) return; // a lap visszatért a háttérből
    const k = 1 - Math.exp(-gap / 1500); slow += ((gap > 42 ? 1 : 0) - slow) * k; // a 30 képkockás energiatakarékos korlát (33 ms) nem számít lassúnak
    if (slow < 0.75) return;
    slow = 0; quality++;
    if (quality === 1) { renderer.setPixelRatio(1); if (composer) composer.setPixelRatio(1); size(); }
    else if (quality === 2) { finishStory(); pause(true); opts.onAutoPause && opts.onAutoPause(); }
  }
  function pause(on) { paused = !!on || reduce; if (paused) T.tgt = [0, 0]; listen(); lastAct = performance.now(); lastT = 0; kick(); return paused; }
  ["pointermove", "pointerdown", "keydown", "scroll", "touchstart"].forEach(n => addEventListener(n, () => { const was = awake(); lastAct = performance.now(); if (!was && awake()) kick(); }, { passive: true }));

  /* egérrel a modell egészen kicsit követi a mutatót (a döntés mechanizmusát használja) */
  if (!reduce && matchMedia("(hover:hover) and (pointer:fine)").matches) addEventListener("pointermove", e => {
    if (T.held || paused || !T.seen || e.pointerType !== "mouse") return;
    const h = host.getBoundingClientRect(); if (e.clientY > h.bottom) return;
    T.tgt = [THREE.MathUtils.degToRad(3.2) * (e.clientX / innerWidth - 0.5) * 2, THREE.MathUtils.degToRad(1.6) * (e.clientY / innerHeight - 0.5) * 2]; kick();
  }, { passive: true });

  controls.addEventListener("change", kick);
  controls.addEventListener("start", () => { holdTilt(); active = Infinity; kick(); host.classList.add("grabbing"); });
  controls.addEventListener("end", () => { releaseTilt(); active = performance.now() + 900; kick(); host.classList.remove("grabbing"); });

  /* ---------------- döntés mobilon (giroszkóp) ----------------
     A telefon döntése legfeljebb ±12°-kal fordítja el a kamerát az aktuális nézethez képest.
     Csak a rajzolás idejére hat, a vezérlő állapotához nem nyúl. Érintéses forgatás közben
     szünetel, utána az új tartás lesz a nyugalmi helyzet, és a hatás lassan tér vissza. */
  const TILT_MAX = THREE.MathUtils.degToRad(12);
  const TILT_EPS = THREE.MathUtils.degToRad(0.1);   // ennél kisebb változásért nem rajzolunk újra
  const TILT_DONE = THREE.MathUtils.degToRad(0.03); // ennyi eltérésnél a simítás befejeződik
  const T = { on: false, seen: true, listening: false, held: false, base: null, tgt: [0, 0], cur: [0, 0], w: 1, wTgt: 1, last: 0, evAt: 0 };
  const AX_Y = new THREE.Vector3(0, 1, 0), tv = new THREE.Vector3(), tAxis = new THREE.Vector3(), tSave = new THREE.Vector3(), tQuat = new THREE.Quaternion();
  const wrap = d => ((d + 540) % 360) - 180;
  const soft = x => TILT_MAX * Math.tanh(x / (2 * TILT_MAX)); // kis döntésnél fele akkora fordulás, a széleken ±12°-ra telít
  function readTilt(e) {
    // [oldalra, előre-hátra] döntés fokban, a képernyő állásához igazítva
    const a = (screen.orientation && typeof screen.orientation.angle === "number") ? screen.orientation.angle : (window.orientation || 0);
    if (a === 90) return [e.beta, -e.gamma];
    if (a === -90 || a === 270) return [-e.beta, e.gamma];
    if (a === 180) return [-e.gamma, -e.beta];
    return [e.gamma, e.beta];
  }
  function onOrient(e) {
    if (e.beta == null || e.gamma == null || T.held) return;
    const r = readTilt(e), now = performance.now();
    if (!T.base) { T.base = r; T.evAt = now; return; }
    const d = [wrap(r[0] - T.base[0]), wrap(r[1] - T.base[1])];
    // a nyugalmi helyzet lassan követi a tartást, így a hatás nem ragad a szélén
    const k = 1 - Math.exp(-Math.min(200, now - T.evAt) / 6000); T.evAt = now;
    T.base = [T.base[0] + d[0] * k, T.base[1] + d[1] * k];
    const nt = [soft(THREE.MathUtils.degToRad(d[0])), soft(THREE.MathUtils.degToRad(d[1]))];
    if (Math.abs(nt[0] - T.tgt[0]) < TILT_EPS && Math.abs(nt[1] - T.tgt[1]) < TILT_EPS) return;
    T.tgt = nt; kick();
  }
  function stepTilt() {
    const now = performance.now(), dt = Math.min(100, now - (T.last || now)); T.last = now;
    const gx = T.tgt[0] * T.w, gy = T.tgt[1] * T.w;
    if (Math.abs(gx - T.cur[0]) < TILT_DONE && Math.abs(gy - T.cur[1]) < TILT_DONE && Math.abs(T.wTgt - T.w) < 0.01) {
      T.cur = [gx, gy]; T.w = T.wTgt; T.last = 0; return false;
    }
    const a = 1 - Math.exp(-dt / 160), aw = 1 - Math.exp(-dt / 700);
    T.w += (T.wTgt - T.w) * aw;
    T.cur[0] += (gx - T.cur[0]) * a; T.cur[1] += (gy - T.cur[1]) * a;
    return true;
  }
  function tiltedPosition(out) {
    // oldalra döntés: a függőleges tengely körül; előre-hátra: a kamera vízszintes tengelye körül
    tv.copy(camera.position).sub(controls.target).applyAxisAngle(AX_Y, -T.cur[0]);
    tAxis.crossVectors(AX_Y, tv).normalize();
    tv.applyAxisAngle(tAxis, -T.cur[1]);
    return out.copy(controls.target).add(tv);
  }
  function withTilt(draw) {
    if (!T.cur[0] && !T.cur[1]) { draw(); return; }
    tSave.copy(camera.position); tQuat.copy(camera.quaternion);
    tiltedPosition(camera.position); camera.lookAt(controls.target);
    draw();
    camera.position.copy(tSave); camera.quaternion.copy(tQuat);
  }
  function holdTilt() {
    if (!T.on) { T.held = true; return; } // egérnél a kis eltolás húzás közben is megmarad, a kamera állapotába nem kerül be
    if (!T.on && !T.cur[0] && !T.cur[1]) return;
    // a látott (döntött) nézetből folytatódjon a húzás, ugrás nélkül
    tiltedPosition(camera.position); camera.lookAt(controls.target);
    T.held = true; T.cur = [0, 0]; T.tgt = [0, 0]; T.w = 0; T.wTgt = 0;
  }
  function releaseTilt() {
    if (!T.held) return;
    T.held = false; T.base = null; T.wTgt = 1;
  }
  function listen() {
    const want = T.on && T.seen && !document.hidden && !paused;
    if (want === T.listening) return;
    T.listening = want; T.base = null;
    if (want) addEventListener("deviceorientation", onOrient); else removeEventListener("deviceorientation", onOrient);
  }
  if ("IntersectionObserver" in window) new IntersectionObserver(es => { T.seen = es[es.length - 1].isIntersecting; listen(); if (T.seen) { lastT = 0; kick(); } }).observe(host);
  document.addEventListener("visibilitychange", () => { listen(); if (!document.hidden) { lastT = 0; kick(); } });
  function tilt(on) {
    T.on = !!on && !reduce; listen();
    if (!T.on) { T.tgt = [0, 0]; kick(); } // kikapcsoláskor simán vissza az aktuális nézetre
  }

  /* a jelek felfutása betöltéskor (egyszer) */
  let reveal = reduce ? 1 : 0, r0 = performance.now();
  function stepReveal() {
    reveal = Math.min(1, (performance.now() - r0) / 1800);
    U.uReveal.value = 1 - Math.pow(1 - reveal, 3);
  }

  /* kamera-út nézetváltáskor */
  let tween = null;
  function stepTween() {
    const t = Math.min(1, (performance.now() - tween.t0) / 900), e = t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    camera.position.lerpVectors(tween.p0, tween.p1, e); controls.target.lerpVectors(tween.q0, tween.q1, e);
    if (t >= 1) tween = null;
  }
  function go(name, force) {
    const v = VIEWS[name] || VIEWS.home; if (v === state && !force) return; state = v; applyLit();
    const p1 = new THREE.Vector3(...v.pos), q1 = new THREE.Vector3(...v.tgt);
    // minden nézet ugyanolyan távolságból: csak az irány és a célpont változik, így a modell nem lóg rá a szövegre
    const D = viewDist() * (v.near || 1);
    p1.sub(q1).setLength(D).add(q1);
    if (reduce) { camera.position.copy(p1); controls.target.copy(q1); } else tween = { t0: performance.now(), p0: camera.position.clone(), q0: controls.target.clone(), p1, q1 };
    kick();
  }

  /* méret; a shiftPx a kép pótlólagos jobbra tolása (lásd main.js: címkék és szöveg) */
  let shiftPx = 0;
  function viewOffset(w, h) {
    camera.setViewOffset(w, h, -((opts.offsetX ? w * opts.offsetX(w) : 0) + shiftPx), 0, w, h);
    camera.updateProjectionMatrix();
  }
  function shift(px) {
    shiftPx = px; const w = host.clientWidth, h = host.clientHeight;
    if (w && h) { viewOffset(w, h); kick(); }
  }
  function size() {
    const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return;
    renderer.setSize(w, h, false); camera.aspect = w / h;
    viewOffset(w, h);
    if (composer) { composer.setSize(w, h); bloom.setSize(w / 2, h / 2); }
    sparkMat.uniforms.uSize.value = h * renderer.getPixelRatio() * 0.2;
    sized = true; kick();
  }
  new ResizeObserver(size).observe(host); size();

  /* téma */
  function blend(m) { m.blending = C.light ? THREE.NormalBlending : THREE.AdditiveBlending; m.needsUpdate = true; }
  function retex() { words.forEach((w, i) => { texes[i].dispose(); texes[i] = wordTexture(w); slots[i].plane.material.map = texes[i]; }); flyer.material.map = texes[Math.min(story.n, words.length - 1)]; }
  [lineMat, beamMat, sparkMat, trailMat].forEach(blend);
  function retheme() {
    readColors(); applyClear();
    U.uLight.value = C.light ? 1 : 0; U.uGold.value.copy(C.gold); setHead(); lineMat.uniforms.uBlue.value.copy(C.q); trailMat.color.copy(C.gold);
    Object.values(regions).forEach(r => { r.vox.concat(r.solids).forEach(x => x.m.uniforms.uCol.value.copy(x.color())); r.faces.forEach(x => x.m.uniforms.uCol.value.copy(C.glass)); });
    [lineMat, beamMat, sparkMat, trailMat].forEach(blend); floor.visible = !C.light; retex();
    applyLit(); kick();
  }
  new MutationObserver(retheme).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  matchMedia("(prefers-color-scheme: light)").addEventListener("change", retheme);
  if (document.fonts) document.fonts.ready.then(() => { retex(); kick(); });

  /* billentyűzet: nyilak forgatnak */
  canvas.addEventListener("keydown", e => {
    const a = { ArrowLeft: -0.12, ArrowRight: 0.12 }[e.key]; if (a === undefined) return;
    e.preventDefault(); const off = camera.position.clone().sub(controls.target); off.applyAxisAngle(new THREE.Vector3(0, 1, 0), a);
    camera.position.copy(controls.target).add(off); kick();
  });

  /* nagyítás: csak Ctrl/⌘ + görgővel (érintőpadon a csippentés is ez), vagy gombokkal */
  function zoom(f) {
    const off = camera.position.clone().sub(controls.target);
    off.setLength(Math.min(controls.maxDistance, Math.max(controls.minDistance, off.length() * f)));
    camera.position.copy(controls.target).add(off); kick();
  }
  canvas.addEventListener("keydown", e => { if (e.key === "+" || e.key === "=") zoom(0.88); else if (e.key === "-") zoom(1.14); });

  canvas.addEventListener("webglcontextrestored", () => { lastT = 0; kick(); }); // elveszett grafikus környezet után újrarajzolunk
  kick();
  return { go, kick, zoom, tilt, shift, pause, still: reduce, reset: () => go(state === VIEWS.home ? "home" : "home", true) };
}
