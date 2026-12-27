# AI-tananyagok — nyitóoldal

Ingyenes, magyar nyelvű AI-tananyagok nyitóoldala (https://ailessons.hu, korábban csaplard.github.io). A bevezető hátterében egy forgatható 3D transzformer-modell áll. Minden szöveg magyar, a tegező, hétköznapi hangnemet tartsd meg.

## Build nincs

A repó statikus HTML; a GitHub Pages közvetlenül ezt szolgálja ki. Helyi kipróbálás: `python -m http.server` a repó gyökerében (az útvonalak `/`-rel kezdődnek, fájlként megnyitva nem működik).

## Szerkezet

- `index.html` — a nyitóoldal teljes tartalma: fejléc, bevezető, útvonal (`#route`), „Minden anyag” (`.grid7`), „Mi változott?”, lábléc.
- `assets/nyito/main.js` — téma-váltó, élő cím (tokenek + figyelem-ívek), a 3D modell indítása, mozgásérzékelés-kapcsoló, útvonal-ív és nézetváltás, nagyítógombok.
- `assets/nyito/scene.js` — a 3D modell (three.js): geometria, anyagok, régiók, nézetek (`VIEWS`), címkék, vezérlés, döntés mobilon.
- `assets/nyito/nyito.css` — színtokenek és a nyitóoldal minden stílusa.
- `assets/vendor/three-0.169.0/` — a three.js helyi másolata (MIT); az `index.html` importmapje ide mutat.
- `assets/ait.css`, `assets/tananyag.*` — a tananyagoldalak közös kerete (a nyitóoldal nem használja).
- A tervezési források (arculat, tokenek, tokenizáló, jelgenerátor) a Claude Design-projektben vannak: `C:\dev\oktatóanyagorrasoki-tananyagok-claude-codei-tananyagok\`.

## Így rajzol egy AI alkatrészt (`/igy-rajzol-az-ai/`)

Görgetésre épülő 3D-bemutató: egyetlen mondatból hat CAD-művelettel alkatrész, kapukkal ellenőrizve, a végén háromnézetes rajz. Ez az egyetlen gépészeti tárgyú anyag (lásd az arculati szabályoknál a kivételt).

- `index.html` — a tíz jelenet valódi HTML-lista (`#lepesek`), jelenetenként állóképpel; szkript vagy WebGL nélkül ez látszik. `oldal.css` — csak tokenek; az élő színpadot a `html.gy-elo` osztály kapcsolja be. `oldal.js` — görgetésfigyelő és a three.js jelenet.
- `forras/csapagyhaz.py` — az AI-ügynök által írt program (build123d), műveletenként egy függvény; `forras/OLVASSEL.md` a futtatás. A Python-környezet nincs a repóban.
- `adat/` — a program kimenete: `lepesek.json` (háló, élek, új és megszűnt elemek, a művelet sorai), `kapuk.json`, `rajz.json`, `naplo.json`. Kézzel nem szerkesztjük; a program írja, a naplót csak hozzáfűzi.
- `allokepek/j0…j9.jpg` és `poszter-v1.jpg` — fej nélküli böngészővel készülnek a `?kep=1&p=…` hivatkozásból (a képernyőkép a dokumentum tetejétől indul, a nézetablak 96 px-lel alacsonyabb az ablaknál).

Szabályok:

- **A kép a görgetési arány tiszta függvénye:** `render(p)`, időre futó átmenet nélkül. Teszthez `window.__jelenet(p)` (rögzít), `window.__jelenet(null)` (visszaadja a görgetésnek), `window.__allapot()`.
- **Egy jelenet, egy változás.** A kamera csak jelenetváltáskor mozdul (`ALLAS`), a jelenet első harmadában.
- **A görgő és az ujj az oldalt görgeti:** a vászon csak a záró jelenet utolsó 40%-ában kap mutatóeseményt, és csak amíg a színpad a képernyőhöz tapad; előtte `pointer-events: none`. Csökkentett mozgásnál is a nyers görgetési arány dönt. Nincs scroll-snap, nincs görgetés-eltérítés.
- **Rajzolás** csak ha `p` változott, képkockánként egyszer, és csak amíg a színpad látszik és a lap előtérben van. Képpontarány legfeljebb 2, utófeldolgozás nincs.
- **A kód az igazi:** a kódpanel a `csapagyhaz.py` sorait tölti be a `lepesek.json` sortartománya szerint; a kapuk, a napló és a rajz az `adat/` fájljaiból jön. Számot vagy kódsort kézzel beírni tilos. Ha a program változik, futtasd újra, és készíts új állóképeket.
- **Őszinteség:** az oldal kimondja, hogy a programot AI-ügynök írta a kérésből, hogy a geometria CAD-magból jön, hogy a lépések közti átmenet szemléltető, és mit hagyott nyitva a kérés. A könyvtár neve csak a forrásjegyzékben és a letölthető kódban szerepel, a szövegben „CAD-mag” és „Python CAD-könyvtár”.
- `prefers-reduced-motion` esetén jelenetenként a végállapot látszik, kameraút nélkül.
- **Kapuk:** a kérés minden számának saját kapuja van; a térfogat csak ráadás (a letörés térfogata belefér a tűrésébe). Ha egy mérés nem egyetlen értéket ad, a kapu megbukik, nem kivételt dob.
- **Hiba esetén** (betöltés, WebGL, elveszett környezet) a `gy-elo` osztály lekerül, és az állóképes lista marad.
- **JSON-LD:** `LearningResource`, nem `Course`, mert ennek az anyagnak nincs szintje és időigénye; kitalálni nem szabad.

## Új anyag felvétele

1. `index.html` → `#route`: új `<li data-view="..." data-say="...">` (szám, cím, egysoros leírás). Ha még nem érhető el: `class="soon"`, link helyett `div.soon-box`, és a leírás végén „hamarosan”.
2. `assets/nyito/scene.js` → `VIEWS`: új nézet `{ pos, tgt, lit: [régiók] }`. Régiók: `tokens`, `embed`, `stream`, `attn`, `mlp`, `out`, `top`, `docs`; `"all"` = minden. `warn: true` borostyán kiemelés, `wire: true` csak élek.
3. `index.html` → `.grid7`: új elem jellel (SVG), számmal, címmel, egy mondattal és tényekkel. Új jelet a design-projekt `tools/glyphs.py` stílusában rajzolj (izometrikus, üveg + arany, tokenszínekkel).
4. Ha változik a darabszám, igazítsd a rácsot (`.grid7` oszlopai; most 9 elem: 2, 3, majd 1240 px-től 9 oszlop). A rácsban és az útvonalban rövid cím kell, mert 9 oszlopnál egy hasáb kb. 130–140 px.

## Kereshetőség (SEO)

- `robots.txt` és `sitemap.xml` a gyökérben. Új oldalnál vedd fel a sitemap-be, és frissítsd a `lastmod` dátumot a lényegesen módosított oldalaknál.
- Minden nyilvános oldal fejében: beszédes `<title>` („Téma: mit tanulsz meg · AI-tananyagok”), `description`, `canonical`, Open Graph blokk (`og:*`, `twitter:card`) és a tananyagoknál `Course` típusú JSON-LD (szint, időigény, ingyenes, magyar). A megosztási kép: `/assets/og-kep-v2.jpg` (2400×1260, a nyitóoldal kétszeres felbontású képernyőképe; új képnél új fájlnév kell, mert a közösségi oldalak a régit tárolják).
- A nyitóoldal JSON-LD-je (`WebSite` + `ItemList`) sorolja fel az anyagokat; új anyagnál ide is fel kell venni.
- Csak valós adat kerülhet a strukturált adatokba (szint, idő, forrás), ugyanaz, ami az oldalon látszik.
- A 3D modul (`scene.js` és a three.js) dinamikusan töltődik be (`import()` a `boot()`-ban), a fájlokat `modulepreload` jelzések töltik le előre.

## Élő cím (ezt meg kell tartani)

- A főcím valódi tokenekből áll (`TOK` a `assets/nyito/main.js`-ben, `[szórészlet, azonosító]` párok). Új címszöveghez futtasd a design-projektben: `npm run tokenize -- "szöveg"`, és az eredményt másold be. Azonosítót soha ne találj ki.
- Rámutatáskor a szórészlet ívet húz minden korábbi részletre, a vastagság a (szemléltető) súly, és előre sosem néz. Ez a funkció az oldal névjegye.
- A cím animációjához nem kerül magyarázó szöveg (a felhasználó kérése): csak az ívek és a kiemelés látszik.

## Vezérlés (így kell működnie)

- **Egér:** húzással forgat. A sima görgő mindig az oldalt görgeti. Nagyítás: Ctrl/⌘ + görgő, vagy a jobb alsó +/−/↺ gombok. Dupla kattintás: alapnézet.
- **Érintés:** egy ujj forgat, két ujj csippentve nagyít, dupla koppintás: alapnézet. Érintőképernyőn nincsenek nagyítógombok, a mozgás gombja ott is megvan. A modell mobilon csak a képernyő kb. 60%-át foglalja, hogy mellette görgetni lehessen.
- **Billentyű:** a kijelölt modellen a bal/jobb nyíl forgat, a +/− nagyít.
- **Világos módban nincs talajrács** (`floor.visible = !C.light`), mert zavarja a képet.
- **Elrendezés:** 1280 px-től háromhasábos (szöveg, modell a háttérben, útvonal); a 3D vászon ilyenkor a teljes képernyőszélességet kitölti (`.hero-grid{position:static}`), a hasábok a legfeljebb 1440 px-es középső sávban maradnak, a modell közepét az `offsetFor()` igazítja; alatta egymás alatti (szöveg, modell, útvonal). A határt a CSS (`max-width:1279.98px`) és a JS (`innerWidth`, nem a tároló szélessége) ugyanígy méri.
- **Címkék és szöveg:** asztali elrendezésben a `fitLabels()` (main.js) megméri a 3D címkék és a bevezető szövegsorainak távolságát, és ha 28 px-nél kevesebb, a képet a szükséges mértékben jobbra tolja (`model.shift`). 1280–1480 px között a kamera kicsit távolabb áll (`viewDist`), hogy a modell a hasábok közé férjen.
- **Eltolás (pan) nincs,** hogy a modell ne csússzon a szöveg alá. A nagyításnak alsó határa van (`minDistance`) ugyanezért.
- **Anyagváltás:** a listában egy anyagra mutatva a kamera ugyanabból a távolságból arra a részre fordul, és kiemeli. Egérrel a listáról lemenve visszaáll.

## Mozgás

- A nyitó modell egy token születését játssza le (`stepStory()`): a jel felfut a rétegeken, a kimenet kiválaszt egy szót, a szó visszarepül a bemenetre, és a következő kör már vele indul. A mondat végén rövid szünet, majd elölről. Az oszlopok magassága szemléltető.
- Az élő mozgás csak akkor fut, ha a modell látszik és a lap előtérben van; egy perc tétlenség után a mondat végén megáll, és a következő mozdulatra folytatódik (`awake()`). Megállítva csak interakcióra rajzol (`kick()`).
- A „Mozgás megállítása” gomb kötelező (WCAG 2.2.2). Gyenge gépen előbb a felbontás csökken, aztán a mozgás magától megáll (`tuneQuality()`).
- `prefers-reduced-motion` esetén a kész mondat áll, felfutás, kameraút és gomb nélkül; a nézet azonnal vált.
- Az ívek egyetlen közös geometriában vannak (egy rajzolási hívás); új ívet az `addCurve()`-vel vegyél fel, a megfelelő csoportba (`GROUPS`).

## Döntés mobilon (giroszkóp)

- A telefon döntése legfeljebb ±12°-kal fordítja el a kamerát az aktuális nézethez képest, simítva (`scene.js` → „döntés mobilon”). A vezérlő állapotát nem módosítja, csak a rajzolás idejére hat.
- Érintéses forgatás közben szünetel; utána az új tartás a nyugalmi helyzet, és a hatás lassan tér vissza.
- Androidon magától indul. iOS-en a „Mozgásérzékelés be” kapcsoló kér engedélyt (`DeviceOrientationEvent.requestPermission`).
- Csak érdemi (0,1°-nál nagyobb) változásra rajzol újra, és csak amíg a modell látható és a lap nincs háttérben.
- `prefers-reduced-motion` esetén ki van kapcsolva, a kapcsoló sem jelenik meg.

## Téma

- Sötét módban a vászon háttere pontosan `--bg` (`applyClear()` a scene.js-ben; a ragyogás-utófeldolgozás miatt a színt előre lineárisra alakítjuk). Világos módban a vászon átlátszó.

- Az oldal alapból sötét módban indul, a rendszerbeállítástól függetlenül. Világos mód csak akkor, ha a látogató a kapcsolóval kiválasztotta (`localStorage: ait-theme`). Ez minden oldal fejének első szkriptjében van.

## Arculati szabályok (kötelező)

- **Színek csak tokenekből** (`assets/nyito/nyito.css`, forrás: a design-projekt `design/tokens.json` fájlja).
  - Arany (`--gold`) = fő adatút, kiemelés, haladás.
  - `--q` / `--k` / `--v` = Query / Key / Value jelek, kizárólag jelként.
- **Betűk:** Literata (címek, folyószöveg) és Geologica (felület, címkék, számok).
  - Minden új betűtípusnál vizuálisan ellenőrizd, hogy az ő, ű, Ő, Ű tisztán kétvesszős. Egyes keskenyíthető betűknél keskeny állásban összeolvad, és ó-nak látszik.
- **Kontraszt:** a folyószöveg legalább 7:1, a mellékszöveg legalább 4,5:1, mindkét módban. A világos mód külön megtervezett, nem invertálás.
- **Kerüld:**
  - címke a főcímek fölött, apró szakaszszámok díszként;
  - díszítő rács, kitalált koordináták;
  - egyforma kártyák rácsa, keretes dobozok, oldalsó színcsík;
  - csupa nagybetűs monospace feliratok;
  - lila–kék színátmenet, neon, üveghatás a felületen;
  - robot, agy, áramköri kép; gépészeti, gyári, ipari példák.
    - Egyetlen kivétel: az „Így rajzol egy AI alkatrészt” anyag (`/igy-rajzol-az-ai/`) gépészeti tárgyú, ott az alkatrész maga a téma. Minden más tananyagban és a nyitóoldal szövegeiben a tiltás változatlan.
- **Őszinteség:**
  - Nincs kitalált statisztika („50+ példa”), kitalált idézet vagy ár-duma. Csak olyan anyag és szám kerülhet ki, ami valóban létezik.
  - Ami szemléltető (figyelemsúly, valószínűség), azt az oldal mondja is ki.
- **Márka- és cégnév nem szerepelhet** a tartalomban (az oldal neve: „AI-tananyagok”).

## Ellenőrzés minden változtatás után

- 390 px és 1440 px szélességen, sötét és világos módban: nincs vízszintes görgetés (`scrollWidth === clientWidth`), nincs konzolhiba.
- A cím ívei működnek, a modell forog (egér és érintés), a görgő az oldalt görgeti.
- Kontraszt: új színpárnál számold ki (WCAG).
