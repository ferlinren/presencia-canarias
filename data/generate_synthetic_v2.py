"""Synthetic market data v2 for the "Presencia Canarias" demo.  Seed 42, fully reproducible.

Usage:  python3 -I generate_synthetic_v2.py <inputs_dir> <outputs_dir>
Inputs (made by extract_inputs.sh): diaria.json, muni.json, es_isla_mes.json
Outputs: mercado_wide.csv (municipio x dia x 11 markets) and origen_nacional.csv.

What it does
1. Re-allocates the four existing market columns (reino_unido, alemania, nordicos, resto_internacional)
   among the municipalities of each island, day by day, with IPF (iterative proportional fitting).
   Two margins are preserved EXACTLY (integers):
     - turistas_internacionales of every municipality and day
     - the island-day total of every one of the four columns
   so every island-level figure, pressure, weight-local, YoY by island... stays identical.
   Reason: the original generator shared markets per island, so every "normal" municipality of an
   island had the same mix and the share map had nothing to say.
2. Splits the new resto_internacional into 8 markets (Francia, Paises Bajos, Italia, Irlanda,
   Belgica, Polonia, Resto de Europa, Resto del mundo), largest-remainder rounding, so they add up exactly.
3. Builds the origin of the Peninsula/Balearic visitors by province (island x month x 50 provinces).
"""
import csv, datetime as dt, json, sys
import numpy as np

SEED = 42
inp, out = sys.argv[1], sys.argv[2]
rng = np.random.default_rng(SEED)

# ---------------------------------------------------------------- load
muni = json.load(open(f'{inp}/muni.json'))['rows']
rows = json.load(open(f'{inp}/diaria.json'))['rows']
es_rows = json.load(open(f'{inp}/es_isla_mes.json'))['rows']

D0 = dt.date(2024, 11, 1)
NDAYS = 730
DATES = [D0 + dt.timedelta(days=i) for i in range(NDAYS)]
MIDX = {m['cod_ine']: i for i, m in enumerate(muni)}
M = len(muni)
# persistent per-municipality idiosyncrasy, so that no two municipalities of an island have the exact same mix
_rm = np.random.default_rng(SEED + 2)
MU = np.clip(np.exp(_rm.normal(0, 0.15, (M, 3))), 0.85, 1.2)     # uk, de, nd (capped: no tiny municipality should top a ranking by luck)
MU2 = np.clip(np.exp(_rm.normal(0, 0.12, (M, 8))), 0.85, 1.2)    # the 8 split markets
V = {k: np.zeros((M, NDAYS), dtype=np.int64) for k in ('ti', 'uk', 'de', 'nd', 'ri', 'es', 'ca', 'tt')}
for r in rows:
    i = MIDX[r['cod_ine']]
    d = (dt.date.fromisoformat(r['fecha']) - D0).days
    for k in V:
        V[k][i, d] = r[k]
assert (V['ti'] == V['uk'] + V['de'] + V['nd'] + V['ri']).all(), 'input does not add up'

# ---------------------------------------------------------------- affinities (uk, de, nd)
TF_SUR = {'Adeje', 'Arona', 'Granadilla de Abona', 'San Miguel de Abona', 'Guía de Isora', 'Santiago del Teide'}
AFF = {
    'uk': {'Adeje': 2.0, 'Arona': 1.9, 'Santiago del Teide': 1.6, 'Guía de Isora': 1.3, 'Puerto de la Cruz': 1.3,
           'Granadilla de Abona': 1.4, 'San Miguel de Abona': 1.4, 'Tías': 2.2, 'Yaiza': 2.0, 'Teguise': 1.9,
           'San Bartolomé': 1.5, 'Arrecife': 1.2, 'Antigua': 1.2, 'La Oliva': 1.0, 'Pájara': 0.8,
           'San Bartolomé de Tirajana': 1.4, 'Mogán': 1.2},
    'de': {'Pájara': 3.0, 'La Oliva': 2.2, 'Antigua': 1.4, 'Tuineje': 1.2, 'San Bartolomé de Tirajana': 1.6,
           'Mogán': 1.1, 'Puerto de la Cruz': 2.2, 'Los Realejos': 1.5, 'La Orotava': 1.5, 'Adeje': 0.7, 'Arona': 0.7,
           'Valle Gran Rey': 2.2, 'Tías': 0.6, 'Teguise': 0.7, 'Yaiza': 0.6},
    'nd': {'Mogán': 3.5, 'San Bartolomé de Tirajana': 3.2, 'Adeje': 1.7, 'Arona': 1.5, 'La Oliva': 0.8, 'Pájara': 0.9,
           'Yaiza': 0.7, 'Teguise': 0.8, 'Puerto de la Cruz': 0.5, 'Santiago del Teide': 0.9, 'Guía de Isora': 0.7},
}
ISLA_DE = {'La Palma': 1.8, 'La Gomera': 1.8, 'El Hierro': 1.8}   # Germans prefer the green islands


