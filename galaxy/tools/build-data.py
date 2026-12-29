#!/usr/bin/env python3
"""Turns public star and planet catalogues into js/data-planets.js and js/data-stars.js.

  python3 tools/build-data.py stars   hygdata_v41.csv
  python3 tools/build-data.py planets nasa.csv      (NASA Exoplanet Archive, see README)
  python3 tools/build-data.py planets oec.txt       (Open Exoplanet Catalogue)

The planets file may be in either format; the script tells them apart by the header.
"""
import base64, csv, json, os, re, struct, sys, time

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'js')
METHODS = ['Transit', 'Radial velocity', 'Microlensing', 'Direct imaging', 'Timing', 'Astrometry', 'Other']
OEC_METHOD = {'transit': 0, 'RV': 1, 'microlensing': 2, 'imaging': 3, 'timing': 4, 'astrometry': 5}
JUP_R, JUP_M = 11.209, 317.83  # Jupiter in Earths


def num(v, digits=4):
    """A number rounded to a few significant digits, or None."""
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    f = float(f'{f:.{digits}g}')
    return int(f) if f == int(f) and abs(f) < 1e9 else f


def times(v, k):
    n = num(v, 9)
    return None if n is None else num(n * k)


def from_nasa(rows):
    def method(m):
        m = m.lower()
        for key, i in (('transit timing', 4), ('transit', 0), ('radial', 1), ('microlens', 2), ('imaging', 3), ('timing', 4), ('astrometry', 5)):
            if key in m:
                return i
        return 6
    for r in rows:
        yield dict(host=r['hostname'], name=r['pl_name'], ra=float(r['ra']), dec=float(r['dec']), dist=num(r['sy_dist'], 5),
                   teff=num(r['st_teff']), srad=num(r['st_rad']), smass=num(r['st_mass']), two=int(r['cb_flag'] or 0),
                   period=num(r['pl_orbper'], 6), a=num(r['pl_orbsmax']), e=num(r['pl_orbeccen'], 3), radius=num(r['pl_rade']),
                   mass=num(r['pl_bmasse']), teq=num(r['pl_eqt']), method=method(r['discoverymethod']), year=num(r['disc_year']))


def from_oec(rows):
    def angle(s, scale):
        a, b, c = (s.split() + ['0', '0'])[:3]
        sign = -1 if a.startswith('-') else 1
        return sign * (abs(float(a)) + float(b) / 60 + float(c) / 3600) * scale
    for r in rows:
        if not r['list'].startswith('Confirmed') or not r['system_rightascension']:
            continue
        host = re.sub(r'\s+[a-z]$', '', r['name'])
        yield dict(host=host, name=r['name'], ra=angle(r['system_rightascension'], 15), dec=angle(r['system_declination'], 1),
                   dist=num(r['system_distance'], 5), teff=num(r['hoststar_temperature']), srad=num(r['hoststar_radius']),
                   smass=num(r['hoststar_mass']), two=int(r['binaryflag'] == '1'), period=num(r['period'], 6),
                   a=num(r['semimajoraxis']), e=num(r['eccentricity'], 3), radius=times(r['radius'], JUP_R),
                   mass=times(r['mass'], JUP_M), teq=num(r['temperature']), method=OEC_METHOD.get(r['discoverymethod'], 6),
                   year=num(r['discoveryyear']))


# The Open Exoplanet Catalogue lists no star facts for pairs of stars. These are for the
# best known pair (Doyle et al. 2011; distance from Gaia).
PAIRS = {'Kepler-16 (AB)': dict(dist=75.3, teff=4450, srad=0.65, smass=0.69)}


def planets(path):
    with open(path, newline='', encoding='utf-8') as f:
        rows = list(csv.DictReader(line for line in f if not line.startswith('#')))
    nasa = 'pl_name' in rows[0]
    systems, count, skipped = {}, 0, 0
    for p in (from_nasa if nasa else from_oec)(rows):
        if not nasa:
            p.update(PAIRS.get(p['host'], {}))
        if not p['dist']:
            skipped += 1  # without a distance it can't be placed on the map
            continue
        s = systems.setdefault(p['host'], [p['host'], round(p['ra'], 4), round(p['dec'], 4), p['dist'], p['teff'], p['srad'], p['smass'], p['two'], []])
        for i, k in ((4, 'teff'), (5, 'srad'), (6, 'smass')):
            s[i] = s[i] if s[i] is not None else p[k]
        s[8].append([p['name'], p['period'], p['a'], p['e'], p['radius'], p['mass'], p['teq'], p['method'], p['year']])
        count += 1
    for s in systems.values():
        s[8].sort(key=lambda p: (p[2] or 0, p[1] or 0))
    data = dict(source='NASA Exoplanet Archive, ' + time.strftime('%B %Y') if nasa else 'Open Exoplanet Catalogue', planets=count, methods=METHODS,
                systems=sorted(systems.values(), key=lambda s: s[3]))
    body = json.dumps(data, separators=(',', ':'), ensure_ascii=False).replace('],["', '],\n["')
    with open(os.path.join(OUT, 'data-planets.js'), 'w', encoding='utf-8') as f:
        f.write('// Made by tools/build-data.py. systems: [star, ra, dec, distance pc, temperature K, radius, mass (Suns), two stars?,\n'
                '//   [[planet, year length days, orbit AU, eccentricity, radius, mass (Earths), temperature K, method, year found], ...]]\n'
                f'(typeof module === "undefined" ? window : module.exports).PLANET_DATA = {body};\n')
    print(f'{count} planets around {len(systems)} stars ({skipped} left out, distance unknown)')


def stars(path):
    keep, names = [], []
    with open(path, newline='', encoding='utf-8') as f:
        for r in csv.DictReader(f):
            d, mag = float(r['dist']), float(r['mag'])
            if r['proper'] == 'Sol' or d <= 0 or d >= 2500:
                continue
            if mag <= 7 or d < 20 or r['proper']:
                keep.append((d, r))
    keep.sort(key=lambda t: t[0])
    raw = bytearray()
    for i, (d, r) in enumerate(keep):
        ci = float(r['ci'] or 0.7)
        # x, y, z in parsecs (equatorial), absolute magnitude, colour index
        raw += struct.pack('<3fbb', float(r['x']), float(r['y']), float(r['z']),
                           max(-127, min(127, round(float(r['absmag']) * 6))), max(-50, min(127, round(ci * 40))))
        if r['proper']:
            names.append([i, r['proper'], r['spect'], num(r['mag'], 3), num(r['lum'])])
    with open(os.path.join(OUT, 'data-stars.js'), 'w', encoding='utf-8') as f:
        f.write('// Made by tools/build-data.py from the HYG database (astronexus, CC BY-SA 4.0).\n'
                '// packed: per star, float32 x, y, z (parsecs, equatorial), int8 absolute magnitude * 6, int8 B-V colour * 40\n'
                f'(typeof module === "undefined" ? window : module.exports).STAR_DATA = {{ count: {len(keep)},\n'
                f'names: {json.dumps(names, separators=(",", ":"), ensure_ascii=False)},\n'
                f'packed: "{base64.b64encode(raw).decode()}" }};\n')
    print(f'{len(keep)} stars, {len(names)} with names')


if len(sys.argv) != 3 or sys.argv[1] not in ('planets', 'stars'):
    sys.exit(__doc__)
{'planets': planets, 'stars': stars}[sys.argv[1]](sys.argv[2])
