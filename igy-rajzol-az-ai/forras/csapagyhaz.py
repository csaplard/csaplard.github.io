"""Peremes csapágyház egyetlen mondatból.

A kérés, szó szerint:
„Peremes csapágyház: 120×120×12 mm-es alaplap 10 mm-es saroklekerekítéssel,
közepén Ø70×40 mm-es agy, Ø47 mm-es átmenő furat, négy Ø11 mm-es csavarfurat
96 mm-es osztókörön, az agy tövén R4 lekerekítés, a furat peremén 1×45° letörés.”

Ezt a programot AI-ügynök írta a build123d könyvtárral. A hat műveletet és az
ellenőrző kapukat a fenti kérésből; a kimentést, a rajznézeteket és a naplót a
bemutató oldalhoz, külön utasításra.
Futtatás: lásd OLVASSEL.md. A kimenet az ../adat/ mappába kerül.

Három dolog, amelyet a kérés nyitva hagyott, és az ügynök döntött el:
- az agy 40 mm-e az alaplap felső síkjától mérve értendő (teljes magasság 52 mm);
- a letörés a furat mindkét peremére kerül (fent és lent);
- a négy csavarfurat a sarkok felé áll (az osztókörön 45°-tól indulva).
"""

import datetime
import inspect
import json
import math
import sys
import traceback
from pathlib import Path

from build123d import (
    Align, Cylinder, GeomType, PolarLocations, Pos, RectangleRounded,
    chamfer, extrude, fillet,
)

# ---- a kérés számai -------------------------------------------------------
LAP = 120.0          # alaplap oldala
LAP_V = 12.0         # alaplap vastagsága
SAROK_R = 10.0       # saroklekerekítés
AGY_D = 70.0         # agy átmérője
AGY_M = 40.0         # agy magassága az alaplap fölött
FURAT_D = 47.0       # átmenő furat
CSAVAR_D = 11.0      # csavarfurat
CSAVAR_DB = 4        # csavarfuratok száma
OSZTOKOR_D = 96.0    # osztókör
TO_R = 4.0           # lekerekítés az agy tövén
LETORES = 1.0        # letörés a furat peremén (1×45°)
MAGASSAG = LAP_V + AGY_M


# ---- a hat művelet --------------------------------------------------------
def vazlat():
    """1. Zárt kontúr az XY síkon: lekerekített sarkú négyzet."""
    return RectangleRounded(LAP, LAP, SAROK_R)


def kihuzas(kontur):
    """2. A kontúr kihúzása az alaplap vastagságára."""
    return extrude(kontur, amount=LAP_V)


def agy(test):
    """3. Henger az alaplap közepére, egyesítve a lappal."""
    henger = Cylinder(AGY_D / 2, AGY_M, align=(Align.CENTER, Align.CENTER, Align.MIN))
    return test + Pos(0, 0, LAP_V) * henger


def furat(test):
    """4. Átmenő furat a tengelyben: egy henger kivonása."""
    szerszam = Cylinder(FURAT_D / 2, MAGASSAG, align=(Align.CENTER, Align.CENTER, Align.MIN))
    return test - szerszam


def csavarfuratok(test):
    """5. Négy furat körkörös kiosztásban, a sarkok felé (45°-tól indulva)."""
    szerszam = Cylinder(CSAVAR_D / 2, LAP_V, align=(Align.CENTER, Align.CENTER, Align.MIN))
    helyek = PolarLocations(OSZTOKOR_D / 2, CSAVAR_DB, start_angle=45)
    for hely in helyek:
        test = test - hely * szerszam
    return test


def elek(test):
    """6. Lekerekítés az agy tövén, letörés a furat két peremén."""
    korok = test.edges().filter_by(GeomType.CIRCLE)
    to = [e for e in korok
          if abs(e.radius - AGY_D / 2) < 1e-6 and abs(e.center().Z - LAP_V) < 1e-6]
    test = fillet(to, TO_R)
    korok = test.edges().filter_by(GeomType.CIRCLE)
    perem = [e for e in korok if abs(e.radius - FURAT_D / 2) < 1e-6]
    return chamfer(perem, LETORES)