def aff(i, k):
    m = muni[i]
    a = AFF[k].get(m['municipio'], 1.0)
    if k == 'de' and m['municipio'] not in AFF['de']:
        a *= ISLA_DE.get(m['isla'], 1.0)
    if m['perfil'] == 'Residencial':
        a = 1 + (a - 1) * 0.5                 # residential municipalities: flatter
    return a * MU[i, {'uk': 0, 'de': 1, 'nd': 2}[k]]


# ---------------------------------------------------------------- IPF
def ipf(A, R, C, iters=400):
    X = A.copy()
    for _ in range(iters):
        rs = X.sum(2)
        X *= np.divide(R, rs, out=np.zeros_like(rs), where=rs > 0)[:, :, None]
        cs = X.sum(1)
        X *= np.divide(C, cs, out=np.zeros_like(cs), where=cs > 0)[:, None, :]
    rs = X.sum(2)
    X *= np.divide(R, rs, out=np.zeros_like(rs), where=rs > 0)[:, :, None]
    return X


def lr_round(X, tot):
    """Largest-remainder rounding along the last axis so that each row adds up to tot."""
    f = np.floor(X + 1e-9).astype(np.int64)
    rem = tot - f.sum(-1)
    order = np.argsort(-(X - f), axis=-1, kind='stable')
    rank = np.argsort(order, axis=-1)
    return f + (rank < rem[..., None])


def fix_columns(Xi, Xc, C):
    """Move single units between markets inside the same municipality-day until column totals are exact."""
    diff = Xi.sum(1) - C
    moves = 0
    for d in np.nonzero(np.abs(diff).sum(1))[0]:
        dd = diff[d].copy()
        while dd.any():
            p, q = int(np.argmax(dd)), int(np.argmin(dd))
            ok = Xi[d, :, p] > 0
            score = (Xi[d, :, p] - Xc[d, :, p]) + (Xc[d, :, q] - Xi[d, :, q])
            score = np.where(ok, score, -1e18)
            i = int(np.argmax(score))
            Xi[d, i, p] -= 1; Xi[d, i, q] += 1
            dd[p] -= 1; dd[q] += 1; moves += 1
    return moves


# ---------------------------------------------------------------- split of resto_internacional
SPLIT = ['francia', 'paises_bajos', 'italia', 'irlanda', 'belgica', 'polonia', 'resto_europa', 'resto_mundo']
BASE = np.array([14, 10, 10, 6, 6, 6, 33, 15], dtype=float)
MONTH = np.array([d.month for d in DATES])
SS = np.array([(dt.date(2025, 4, 13) <= d <= dt.date(2025, 4, 20)) or (dt.date(2026, 3, 29) <= d <= dt.date(2026, 4, 5))
               for d in DATES])
TREND = np.exp(0.1655 * np.arange(NDAYS) / 365.0)     # +18 % year 2 vs year 1 for Poland
WINTER = np.isin(MONTH, [11, 12, 1, 2, 3])
SUMMER = np.isin(MONTH, [5, 6, 7, 8, 9])


def seasonal():
    S = np.ones((NDAYS, 8))
    S[:, 0] = np.select([MONTH == 8, np.isin(MONTH, [2, 4]), MONTH == 7], [1.9, 1.4, 1.25], 1.0)           # francia
    S[:, 1] = np.where(WINTER, 1.7, np.where(SUMMER, 0.45, np.where(MONTH == 10, 0.8, 1.0)))              # paises bajos
    S[:, 2] = np.select([MONTH == 8, MONTH == 7, MONTH == 9, MONTH == 12], [5.0, 1.6, 1.3, 1.2], 1.0)       # italia
    S[:, 3] = np.select([MONTH == 10, np.isin(MONTH, [2, 12])], [1.7, 1.1], 1.0) * np.where(SS, 1.9, 1.0)   # irlanda
    S[:, 4] = np.where(WINTER, 1.6, np.where(SUMMER, 0.5, np.where(MONTH == 10, 0.85, 1.0)))              # belgica
    S[:, 5] = np.where(WINTER, 1.4, np.where(SUMMER, 0.7, 1.0)) * TREND                                   # polonia
    return S


