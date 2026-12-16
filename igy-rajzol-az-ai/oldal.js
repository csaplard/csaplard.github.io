/* Így rajzol egy AI alkatrészt · © 2026 Csaplár Dániel · CC BY-NC-SA 4.0
   Görgetésre épülő színpad. A teljes kép a görgetési arány (p, 0–1) tiszta függvénye: render(p).
   Időre futó átmenet nincs; rajzolás csak akkor van, ha p változott, képkockánként egyszer. */

const ALAP = "/igy-rajzol-az-ai/";
const N = 10;                                   // jelenetek száma
const $ = (id) => document.getElementById(id);
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const sima = (t) => t * t * (3 - 2 * t);        // smoothstep
const szakasz = (t, a, b) => clamp((t - a) / (b - a));
const hu = (x, tiz = 0) => x.toLocaleString("hu-HU", { minimumFractionDigits: tiz, maximumFractionDigits: tiz });

const ut = $("ut"), szinpad = $("szinpad"), vaszon = $("vaszon"), hely = $("vaszon-hely"), rajz = $("rajz");
const lepesLi = [...document.querySelectorAll("#lepesek > li")];
const kevesMozgas = matchMedia("(prefers-reduced-motion: reduce)");

/* a kamera állásai jelenetenként: irány (fok), emelkedés (fok), látott magasság (mm), látószög (fok), célpont magassága */
const FENT = { az: -62, el: 52, mag: 285, fov: 30, cz: 0 };
const TEST = { az: -58, el: 30, mag: 190, fov: 30, cz: 20 };
const ELOL = { az: -90, el: 0, mag: 150, fov: 1.5, cz: 26 };
const ALLAS = [FENT, FENT, TEST, TEST, TEST, TEST, TEST, TEST, ELOL, TEST];