MUVELETEK = [
    ("vazlat", "Vázlat", vazlat),
    ("kihuzas", "Kihúzás", kihuzas),
    ("agy", "Agy", agy),
    ("furat", "Furat", furat),
    ("csavarfuratok", "Csavarfuratok", csavarfuratok),
    ("elek", "Élek", elek),
]


# ---- ellenőrző kapuk ------------------------------------------------------
def elvart_terfogat():
    """A térfogat kézzel felírt képlete, a CAD-magtól függetlenül."""
    lap = (LAP * LAP - (4 - math.pi) * SAROK_R ** 2) * LAP_V
    agy_v = math.pi * (AGY_D / 2) ** 2 * AGY_M
    furat_v = math.pi * (FURAT_D / 2) ** 2 * MAGASSAG
    csavar_v = CSAVAR_DB * math.pi * (CSAVAR_D / 2) ** 2 * LAP_V
    # lekerekítés: forgástest, keresztmetszet r²(1-π/4), súlypont a saroktól r(10-3π)/(3(4-π))
    a = TO_R ** 2 * (1 - math.pi / 4)
    s = TO_R * (10 - 3 * math.pi) / (3 * (4 - math.pi))
    to_v = 2 * math.pi * (AGY_D / 2 + s) * a
    # letörés: derékszögű háromszög forgatva, két peremen
    letores_v = 2 * 2 * math.pi * (FURAT_D / 2 + LETORES / 3) * (LETORES ** 2 / 2)
    return lap + agy_v - furat_v - csavar_v + to_v - letores_v


def z_hengerek(test):
    """A Z tengellyel párhuzamos hengerfelületek: (sugár, x, y, furat-e).

    Furat az a hengerfelület, amelynek normálisa a tengely felé mutat; az agy
    palástja és a lekerekített sarkok kifelé néznek.
    """
    ki = []
    for lap in test.faces().filter_by(GeomType.CYLINDER):
        tengely = lap.axis_of_rotation
        if abs(abs(tengely.direction.Z) - 1) > 1e-6:
            continue
        pont = lap.position_at(0.5, 0.5)
        normalis = lap.normal_at(pont)
        kifele = (pont.X - tengely.position.X) * normalis.X + (pont.Y - tengely.position.Y) * normalis.Y
        ki.append((lap.radius, tengely.position.X, tengely.position.Y, kifele < 0))
    return ki


def egy(ertekek):
    """Ha minden mért érték egyforma, azt adja vissza; különben a listát (az a kapun megbukik)."""
    kulonbozo = sorted({round(e, 3) for e in ertekek})
    return kulonbozo[0] if len(kulonbozo) == 1 else kulonbozo


