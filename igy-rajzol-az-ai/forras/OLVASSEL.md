# A csapágyház forrása

A `csapagyhaz.py` egyetlen mondatból építi fel a peremes csapágyházat, kapukkal ellenőrzi, és kimenti az oldal adatait az `../adat/` mappába. A programot AI-ügynök írta: a hat műveletet és a kapukat a kérésből, a kimentést, a rajznézeteket és a naplót a bemutató oldalhoz, külön utasításra. A futások naplója az `../adat/naplo.json`.

## Futtatás

Python 3.10 vagy újabb kell hozzá, és a build123d könyvtár (a közzétett adat a 0.14.0-s verzióval készült).

```sh
python -m venv cad
cad/Scripts/python -m pip install build123d==0.14.0   # Linuxon, macOS-en: cad/bin/python
cad/Scripts/python csapagyhaz.py "megjegyzés a naplóba"
```

A szkript kiírja a kapuk eredményét, és 0-val tér vissza, ha mind megfelelt.

## Kimenet

- `lepesek.json`: lépésenként a háromszögháló, a valódi élek vonalláncai, az új élek és lapok jelölése, a művelet sorai a szkriptben. Koordináták 0,01 mm-es egész egységben.
- `kapuk.json`: kapunként mért és elvárt érték, tűrés, eredmény.
- `rajz.json`: elöl-, felül- és oldalnézet európai vetítésben, látható és takart élek külön, a kérés méreteivel.
- `naplo.json`: minden futtatás; a szkript maga fűzi hozzá, a hibával végződőt is.

Licenc: CC BY-NC-SA 4.0, © 2026 Csaplár Dániel.