def split_aff(i):
    m, isla, n = muni[i], muni[i]['isla'], muni[i]['municipio']
    B = np.ones(8)
    B[0] = {'Lanzarote': 1.6, 'Fuerteventura': 1.5, 'Gran Canaria': 0.9}.get(isla, 1.0)                    # francia
    B[2] = 3.0 if n == 'La Oliva' else 1.3 if isla == 'Fuerteventura' else 2.2 if n in TF_SUR else 0.8 if isla in ('Tenerife', 'Gran Canaria') else 1.0
    B[3] = {'Tías': 4.0, 'San Bartolomé': 3.5, 'Teguise': 3.5, 'Yaiza': 2.0, 'Arrecife': 1.5, 'Haría': 1.2, 'Tinajo': 1.2}.get(n, 0.5)
    nl = (2.0 if n == 'San Bartolomé de Tirajana' else 1.8 if n == 'Mogán' else 1.0) if isla == 'Gran Canaria' else \
         (1.6 if n in TF_SUR else 0.8) if isla == 'Tenerife' else 0.6
    B[1] = nl
    B[4] = nl * (0.9 if isla == 'Gran Canaria' else 1.0) if isla in ('Gran Canaria', 'Tenerife') else 0.6
    B[5] = {'Adeje': 2.2, 'Arona': 2.2, 'San Bartolomé de Tirajana': 2.0, 'Mogán': 1.5, 'Granadilla de Abona': 1.2,
            'San Miguel de Abona': 1.2, 'Guía de Isora': 1.2, 'Santiago del Teide': 1.2}.get(n, 0.6)
    if m['perfil'] in ('Residencial', 'Turismo rural y naturaleza'):
        B = 1 + (B - 1) * 0.3                                    # uniform, no dominant market
    return B * MU2[i]


# ---------------------------------------------------------------- run, island by island
W = {k: np.zeros((M, NDAYS), dtype=np.int64) for k in ['uk', 'de', 'nd'] + SPLIT}
S_ALL = seasonal()
tot_moves = 0
for isla in sorted({m['isla'] for m in muni}):
    idx = [i for i, m in enumerate(muni) if m['isla'] == isla]
    n = len(idx)
    cols = np.stack([V['uk'][idx], V['de'][idx], V['nd'][idx], V['ri'][idx]], axis=-1).transpose(1, 0, 2)  # (D,n,4)
    R = V['ti'][idx].T.astype(float)                       # (D,n)
    C = cols.sum(1).astype(float)                          # (D,4)
    a = np.array([[aff(i, 'uk'), aff(i, 'de'), aff(i, 'nd'), 1.0] for i in idx])        # (n,4)
    A = a[None] * (1 + rng.uniform(-0.05, 0.05, (NDAYS, n, 4)))
    X = ipf(A, R, C)
    Xi = lr_round(X, V['ti'][idx].T)
    tot_moves += fix_columns(Xi, X, C.astype(np.int64))
    assert (Xi.sum(2) == V['ti'][idx].T).all() and (Xi.sum(1) == C.astype(np.int64)).all()
    assert (Xi >= 0).all()
    # split of the new resto_internacional
    seas = np.ones((NDAYS, n, 8)) * S_ALL[:, None, :]
    for j, i in enumerate(idx):
        if muni[i]['perfil'] in ('Residencial', 'Turismo rural y naturaleza'):
            seas[:, j, :] = 1 + (S_ALL - 1) * 0.5
    Wt = BASE[None, None, :] * np.stack([split_aff(i) for i in idx])[None] * seas * (1 + rng.uniform(-0.05, 0.05, (NDAYS, n, 8)))
    share = Wt / Wt.sum(2, keepdims=True)
    ri = Xi[:, :, 3]
    sp = lr_round(share * ri[:, :, None], ri)
    for j, i in enumerate(idx):
        W['uk'][i], W['de'][i], W['nd'][i] = Xi[:, j, 0], Xi[:, j, 1], Xi[:, j, 2]
        for k, name in enumerate(SPLIT):
            W[name][i] = sp[:, j, k]
print(f'IPF done, {tot_moves} unit moves to make island totals exact')

# ---------------------------------------------------------------- checks + output
newri = sum(W[k] for k in SPLIT)
assert (W['uk'] + W['de'] + W['nd'] + newri == V['ti']).all()
isl = np.array([m['isla'] for m in muni])
for isla in set(isl):
    s = isl == isla
    for a, b in (('uk', V['uk']), ('de', V['de']), ('nd', V['nd'])):
        assert (W[a][s].sum(0) == b[s].sum(0)).all()
    assert (newri[s].sum(0) == V['ri'][s].sum(0)).all()
print('checks OK: rows and island-day totals preserved exactly')