def kapuk(test):
    """Minden kapu: mért érték, elvárt érték, tűrés, eredmény, és egy méretvonal a testen."""
    bb = test.bounding_box()
    hengerek = z_hengerek(test)
    tengelyben = lambda h: math.hypot(h[1], h[2]) < 1e-6
    furat_d = egy(2 * h[0] for h in hengerek if h[3] and tengelyben(h))
    agy_d = egy(2 * h[0] for h in hengerek if not h[3] and tengelyben(h))
    csavar = [h for h in hengerek if h[3] and not tengelyben(h)]
    kozepek = sorted({(round(h[1], 3), round(h[2], 3)) for h in csavar})
    sarok_r = egy(h[0] for h in hengerek if not h[3] and not tengelyben(h))
    # vízszintes, fölfelé néző síklapok magassága: a legalsó az alaplap teteje
    felso_sikok = sorted(lap.center().Z for lap in test.faces().filter_by(GeomType.PLANE)
                         if lap.normal_at(lap.position_at(0.5, 0.5)).Z > 0.999)
    lap_v = round(felso_sikok[0], 3) if felso_sikok else 0.0
    # a lekerekítés tóruszfelület, a letörés kúpfelület; a méretük a felület magassága
    toruszok = [lap.bounding_box().size.Z for lap in test.faces().filter_by(GeomType.TORUS)]
    kupok = test.faces().filter_by(GeomType.CONE)
    f = LAP / 2
    c = OSZTOKOR_D / 2 * math.cos(math.radians(45))

    def kapu(azon, nev, mert, elvart, tures, egyseg, vonal):
        if isinstance(mert, bool) or isinstance(elvart, bool):
            jo = mert == elvart
        elif isinstance(mert, (int, float)):
            jo = abs(mert - elvart) <= tures
        else:
            jo = False                      # több különböző vagy hiányzó érték: megbukott
        return {"id": azon, "nev": nev, "mert": mert, "elvart": elvart,
                "tures": tures, "egyseg": egyseg, "megfelel": bool(jo), "vonal": vonal}

    return [
        kapu("szelesseg", "Befoglaló szélesség", round(bb.size.X, 3), LAP, 0.01, "mm",
             [[-f, -f, 0], [f, -f, 0]]),
        kapu("melyseg", "Befoglaló mélység", round(bb.size.Y, 3), LAP, 0.01, "mm",
             [[f, -f, 0], [f, f, 0]]),
        kapu("magassag", "Befoglaló magasság", round(bb.size.Z, 3), MAGASSAG, 0.01, "mm",
             [[AGY_D / 2, 0, 0], [AGY_D / 2, 0, MAGASSAG]]),
        kapu("lap_v", "Alaplap vastagsága", lap_v, LAP_V, 0.01, "mm",
             [[f, -f, 0], [f, -f, LAP_V]]),
        kapu("sarok_r", "Sarok sugara", sarok_r, SAROK_R, 0.01, "mm",
             [[f - SAROK_R, -f + SAROK_R, LAP_V], [f - SAROK_R * 0.293, -f + SAROK_R * 0.293, LAP_V]]),
        kapu("agy_d", "Agy átmérője", agy_d, AGY_D, 0.01, "mm",
             [[-AGY_D / 2, 0, MAGASSAG], [AGY_D / 2, 0, MAGASSAG]]),
        kapu("furat", "Furat átmérője", furat_d, FURAT_D, 0.01, "mm",
             [[-FURAT_D / 2, 0, MAGASSAG], [FURAT_D / 2, 0, MAGASSAG]]),
        kapu("csavar_db", "Csavarfuratok száma", len(kozepek), CSAVAR_DB, 0, "db",
             [[c, c, LAP_V], [-c, c, LAP_V], [-c, -c, LAP_V], [c, -c, LAP_V], [c, c, LAP_V]]),
        kapu("csavar_d", "Csavarfurat átmérője", egy(2 * h[0] for h in csavar), CSAVAR_D, 0.01, "mm",
             [[c - CSAVAR_D / 2, c, LAP_V], [c + CSAVAR_D / 2, c, LAP_V]]),
        kapu("osztokor", "Osztókör átmérője", egy(2 * math.hypot(x, y) for x, y in kozepek),
             OSZTOKOR_D, 0.01, "mm", [[-c, -c, LAP_V], [c, c, LAP_V]]),
        kapu("to_r", "Lekerekítés az agy tövén", egy(toruszok), TO_R, 0.01, "mm", None),
        kapu("letores_db", "Letörések száma", len(kupok), 2, 0, "db", None),
        kapu("letores", "Letörés mérete", egy(lap.bounding_box().size.Z for lap in kupok),
             LETORES, 0.01, "mm", None),
        kapu("letores_szog", "Letörés szöge", egy(abs(lap.semi_angle) for lap in kupok),
             45.0, 0.1, "°", None),
        kapu("terfogat", "Térfogat", round(test.volume, 1), round(elvart_terfogat(), 1),
             round(elvart_terfogat() * 0.001, 1), "mm³", None),
        kapu("zart_test", "Érvényes, zárt test",
             bool(test.is_valid and test.is_manifold), True, 0, "", None),
    ]