async function indul() {
  let THREE, OrbitControls, lepesek, kapuk, rajzAdat, naplo, forras;
  try {
    const probe = document.createElement("canvas");
    if (!(probe.getContext("webgl2") || probe.getContext("webgl"))) throw new Error("nincs WebGL");
    const json = (f) => fetch(ALAP + f).then((r) => { if (!r.ok) throw new Error(f); return r.json(); });
    [THREE, { OrbitControls }, lepesek, kapuk, rajzAdat, naplo, forras] = await Promise.all([
      import("three"), import("three/addons/controls/OrbitControls.js"),
      json("adat/lepesek.json"), json("adat/kapuk.json"), json("adat/rajz.json"), json("adat/naplo.json"),
      fetch(ALAP + "forras/csapagyhaz.py").then((r) => { if (!r.ok) throw new Error("csapagyhaz.py"); return r.text(); }),
    ]);
  } catch (hiba) {
    console.warn("Az élő bemutató nem indult el, az állóképes lista marad:", hiba.message);
    return;
  }
  const L = lepesek.lepesek;
  const sorok = forras.replace(/\r/g, "").split("\n");

  naploKi(naplo);
  kapukKi(kapuk.kapuk);
  document.documentElement.classList.add("gy-elo");

  /* ---------------- three.js jelenet ---------------- */
  const renderer = new THREE.WebGLRenderer({ canvas: vaszon, antialias: true, alpha: true });
  // ha a böngésző elveszi a WebGL-környezetet (pl. háttérből visszatérve), az állóképes lista jön vissza
  vaszon.addEventListener("webglcontextlost", (e) => { e.preventDefault(); document.documentElement.classList.remove("gy-elo"); });
  vaszon.addEventListener("webglcontextrestored", () => { document.documentElement.classList.add("gy-elo"); ker(); });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 1, 5000);
  camera.up.set(0, 0, 1);
  const egbolt = new THREE.HemisphereLight(0xffffff, 0x000000, 1.6);
  egbolt.position.set(0, 0, 1);
  const nap = new THREE.DirectionalLight(0xffffff, 1.7);
  nap.position.set(-80, -140, 220);
  scene.add(egbolt, nap);

  const szin = { ink: new THREE.Color(), gold: new THREE.Color(), lap: new THREE.Color(), vonal: new THREE.Color(), bg: new THREE.Color() };
  const anyagok = [];
  function ujAnyag(a) { anyagok.push(a); return a; }
  const lapAnyag = () => ujAnyag(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }));
  const elAnyag = () => ujAnyag(new THREE.LineBasicMaterial({ transparent: true }));

  function halo(lepes, lapIndexek) {
    // egy lépés lapjainak részhalmaza; a csúcsok laponként külön vannak, ezért az él éles, a palást sima marad
    const idx = [];
    for (const n of lapIndexek) for (let k = n ? lepes.lapok[n - 1] : 0; k < lepes.lapok[n]; k++) idx.push(lepes.i[k]);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", lepes._pos);
    g.setAttribute("normal", lepes._norm);
    g.setIndex(idx);
    return g;
  }
  function vonalak(lepes, elIndexek) {
    const p = [];
    for (const n of elIndexek) {
      const e = lepes.elek[n];
      for (let k = 0; k + 5 < e.length; k += 3) p.push(e[k] / 100, e[k + 1] / 100, e[k + 2] / 100, e[k + 3] / 100, e[k + 4] / 100, e[k + 5] / 100);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
    return g;
  }
  const mind = (n) => [...Array(n).keys()];

  L.forEach((lepes) => {
    const teljes = new THREE.BufferGeometry();
    lepes._pos = new THREE.Float32BufferAttribute(lepes.v.map((x) => x / 100), 3);
    teljes.setAttribute("position", lepes._pos);
    teljes.setIndex(lepes.i);
    teljes.computeVertexNormals();
    lepes._norm = teljes.getAttribute("normal");
  });
  const T = L.map((lepes, k) => {
    const ujLap = new Set(lepes.uj_lapok), ujEl = new Set(lepes.uj_elek);
    const elozo = L[k - 1];
    const cs = new THREE.Group();
    const t = {
      cs,
      regi: new THREE.Mesh(halo(lepes, mind(lepes.lapok.length).filter((n) => !ujLap.has(n))), lapAnyag()),
      uj: new THREE.Mesh(halo(lepes, lepes.uj_lapok), lapAnyag()),
      regiEl: new THREE.LineSegments(vonalak(lepes, mind(lepes.elek.length).filter((n) => !ujEl.has(n))), elAnyag()),
      ujEl: new THREE.LineSegments(vonalak(lepes, lepes.uj_elek), elAnyag()),
      torolt: elozo && lepes.torolt_lapok.length ? new THREE.Mesh(halo(elozo, lepes.torolt_lapok), lapAnyag()) : null,
      toroltEl: elozo && lepes.torolt_elek.length ? new THREE.LineSegments(vonalak(elozo, lepes.torolt_elek), elAnyag()) : null,
    };
    t.ujElDb = t.ujEl.geometry.getAttribute("position").count;
    for (const o of [t.regi, t.uj, t.torolt, t.regiEl, t.ujEl, t.toroltEl]) if (o) cs.add(o);
    t.uj.renderOrder = 2; if (t.torolt) t.torolt.renderOrder = 1;
    cs.visible = false;
    scene.add(cs);
    return t;
  });

  // a rajzsík: halvány lap és a széle
  const sik = new THREE.Group();
  const sikLap = new THREE.Mesh(new THREE.PlaneGeometry(176, 176), ujAnyag(new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide })));
  sikLap.position.z = -0.05;
  const s = 88;
  const sikSzel = new THREE.LineLoop(new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute([-s, -s, 0, s, -s, 0, s, s, 0, -s, s, 0], 3)), elAnyag());
  sik.add(sikLap, sikSzel);
  scene.add(sik);

  // méretvonal a 7. jelenethez
  const meretAnyag = ujAnyag(new THREE.LineBasicMaterial({ depthTest: false, transparent: true }));
  const meretVonal = new THREE.Line(new THREE.BufferGeometry(), meretAnyag);
  const meretVeg = new THREE.Points(new THREE.BufferGeometry(), ujAnyag(new THREE.PointsMaterial({ size: 7, sizeAttenuation: false, depthTest: false })));
  meretVonal.renderOrder = meretVeg.renderOrder = 5;
  scene.add(meretVonal, meretVeg);
  let meretId = null;

  function szinek() {
    const cs = getComputedStyle(document.documentElement);
    const v = (n) => cs.getPropertyValue(n).trim();
    szin.ink.set(v("--ink")); szin.gold.set(v("--gold")); szin.bg.set(v("--bg")); szin.vonal.set(v("--line-2"));
    const vilagos = document.documentElement.getAttribute("data-theme") === "light";
    szin.lap.set(v(vilagos ? "--face-a" : "--face-b"));
    egbolt.groundColor.copy(szin.bg);
    egbolt.intensity = vilagos ? 2.4 : 1.6;
    nap.intensity = vilagos ? 1.2 : 1.7;
    for (const t of T) { for (const m of [t.regi, t.uj, t.torolt]) if (m) m.material.color.copy(szin.lap); for (const e of [t.regiEl, t.toroltEl]) if (e) e.material.color.copy(szin.ink); }
    sikLap.material.color.copy(szin.vonal); sikSzel.material.color.copy(szin.vonal);
    meretAnyag.color.copy(szin.gold); meretVeg.material.color.copy(szin.gold);
  }

  /* ---------------- vezérlés: csak a záró jelenetben ---------------- */
  const controls = new OrbitControls(camera, vaszon);
  controls.enableZoom = false; controls.enablePan = false; controls.enableDamping = false; controls.enabled = false;
  let kezi = false;                               // a látogató elforgatta-e a modellt
  controls.addEventListener("change", () => { if (controls.enabled) { kezi = true; ker(); } });
  vaszon.addEventListener("dblclick", () => { kezi = false; ker(); });

  /* ---------------- kamera ---------------- */
  let W = 1, H = 1;
  function kameraAllas(a, b, t) {
    const az = lerp(a.az, b.az, t), el = lerp(a.el, b.el, t), cz = lerp(a.cz, b.cz, t);
    const tg = lerp(Math.tan(a.fov * Math.PI / 360), Math.tan(b.fov * Math.PI / 360), t);
    const mag = Math.max(lerp(a.mag, b.mag, t), lerp(a.mag, b.mag, t) * 1.18 / (W / H));   // keskeny vásznon távolabbról
    const d = mag / (2 * tg);
    const A = az * Math.PI / 180, E = el * Math.PI / 180;
    camera.fov = Math.atan(tg) * 360 / Math.PI;
    camera.near = Math.max(1, d - 400); camera.far = d + 400;
    camera.position.set(d * Math.cos(E) * Math.cos(A), d * Math.cos(E) * Math.sin(A), cz + d * Math.sin(E));
    controls.target.set(0, 0, cz);
    camera.lookAt(0, 0, cz);
    camera.updateProjectionMatrix();
    return mag;
  }

  /* ---------------- a rajz (SVG) ---------------- */
  const NS = "http://www.w3.org/2000/svg";
  const uj = (nev, attr, szulo) => { const e = document.createElementNS(NS, nev); for (const k in attr) e.setAttribute(k, attr[k]); if (szulo) szulo.appendChild(e); return e; };
  const NEZET = { elol: { cim: "elölnézet", fel: 26 }, felul: { cim: "felülnézet", fel: 60 }, oldal: { cim: "oldalnézet", fel: 26 } };
  const lanc = (l) => { let d = ""; for (let k = 0; k < l.length; k += 2) d += (k ? "L" : "M") + l[k] + " " + (-l[k + 1]); return d; };
  for (const nev in NEZET) {
    const g = NEZET[nev].g = uj("g", {}, rajz);
    const ad = rajzAdat.nezetek[nev];
    uj("path", { class: "tak", d: ad.takart.map(lanc).join("") }, g);
    NEZET[nev].seg = uj("path", { class: "seg", d: ((rajzAdat.segedvonalak || {})[nev] || []).map(lanc).join("") }, g);
    uj("path", { class: "lat", d: ad.lathato.map(lanc).join("") }, g);
    const m = NEZET[nev].m = uj("g", {}, g);
    NEZET[nev].szovegek = [];
    let also = NEZET[nev].fel, mutAlso = -1e9;      // a nézet és a méretei alsó széle: a nézetfelirat ez alá kerül
    for (const r of rajzAdat.meretek.filter((x) => x.nezet === nev)) {
      let a = [r.a[0], -r.a[1]], b = [r.b[0], -r.b[1]], hol;
      if (r.tipus === "hossz") {
        // méretvonal a két pont között, a „tav” távolsággal kitolva (a nézet síkjában, kifelé)
        // függőleges méret, ha a két pont inkább függőlegesen tér el; a méretvonal a távolabbi ponttól számít
        const fugg = Math.abs(a[1] - b[1]) > Math.abs(a[0] - b[0]);
        const X = (r.tav > 0 ? Math.max(a[0], b[0]) : Math.min(a[0], b[0])) + r.tav;
        const Y = (r.tav > 0 ? Math.min(a[1], b[1]) : Math.max(a[1], b[1])) - r.tav;
        const a2 = fugg ? [X, a[1]] : [a[0], Y], b2 = fugg ? [X, b[1]] : [b[0], Y];
        uj("path", { class: "mer", d: `M${a[0]} ${a[1]}L${a2[0]} ${a2[1]}M${b[0]} ${b[1]}L${b2[0]} ${b2[1]}M${a2[0]} ${a2[1]}L${b2[0]} ${b2[1]}` }, m);
        hol = [(a2[0] + b2[0]) / 2, (a2[1] + b2[1]) / 2, "middle", fugg ? "fugg" : "viz"];
        also = Math.max(also, a2[1], b2[1]);
      } else {
        uj("path", { class: "mer", d: `M${a[0]} ${a[1]}L${b[0]} ${b[1]}` }, m);
        hol = [b[0], b[1], b[0] < a[0] ? "end" : "start", "mut"];
        mutAlso = Math.max(mutAlso, b[1]);
      }
      const t = uj("text", { "text-anchor": hol[2], "dominant-baseline": "central" }, m);
      t.textContent = r.szoveg;
      NEZET[nev].szovegek.push({ t, x: hol[0], y: hol[1], mod: hol[3], bal: hol[2] === "end" });
    }
    NEZET[nev].also = also; NEZET[nev].mutAlso = mutAlso;
    const c = NEZET[nev].c = uj("text", { class: "cim", x: 0, "text-anchor": "middle", "dominant-baseline": "hanging" }, g);
    c.textContent = NEZET[nev].cim;
  }
  function rajzKi(atusz, elrendez, meret, ppm) {
    // atusz: a rajz láthatósága · elrendez: 0 = az elölnézet a 3D kép helyén, 1 = három nézet a helyén · meret: a méretek láthatósága
    rajz.style.opacity = atusz;
    if (atusz <= 0) return;
    rajz.setAttribute("viewBox", `0 0 ${W} ${H}`);
    const szelX = 58, szelY = 30, px = W < 700 ? 10.5 : 13;   // hely a széleken (mm), betűméret (képpont)
    // a nézetek közti hely a betűmérettől függ: az elölnézet alá a 120-as méret és a felirat, a felülnézet fölé a mutatók férnek
    let hez = 34, teljesW, teljesH, k;
    for (let kor = 0; kor < 2; kor++) {
      teljesW = 120 + hez + 120 + 2 * szelX; teljesH = 52 + hez + 120 + 2 * szelY;
      k = Math.min(W / teljesW, H / teljesH);
      hez = Math.max(34, 27 + 1.7 * px / k + 5 / k);
    }
    teljesW = 120 + hez + 120 + 2 * szelX; teljesH = 52 + hez + 120 + 2 * szelY;
    k = Math.min(W / teljesW, H / teljesH);
    const x0 = (W - teljesW * k) / 2 + (szelX + 60) * k, y0 = (H - teljesH * k) / 2 + (szelY + 26) * k;
    const veg = { elol: [x0, y0], felul: [x0, y0 + (26 + hez + 60) * k], oldal: [x0 + (60 + hez + 60) * k, y0] };
    const e = sima(elrendez);
    for (const nev in NEZET) {
      const n = NEZET[nev];
      const sk = lerp(ppm, k, e);
      const x = lerp(nev === "oldal" ? W / 2 - 40 * ppm : W / 2, veg[nev][0], e);
      const y = lerp(nev === "felul" ? H / 2 - 30 * ppm : H / 2, veg[nev][1], e);
      n.g.setAttribute("transform", `translate(${x.toFixed(2)} ${y.toFixed(2)}) scale(${sk.toFixed(4)})`);
      n.g.style.opacity = nev === "elol" ? 1 : e;
      n.m.style.opacity = meret; n.seg.style.opacity = meret;
      n.c.style.opacity = e;
      const betu = px / sk;
      for (const s of n.szovegek) {
        // a méretszám a vonal fölött áll (függőleges méretnél elforgatva, a vonal bal oldalán), a mutató szövege a vonal végétől kicsit elhúzva
        const x = s.mod === "fugg" ? s.x - betu * 0.62 : s.mod === "mut" ? s.x + (s.bal ? -1 : 1) * betu * 0.35 : s.x;
        const y = s.mod === "viz" ? s.y - betu * 0.62 : s.y;
        s.t.setAttribute("x", x.toFixed(2)); s.t.setAttribute("y", y.toFixed(2));
        s.t.setAttribute("font-size", betu.toFixed(2));
        if (s.mod === "fugg") s.t.setAttribute("transform", `rotate(-90 ${x.toFixed(2)} ${y.toFixed(2)})`);
      }
      n.c.setAttribute("font-size", (betu * 0.95).toFixed(2));
      n.c.setAttribute("y", (Math.max(n.also, n.mutAlso + betu * 0.6) + 5 / sk).toFixed(2));
    }
  }

  /* ---------------- oldalsáv: kód, kapuk ---------------- */
  const kod = $("kod"), kodsorok = $("kodsorok"), kodfej = $("kodfej"), meres = $("meres");
  let kodLepes = -2;
  // ha a kódsorok jobbra még folytatódnak, a jobb szél elhalványul: ez jelzi, hogy oldalra húzható
  const kodSzel = () => kodsorok.classList.toggle("gy-tobb", kodsorok.scrollWidth - kodsorok.clientWidth - kodsorok.scrollLeft > 2);
  kodsorok.addEventListener("scroll", kodSzel, { passive: true });
  new ResizeObserver(kodSzel).observe(kodsorok);
  function kodKi(k) {
    if (k === kodLepes) return;
    kodLepes = k;
    kod.hidden = k < 0;
    if (k < 0) return;
    const lepes = L[k], [a, b] = lepes.sorok;
    kodfej.textContent = `csapagyhaz.py · ${a}–${b}. sor`;
    kodsorok.replaceChildren(...sorok.slice(a - 1, b).map((sor, i) => { const e = document.createElement("span"); e.dataset.n = a + i; e.textContent = sor || " "; return e; }));
    kodsorok.scrollTop = 0; kodsorok.scrollLeft = 0;
    kodSzel();
    const resz = [lepes.ervenyes ? "érvényes alak ✓" : "hibás alak ✗"];
    resz.push(lepes.terfogat ? `térfogat: <b>${hu(lepes.terfogat / 1000, 1)} cm³</b>` : `terület: <b>${hu(lepes.terulet / 100, 1)} cm²</b>`);
    meres.innerHTML = "A CAD-mag szerint: " + resz.join(" · ");
  }
  function kapukKi(lista) {
    const ertek = (x, e) => typeof x === "boolean" ? (x ? "igen" : "nem") : Array.isArray(x) ? x.map((y) => hu(y, 1)).join("; ") : hu(x, e === "mm" || e === "°" ? 1 : 0) + (e === "°" ? "°" : e ? " " + e : "");
    const t = document.createElement("table");
    t.innerHTML = "<thead><tr><th>Kapu</th><th class='sz'>Mért</th><th class='sz gy-elv'>Elvárt</th><th>Eredmény</th></tr></thead>";
    const tb = t.createTBody();
    for (const k of lista) {
      const tr = tb.insertRow();
      tr.dataset.id = k.id;
      tr.innerHTML = `<td></td><td class="sz"></td><td class="sz gy-elv"></td><td class="${k.megfelel ? "ok" : "nem"}">${k.megfelel ? "✓ megfelel" : "✗ eltér"}</td>`;
      tr.cells[0].textContent = k.nev; tr.cells[1].textContent = ertek(k.mert, k.egyseg); tr.cells[2].textContent = ertek(k.elvart, k.egyseg);
    }
    $("kapuk").replaceChildren(t);
  }
  function naploKi(lista) {
    const ol = $("naplo-lista");
    ol.replaceChildren(...lista.map((b) => {
      const li = document.createElement("li");
      const jo = b.eredmeny === "megfelelt";
      const ido = document.createElement("time"); ido.dateTime = b.ido; ido.textContent = b.ido.replace("T", " ").slice(0, 16);
      const er = document.createElement("span"); er.className = jo ? "ok" : "nem";
      er.textContent = jo ? ` ✓ mind a ${b.kapuk.length} kapu megfelelt` : b.eredmeny === "kivétel" ? " ✗ hibával megállt" : ` ✗ megbukott: ${b.megbukott.join(", ")}`;
      li.append(ido, er);
      if (b.megjegyzes) li.append(" · " + b.megjegyzes.trim());
      if (b.hiba) { const c = document.createElement("code"); c.textContent = b.hiba; li.append(" · ", c); }
      return li;
    }));
  }
  const kapuSorok = () => [...document.querySelectorAll("#kapuk tbody tr")];

  /* ---------------- render(p): a teljes állapot p függvénye ---------------- */
  let utolso = null;
  let tapad = true;                               // a színpad éppen a képernyőhöz tapad-e
  function render(p) {
    p = clamp(p);
    let j = Math.min(N - 1, Math.floor(p * N)), t = clamp(p * N - j);
    const nyersT = t;
    if (kevesMozgas.matches) t = 1;               // csökkentett mozgás: jelenetenként állókép, kameraút nélkül
    const elozoAllas = ALLAS[Math.max(0, j - 1)], allas = ALLAS[j];
    const mozdul = elozoAllas !== allas;
    const kt = mozdul ? sima(szakasz(t, 0, 0.32)) : 1;          // a kamera csak jelenetváltáskor mozdul
    const u = mozdul ? szakasz(t, 0.34, 0.92) : szakasz(t, 0.06, 0.9);   // a jelenet saját változása
    const forog = j === 9 && nyersT > 0.6 && tapad;   // forgatni csak a záró jelenet végén, tapadó színpadon lehet
    if (!forog) kezi = false;
    let mag = 0;
    if (!(forog && kezi)) mag = kameraAllas(elozoAllas, allas, kt);
    controls.enabled = forog;
    vaszon.classList.toggle("gy-forog", forog);

    // melyik lépés teste látszik
    const k = j <= 0 ? -1 : Math.min(5, j - 1);
    T.forEach((x, n) => { x.cs.visible = n === k; });
    if (k >= 0) {
      const x = T[k], epul = j >= 1 && j <= 6;
      const rajzol = epul ? szakasz(u, 0, 0.55) : 1;            // az új élek berajzolódnak
      const f = epul ? sima(szakasz(u, 0.55, 0.9)) : 1;         // az új felület ráúszik
      const arany = epul ? sima(szakasz(u, 0, 0.08)) * (1 - sima(szakasz(u, 0.86, 1))) : 0;
      x.cs.scale.z = 1;
      x.regi.visible = true;
      x.uj.material.transparent = f < 1; x.uj.material.depthWrite = f >= 1; x.uj.material.opacity = f; x.uj.visible = f > 0;
      if (x.torolt) { x.torolt.visible = f < 1; x.torolt.material.transparent = true; x.torolt.material.depthWrite = false; x.torolt.material.opacity = 1 - f; }
      if (x.toroltEl) { x.toroltEl.visible = f < 1; x.toroltEl.material.opacity = 1 - f; }
      x.ujEl.geometry.setDrawRange(0, Math.round(x.ujElDb / 2 * rajzol) * 2);
      x.ujEl.material.color.copy(szin.ink).lerp(szin.gold, arany);
      if (j === 2) {                                            // kihúzás: a test a kihúzás irányában nő
        x.cs.scale.z = Math.max(0.0008, sima(u));
        x.uj.material.transparent = false; x.uj.material.depthWrite = true; x.uj.material.opacity = 1; x.uj.visible = true;
        if (x.torolt) x.torolt.visible = false;
        x.ujEl.geometry.setDrawRange(0, x.ujElDb);
      }
    }
    // rajzsík
    const sikLat = j === 0 ? lerp(0.45, 1, sima(szakasz(t, 0, 0.6))) : j === 1 ? 1 : j === 2 ? 1 - sima(szakasz(u, 0, 0.5)) : 0;
    sik.visible = sikLat > 0;
    sikLap.material.opacity = 0.1 * sikLat; sikSzel.material.opacity = sikLat;

    // 7. jelenet: a kapuk egyenként, a testen a méretvonallal
    const sorokK = kapuSorok();
    const hany = j === 7 ? Math.min(sorokK.length, Math.floor(szakasz(t, 0.04, 0.9) * sorokK.length + 1e-9) + (t > 0.04 ? 1 : 0)) : sorokK.length;
    const aktiv = j === 7 && hany > 0 && t < 0.97 ? kapuk.kapuk[Math.min(hany, sorokK.length) - 1] : null;
    sorokK.forEach((tr, n) => { tr.classList.toggle("gy-rejt", n >= hany); tr.classList.toggle("gy-akt", !!aktiv && tr.dataset.id === aktiv.id); });
    const vonal = aktiv && aktiv.vonal;
    meretVonal.visible = meretVeg.visible = !!vonal;
    if (vonal && meretId !== aktiv.id) {
      const pontok = vonal.flat();
      meretVonal.geometry.dispose(); meretVeg.geometry.dispose();
      meretVonal.geometry = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(pontok, 3));
      meretVeg.geometry = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(pontok, 3));
    }
    meretId = vonal ? aktiv.id : null;
    if (j === 7) {                                              // a táblázat a helyére fér: mindig az éppen megjelenő sor látszik
      const doboz = $("kapuk"), sav = doboz.closest(".gy-oldal");
      doboz.style.maxHeight = Math.max(60, sav.getBoundingClientRect().bottom - 36 - doboz.getBoundingClientRect().top) + "px";
      const sor = sorokK[Math.max(0, Math.min(hany, sorokK.length) - 1)];
      doboz.scrollTop = sor ? Math.max(0, sor.offsetTop + sor.offsetHeight - doboz.clientHeight) : 0;
    }

    // 8–9. jelenet: a vászon átúszik a rajzba, majd vissza
    let atusz = 0, elrendez = 0, meret = 0;
    if (j === 8) { atusz = sima(szakasz(t, 0.36, 0.5)); elrendez = szakasz(t, 0.5, 0.82); meret = sima(szakasz(t, 0.84, 0.97)); }
    if (j === 9) { atusz = 1 - sima(szakasz(t, 0, 0.14)); elrendez = 1; meret = 1; }
    vaszon.style.opacity = j === 8 ? 1 - atusz : j === 9 ? sima(szakasz(t, 0, 0.14)) : 1;
    rajzKi(atusz, elrendez, meret, H / (mag || 1));

    // oldalsáv
    lepesLi.forEach((li, n) => li.classList.toggle("gy-most", n === j));
    kodKi(j >= 1 && j <= 6 ? j - 1 : -1);
    $("halad").style.transform = `scaleX(${p.toFixed(4)})`;
    $("hanyadik").textContent = `${j + 1} / ${N}`;

    renderer.render(scene, camera);
    utolso = { p, jelenet: j, t };
    return utolso;
  }

  /* ---------------- görgetésfigyelő ---------------- */
  let kezzel = null;                              // teszthez rögzített p (window.__jelenet)
  let lathato = true, varakozik = false, piszkos = true, elozoP = -1;
  function arany() {
    if (kezzel !== null) return kezzel;
    const r = ut.getBoundingClientRect();
    const hossz = ut.offsetHeight - szinpad.offsetHeight;
    return hossz > 0 ? clamp(-r.top / hossz) : 0;
  }
  function meretez() {
    const w = hely.clientWidth, h = hely.clientHeight;
    if (!w || !h) return;
    if (w !== W || h !== H) { W = w; H = h; renderer.setSize(W, H, false); camera.aspect = W / H; camera.updateProjectionMatrix(); piszkos = true; }
  }
  function kocka() {
    varakozik = false;
    if (!lathato || document.hidden) return;
    const hol = ut.getBoundingClientRect();
    const most = kezzel !== null || (hol.top <= 1 && hol.bottom >= szinpad.offsetHeight - 1);
    if (most !== tapad) { tapad = most; piszkos = true; }
    meretez();
    const p = arany();
    if (!piszkos && Math.abs(p - elozoP) < 1e-5) return;
    piszkos = false; elozoP = p;
    render(p);
  }
  function ker() { piszkos = true; utem(); }
  function utem() { if (!varakozik) { varakozik = true; requestAnimationFrame(kocka); } }
  addEventListener("scroll", utem, { passive: true });
  addEventListener("resize", ker);
  document.addEventListener("visibilitychange", ker);
  new ResizeObserver(ker).observe(hely);
  new IntersectionObserver((e) => { lathato = e[0].isIntersecting; if (lathato) ker(); }).observe(szinpad);
  new MutationObserver(() => { szinek(); ker(); }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  kevesMozgas.addEventListener("change", ker);

  // billentyűzet: a lépés címére fókuszálva a jelenet odaugrik
  lepesLi.forEach((li, n) => {
    const a = li.querySelector("h2 a");
    const ugrik = () => {
      const hossz = ut.offsetHeight - szinpad.offsetHeight;
      const cel = ut.getBoundingClientRect().top + scrollY + hossz * (n + 0.95) / N;
      if (Math.abs(scrollY - cel) > 2) scrollTo({ top: cel, behavior: "instant" });
    };
    a.addEventListener("focus", ugrik);
    a.addEventListener("click", (e) => { e.preventDefault(); ugrik(); });
  });

  // teszteléshez és képkockánkénti felvételhez: window.__jelenet(0.42) rögzíti p-t, window.__jelenet(null) visszaadja a görgetésnek
  window.__jelenet = (p) => {
    kezzel = p === null || p === undefined ? null : clamp(+p);
    meretez(); piszkos = false; elozoP = arany();
    return render(elozoP);
  };

  window.__allapot = () => utolso;                // az utoljára kirajzolt állapot (teszthez)
  szinek();
  meretez();
  ker();

  // közvetlen hivatkozás egy képkockára: ?p=0.45 (állóképekhez és felvételhez); ?kep=1 csak a vásznat mutatja
  const q = new URLSearchParams(location.search);
  if (q.has("kep")) document.documentElement.classList.add("gy-kep");
  if (q.has("p")) {
    if (!q.has("kep")) scrollTo({ top: ut.getBoundingClientRect().top + scrollY + 2, behavior: "instant" });
    requestAnimationFrame(() => { window.__jelenet(q.get("p")); document.documentElement.dataset.kesz = "1"; });
  }
}

indul().catch((hiba) => {
  // ha az indulás bármelyik pontján hiba történik, az állóképes lista marad
  document.documentElement.classList.remove("gy-elo");
  console.warn("Az élő bemutató leállt, az állóképes lista marad:", hiba);
});