MK = ['uk', 'de', 'nd'] + SPLIT
with open(f'{out}/mercado_wide.csv', 'w', newline='') as f:
    w = csv.writer(f)
    w.writerow(['cod_ine', 'fecha', 'reino_unido', 'alemania', 'nordicos'] + SPLIT)
    for i, m in enumerate(muni):
        for d in range(NDAYS):
            w.writerow([m['cod_ine'], DATES[d].isoformat()] + [int(W[k][i, d]) for k in MK])

# ---------------------------------------------------------------- national origin by province
PROV = [  # (provincia, comunidad autonoma, base weight)
    ('Madrid', 'Comunidad de Madrid', 100), ('Barcelona', 'Cataluña', 52), ('Sevilla', 'Andalucía', 30),
    ('Málaga', 'Andalucía', 27), ('Valencia/València', 'Comunitat Valenciana', 26), ('Cádiz', 'Andalucía', 20),
    ('Bizkaia', 'País Vasco', 19), ('A Coruña', 'Galicia', 17), ('Alicante/Alacant', 'Comunitat Valenciana', 14),
    ('Asturias', 'Principado de Asturias', 14), ('Murcia', 'Región de Murcia', 12), ('Zaragoza', 'Aragón', 11),
    ('Pontevedra', 'Galicia', 10), ('Valladolid', 'Castilla y León', 8), ('Gipuzkoa', 'País Vasco', 8),
    ('Cantabria', 'Cantabria', 8), ('Navarra', 'Comunidad Foral de Navarra', 7), ('Toledo', 'Castilla-La Mancha', 6),
    ('Granada', 'Andalucía', 6), ('Illes Balears', 'Illes Balears', 6), ('Córdoba', 'Andalucía', 5),
    ('Girona', 'Cataluña', 5), ('Tarragona', 'Cataluña', 5), ('León', 'Castilla y León', 5),
    ('Badajoz', 'Extremadura', 5), ('Araba/Álava', 'País Vasco', 5), ('Ciudad Real', 'Castilla-La Mancha', 4),
    ('Albacete', 'Castilla-La Mancha', 4), ('Burgos', 'Castilla y León', 4), ('Salamanca', 'Castilla y León', 4),
    ('Almería', 'Andalucía', 4), ('Huelva', 'Andalucía', 4), ('Castellón/Castelló', 'Comunitat Valenciana', 4),
    ('La Rioja', 'La Rioja', 4), ('Cáceres', 'Extremadura', 3), ('Jaén', 'Andalucía', 3), ('Lleida', 'Cataluña', 3),
    ('Lugo', 'Galicia', 3), ('Ourense', 'Galicia', 3), ('Guadalajara', 'Castilla-La Mancha', 3),
    ('Cuenca', 'Castilla-La Mancha', 2), ('Segovia', 'Castilla y León', 2), ('Zamora', 'Castilla y León', 2),
    ('Palencia', 'Castilla y León', 2), ('Ávila', 'Castilla y León', 2), ('Huesca', 'Aragón', 2),
    ('Teruel', 'Aragón', 1.5), ('Soria', 'Castilla y León', 1), ('Ceuta', 'Ceuta', 0.8), ('Melilla', 'Melilla', 0.6)]
assert len(PROV) == 50
rng2 = np.random.default_rng(SEED + 1)
ISLAS = sorted({m['isla'] for m in muni})
ifac = {(i, p[0]): rng2.uniform(0.9, 1.1) for i in ISLAS for p in PROV}


def pmod(p, cc, d):
    f = 1.0
    if d.month == 8: f *= 1.2 if cc == 'Andalucía' else 1.05
    if d.month == 12: f *= 1.45 if p == 'Madrid' else 1.15
    if (d.year, d.month) in ((2025, 4), (2026, 3), (2026, 4)): f *= 1.2 if (p == 'Madrid' or cc == 'País Vasco') else 1.05
    if d.month == 7 and cc in ('Andalucía', 'Comunidad de Madrid'): f *= 1.1
    return f


with open(f'{out}/origen_nacional.csv', 'w', newline='') as f:
    w = csv.writer(f)
    w.writerow(['isla', 'mes', 'provincia', 'comunidad_autonoma', 'turistas_medios'])
    for r in es_rows:
        mes = dt.date.fromisoformat(r['mes'])
        wt = np.array([p[2] * ifac[(r['isla'], p[0])] * pmod(p[0], p[1], mes) for p in PROV])
        tenths = int(round(r['es'] * 10))
        raw = wt / wt.sum() * tenths
        q = lr_round(raw[None, :], np.array([tenths]))[0]
        for p, v in zip(PROV, q):
            w.writerow([r['isla'], r['mes'], p[0], p[1], f'{v / 10:.1f}'])
print('written mercado_wide.csv and origen_nacional.csv')