# ---- kimentés a böngészőnek -----------------------------------------------
HALO_TURES = 0.05    # háromszögháló húrhibája, mm
HALO_SZOG = 0.25     # szögtűrés, radián
EL_TURES = 0.01      # élek vonalláncának húrhibája, mm


def kerek(pont):
    """Koordináták 0,01 mm-es egész egységben."""
    return [round(pont.X * 100), round(pont.Y * 100), round(pont.Z * 100)]


def el_pontok(el):
    """Egy él vonallánca; egyenesnél két pont, ívnél a húrhibából számolt felbontás."""
    if el.geom_type == GeomType.LINE:
        n = 1
    elif el.geom_type == GeomType.CIRCLE:
        lepes = 2 * math.sqrt(2 * el.radius * EL_TURES)
        n = max(6, math.ceil(el.length / lepes))
    else:
        n = max(8, math.ceil(el.length / 0.5))
    return [el.position_at(i / n) for i in range(n + 1)]


def el_jel(el):
    """Helytől függő ujjlenyomat: ebből derül ki, hogy egy él új-e az előző lépéshez képest."""
    p = [tuple(kerek(el.position_at(t))) for t in (0, 0.5, 1)]
    return (min(p[0], p[2]), p[1], max(p[0], p[2]))


def lap_jel(lap):
    return (tuple(kerek(lap.center())), round(lap.area, 1))


def valodi_elek(alak):
    """Az alak élei a hengerpalástok varratvonalai nélkül (azok nem látható élek).

    Zárt testben minden valódi él két lap határa; a varrat csak egy laphoz tartozik.
    """
    lapok = alak.faces()
    hany_lap = {}
    for lap in lapok:
        for jel in {el_jel(el) for el in lap.edges()}:
            hany_lap[jel] = hany_lap.get(jel, 0) + 1
    kell = 2 if len(lapok) > 1 else 1          # a vázlat egyetlen lap: ott minden él marad
    ki, latott = [], set()
    for el in alak.edges():
        jel = el_jel(el)
        if jel in latott or hany_lap.get(jel, 0) < kell:
            continue
        latott.add(jel)
        ki.append(el)
    return ki


def lepes_adat(azon, nev, fuggveny, alak, elozo_elek, elozo_lapok):
    sorok, elso = inspect.getsourcelines(fuggveny)
    csucsok, indexek, lapok, uj_lapok, lap_jelek = [], [], [], [], []
    for lap in alak.faces():
        pontok, haromszogek = lap.tessellate(HALO_TURES, HALO_SZOG)
        eltolas = len(csucsok) // 3
        for p in pontok:
            csucsok.extend(kerek(p))
        for h in haromszogek:
            indexek.extend(eltolas + i for i in h)
        jel = lap_jel(lap)
        lap_jelek.append(jel)
        if jel not in elozo_lapok:
            uj_lapok.append(len(lapok))
        lapok.append(len(indexek))          # a lap utolsó indexe utáni hely
    elek_ki, uj_elek, el_jelek = [], [], []
    for el in valodi_elek(alak):
        jel = el_jel(el)
        el_jelek.append(jel)
        if jel not in elozo_elek:
            uj_elek.append(len(elek_ki))
        elek_ki.append([k for p in el_pontok(el) for k in kerek(p)])
    return {
        "id": azon, "nev": nev, "leiras": inspect.getdoc(fuggveny),
        "sorok": [elso, elso + len(sorok) - 1],
        "v": csucsok, "i": indexek, "lapok": lapok, "uj_lapok": uj_lapok,
        "elek": elek_ki, "uj_elek": uj_elek,
        # az előző lépés lapjai és élei közül azok, amelyek ebben a lépésben megszűntek
        "torolt_lapok": [n for n, j in enumerate(elozo_lapok) if j not in set(lap_jelek)],
        "torolt_elek": [n for n, j in enumerate(elozo_elek) if j not in set(el_jelek)],
        # lépésenkénti ellenőrzés: érvényes-e az alak, és mekkora
        "ervenyes": bool(alak.is_valid),
        "terfogat": round(alak.volume, 1) if alak.volume > 0 else None,
        "terulet": round(alak.area, 1),
        "haromszog": len(indexek) // 3,
    }, el_jelek, lap_jelek


