"""Everything known about each place (the storm's and its 60 comparison places). usage: features.py open|closed"""
import json, os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from multiprocessing import Pool
from lib import *
MOVES = ((0, 48), (0, -48), (38, 0), (-38, 0))                 # about 210 km east, west, south, north
AIR = ['f0_CAPE_180-0', 'f0_CIN_180-0', 'f0_PWAT_entire', 'f0_DPT_850', 'f0_TMP_700', 'f0_TMP_500', 'f0_UGRD_850', 'f0_VGRD_850', 'f0_TCDC_entire']
SFC = ['f0_DPT_2', 'f0_TMP_2']
MOD = ['f7_CAPE_180-0', 'f7_CIN_180-0', 'f7_PWAT_entire', 'f7_DPT_2', 'f7_TMP_2', 'f7_TCDC_entire']
def scale(n, v):
    v = v.astype(np.float32)
    if 'CAPE' in n: return np.sqrt(np.maximum(v, 0))/15
    if 'CIN' in n: return np.sqrt(np.maximum(-v, 0))/6
    if 'PWAT' in n: return v/8
    if 'TCDC' in n: return v/40
    return v/4                                                 # degrees and m/s
def frontdist(F, d, minute, la, lo):
    best = 999.
    for h in (15, 18, 21, 24):
        if h*60 > minute+90 or h*60 < minute-240: continue
        k = f'{d}{h:02d}' if h < 24 else shift_day(d, 1)+'00'
        for kind, pts in F.get(k, []):
            if kind == 'TROF': continue
            p = np.array(pts, float); x = (p[:, 1]-lo)*111.2*np.cos(np.radians(la)); y = (p[:, 0]-la)*111.2
            if len(p) == 1: best = min(best, np.hypot(x, y)[0]); continue
            for a in range(len(p)-1):
                vx, vy = x[a+1]-x[a], y[a+1]-y[a]; q = np.clip(-(x[a]*vx+y[a]*vy)/(vx*vx+vy*vy+1e-9), 0, 1); best = min(best, np.hypot(x[a]+q*vx, y[a]+q*vy))
    return best if any(f'{d}{h}' in F for h in (15, 18, 21)) else np.nan
def day(job):
    g, d = job; E = np.load(f'{RAW}/events_{g}.npz'); u = E['day'] == d; I, J = E['i'][u].astype(int), E['j'][u].astype(int); mi = E['minute'][u]; n = len(I); d = str(d); o = {}
    def cls(x, I, J, tag):
        if x is None: o[tag+'c'] = np.full(I.shape, -1, np.int8); o[tag+'e'] = np.zeros(I.shape, np.uint8); return
        o[tag+'c'] = x[0][I, J]; o[tag+'e'] = x[1][I, J]
    y = cached(d); cls(y, I, J, 'yes_'); cls(cached(shift_day(d, 2)), I, J, 'tom_'); cls(cached(shift_day(d, -1)), I, J, 'bef_')
    o['rain'] = np.full(I.shape, np.nan, np.float32) if y is None else y[2][I, J].astype(np.float32)
    for q, (a, b) in enumerate(MOVES): cls(y, np.clip(I+a, 0, NY-1), np.clip(J+b, 0, NX-1), f'mv{q}_')
    p = f'{RAW}/{g}/hrrr_{d}.npz'; z = np.load(p) if os.path.exists(p) else {}
    for k in AIR + SFC + MOD: o[k] = scale(k, z[k][I, J]) if k in z else np.full(I.shape, np.nan, np.float32)
    if 'f7_UGRD_10' in z:
        U, V = (nd.uniform_filter(z[k].astype(np.float32), 3) for k in ('f7_UGRD_10', 'f7_VGRD_10')); c = -(np.gradient(U, axis=1)/(5560*np.cos(np.radians(LAT)))[:, None] - np.gradient(V, axis=0)/5560); o['conv'] = c[I, J]*1e4
    else: o['conv'] = np.full(I.shape, np.nan, np.float32)
    for s, name in ((4, 'near20'), (10, 'near50')): o[name] = np.full(I.shape, np.nan, np.float32)
    for r, m in enumerate(mi):
        h = int(np.ceil(m/60-12)); R = [z[f'ref{q:02d}'] for q in (h-1, h, h+1) if f'ref{q:02d}' in z]
        if not R: continue
        w = np.s_[max(I[r].min()-30, 0):I[r].max()+31, max(J[r].min()-30, 0):J[r].max()+31]; a = (np.max([x[w] for x in R], 0) >= 35).astype(np.float32)
        for s, name in ((4, 'near20'), (10, 'near50')): o[name][r] = np.log(nd.gaussian_filter(a, s, truncate=3)[I[r]-w[0].start, J[r]-w[1].start]+.01)
    F = json.load(open(f'{RAW}/fronts.json')); o['front'] = np.array([frontdist(F, d, mi[r], LAT[I[r, 0]], LON[J[r, 0]]) for r in range(n)])
    return np.nonzero(u)[0], o
if __name__ == '__main__':
    g = sys.argv[1]; guard(g); E = np.load(f'{RAW}/events_{g}.npz'); ds = np.unique(E['day'])
    with Pool(4) as p: res = p.map(day, [(g, d) for d in ds], 4)
    o = {}; k = np.concatenate([r[0] for r in res]); inv = np.argsort(k)
    for n in res[0][1]: o[n] = np.concatenate([r[1][n] for r in res])[inv]
    I, J = E['i'].astype(int), E['j'].astype(int); H, land = static(); z = np.load(f'{RAW}/static.npz'); veg = z['f0_VGTYP_surface']
    m = nd.uniform_filter(H, 5); o['height'] = m[I, J]/300; o['relief'] = np.log(np.sqrt(np.maximum(nd.uniform_filter(H**2, 5)-m**2, 0))[I, J]+5)
    o['higher'] = (m-nd.uniform_filter(H, 21))[I, J]/100; o['coast'] = np.minimum(nd.distance_transform_edt(land)[I, J], 20)/10
    for n, c in (('forest', (1, 2, 3, 4, 5)), ('crop', (12, 14)), ('city', (13,))): o[n] = nd.uniform_filter(np.isin(veg, c).astype(np.float32), 3)[I, J]
    o['east'] = (J-J[:, :1])*4.4/100; o['north'] = -(I-I[:, :1])*KY/100
    np.savez_compressed(f'{RAW}/features_{g}.npz', **o); print(g, len(I), {n: round(float(np.mean(~np.isfinite(v))), 4) for n, v in o.items() if not np.isfinite(v).all()})