# ---- rajznézetek: európai (első térnegyedes) vetítés ----------------------
NEZETEK = {
    # név: (honnan nézünk, mi van fölfelé)
    "elol": ((0, -500, MAGASSAG / 2), (0, 0, 1)),
    "felul": ((0, 0, 500), (0, 1, 0)),
    "oldal": ((-500, 0, MAGASSAG / 2), (0, 0, 1)),     # balról nézve, az elölnézettől jobbra kerül
}


def nezet_adat(test, honnan, fel):
    cel = (0, 0, honnan[2] if honnan[2] < 400 else 0)
    lathato, takart = test.project_to_viewport(honnan, fel, look_at=cel)

    def lancok(elek_):
        ki = []
        for el in elek_:
            if el.geom_type == GeomType.LINE:
                n = 1
            else:
                n = max(8, math.ceil(el.length / 0.4))
            lanc = []
            for i in range(n + 1):
                p = el.position_at(i / n)
                lanc.extend([round(p.X, 2), round(p.Y, 2)])
            ki.append(lanc)
        return ki

    return {"lathato": lancok(lathato), "takart": lancok(takart)}


def meretek():
    """A kérés méretei a nézeteken. Koordináták a nézet saját síkjában, mm-ben.

    A méretszámok a kérés számai, nem mérések; hogy a test tényleg ekkora, azt a kapuk mérik.
    """
    f, m = LAP / 2, MAGASSAG / 2
    c = OSZTOKOR_D / 2 * math.cos(math.radians(45))
    return [
        {"nezet": "elol", "tipus": "hossz", "a": [-f, -m], "b": [f, -m], "tav": -14, "szoveg": f"{LAP:g}"},
        {"nezet": "elol", "tipus": "hossz", "a": [-f, -m], "b": [-f, -m + LAP_V], "tav": -12, "szoveg": f"{LAP_V:g}"},
        {"nezet": "elol", "tipus": "hossz", "a": [f, -m], "b": [AGY_D / 2, m], "tav": 14, "szoveg": f"{MAGASSAG:g}"},
        {"nezet": "elol", "tipus": "hossz", "a": [-AGY_D / 2, m], "b": [AGY_D / 2, m], "tav": 12, "szoveg": f"Ø{AGY_D:g}"},
        {"nezet": "elol", "tipus": "mutato", "a": [-AGY_D / 2 - 1.2, -m + LAP_V + 1.2], "b": [-f + 8, -m + LAP_V + 16], "szoveg": f"R{TO_R:g}"},
        {"nezet": "felul", "tipus": "hossz", "a": [-FURAT_D / 2, 0], "b": [FURAT_D / 2, 0], "tav": 0, "szoveg": f"Ø{FURAT_D:g}"},
        {"nezet": "felul", "tipus": "mutato", "a": [c + CSAVAR_D / 2 * 0.707, c + CSAVAR_D / 2 * 0.707], "b": [f + 10, f + 8], "szoveg": f"{CSAVAR_DB}× Ø{CSAVAR_D:g}"},
        {"nezet": "felul", "tipus": "mutato", "a": [-OSZTOKOR_D / 2 * 0.5, OSZTOKOR_D / 2 * 0.866], "b": [-f - 10, f + 8], "szoveg": f"Ø{OSZTOKOR_D:g}"},
        {"nezet": "felul", "tipus": "mutato", "a": [f - SAROK_R * 0.293, -f + SAROK_R * 0.293], "b": [f + 10, -f - 8], "szoveg": f"R{SAROK_R:g}"},
        {"nezet": "oldal", "tipus": "mutato", "a": [FURAT_D / 2 + 0.5, m - 0.5], "b": [f - 6, m + 10], "szoveg": f"{LETORES:g}×45°"},
        {"nezet": "oldal", "tipus": "hossz", "a": [f, -m + LAP_V], "b": [AGY_D / 2, m], "tav": 14, "szoveg": f"{AGY_M:g}"},
    ]


def segedvonalak():
    """Az osztókör a felülnézeten: nem él, csak szerkesztővonal."""
    r = OSZTOKOR_D / 2
    kor = []
    for i in range(97):
        szog = 2 * math.pi * i / 96
        kor.extend([round(r * math.cos(szog), 2), round(r * math.sin(szog), 2)])
    return {"felul": [kor]}


# ---- futtatás -------------------------------------------------------------
def epit():
    """Végigmegy a hat műveleten; visszaadja a lépések alakjait."""
    alakok = []
    alak = None
    for azon, nev, fuggveny in MUVELETEK:
        alak = fuggveny() if alak is None else fuggveny(alak)
        alakok.append((azon, nev, fuggveny, alak))
    return alakok


def main():
    ide = Path(__file__).resolve().parent
    adat = ide.parent / "adat"
    adat.mkdir(exist_ok=True)
    naplo_fajl = adat / "naplo.json"
    naplo = json.loads(naplo_fajl.read_text(encoding="utf-8")) if naplo_fajl.exists() else []
    megjegyzes = sys.argv[1] if len(sys.argv) > 1 else ""
    bejegyzes = {
        "futas": len(naplo) + 1,
        "ido": datetime.datetime.now().astimezone().isoformat(timespec="seconds"),
        "megjegyzes": megjegyzes,
    }
    try:
        alakok = epit()
        test = alakok[-1][3]
        eredmeny = kapuk(test)
        bejegyzes["kapuk"] = [{"id": k["id"], "mert": k["mert"], "elvart": k["elvart"],
                               "megfelel": k["megfelel"]} for k in eredmeny]
        bejegyzes["megbukott"] = [k["id"] for k in eredmeny if not k["megfelel"]]
        bejegyzes["eredmeny"] = "megfelelt" if not bejegyzes["megbukott"] else "megbukott"

        lepesek, elozo_elek, elozo_lapok = [], [], []
        for azon, nev, fuggveny, alak in alakok:
            lepes, elozo_elek, elozo_lapok = lepes_adat(azon, nev, fuggveny, alak, elozo_elek, elozo_lapok)
            lepesek.append(lepes)
        ki = lambda nev, mit: (adat / nev).write_text(
            json.dumps(mit, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        ki("lepesek.json", {"egyseg": "0,01 mm", "halo_tures_mm": HALO_TURES, "lepesek": lepesek})
        ki("kapuk.json", {"futas": bejegyzes["futas"], "ido": bejegyzes["ido"], "kapuk": eredmeny})
        ki("rajz.json", {"vetites": "európai (első térnegyedes)",
                         "nezetek": {n: nezet_adat(test, *v) for n, v in NEZETEK.items()},
                         "segedvonalak": segedvonalak(),
                         "meretek": meretek()})
        for k in eredmeny:
            print("OK  " if k["megfelel"] else "HIBA", k["nev"], "| mért:", k["mert"], "| elvárt:", k["elvart"])
    except Exception as hiba:
        bejegyzes["eredmeny"] = "kivétel"
        bejegyzes["hiba"] = f"{type(hiba).__name__}: {hiba}"
        traceback.print_exc()
    naplo.append(bejegyzes)
    naplo_fajl.write_text(json.dumps(naplo, ensure_ascii=False, indent=1), encoding="utf-8")
    return 0 if bejegyzes["eredmeny"] == "megfelelt" else 1


if __name__ == "__main__":
    sys.exit(main())
