"""Download and shrink. Usage: fetch.py OUTDIR open|closed|rain  [nworkers<=4]
Raw files are never kept; each day becomes one .npz on a 0.05 degree grid (lat 50..25, lon -115..-67)."""
import datetime as dt, gzip, os, re, struct, sys, time
from multiprocessing import Pool
import numpy as np, requests, imagecodecs, eccodes as ec
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from days import build
M='https://noaa-mrms-pds.s3.amazonaws.com'; H='https://noaa-hrrr-bdp-pds.s3.amazonaws.com'
NY, NX = 500, 960
S = None
def get(url, headers=None):
    global S
    if S is None: S = requests.Session()
    for k in range(4):
        try:
            r = S.get(url, headers=headers, timeout=60)
            if r.status_code in (200, 206): return r.content
            if r.status_code == 404: return None
        except requests.RequestException: pass
        time.sleep(2**k)
    return None
def png_grid(b):
    """MRMS grib2 (one PNG field) -> values, rows from north, cut to the domain."""
    p = 16; R = E = D = 0; png = None
    while b[p:p+4] != b'7777':
        n, s = struct.unpack('>IB', b[p:p+5])
        if s == 5:
            assert struct.unpack('>H', b[p+9:p+11])[0] == 41, 'not PNG'
            R = struct.unpack('>f', b[p+11:p+15])[0]
            sg = lambda x: -(x & 0x7fff) if x & 0x8000 else x
            E = sg(struct.unpack('>H', b[p+15:p+17])[0]); D = sg(struct.unpack('>H', b[p+17:p+19])[0])
        if s == 7: png = b[p+5:p+n]
        p += n
    a = imagecodecs.png_decode(png)
    if a.ndim == 3:                       # 24 or 32 bit values stored as colors
        v = np.zeros(a.shape[:2], np.uint32)
        for c in range(a.shape[2]): v = (v << 8) | a[..., c]
        a = v
    assert a.shape == (3500, 7000)
    return (R + a[500:3000, 1500:6300].astype(np.float32) * 2.0**E) / 10.0**D
def blocks(a): return a.reshape(NY, 5, NX, 5)
def top(a):
    """largest value of each 5x5 block"""
    r = a[0::5].copy()
    for i in range(1, 5): np.maximum(r, a[i::5], out=r)
    q = r[:, 0::5].copy()
    for i in range(1, 5): np.maximum(q, r[:, i::5], out=q)
    return q
def keys(prefix):
    x = get(f'{M}/?list-type=2&prefix={prefix}')
    return re.findall(r'<Key>([^<]+)</Key>', x.decode()) if x else []
def radar(day):
    d0 = dt.datetime.strptime(day, '%Y%m%d')
    want = [d0 + dt.timedelta(minutes=m) for m in list(range(12*60, 16*60, 30)) + list(range(16*60, 26*60+1, 10))]
    P = 'CONUS/Reflectivity_-10C_00.50/'
    ks = keys(P + day + '/') + keys(P + (d0 + dt.timedelta(1)).strftime('%Y%m%d') + '/MRMS_Reflectivity_-10C_00.50_' + (d0 + dt.timedelta(1)).strftime('%Y%m%d') + '-0')
    ts = [(dt.datetime.strptime(re.search(r'(\d{8}-\d{6})', k.split('/')[-1]).group(1), '%Y%m%d-%H%M%S'), k) for k in ks]
    mx = np.zeros((len(want), NY, NX), np.uint8); ct = np.zeros((len(want), NY, NX), np.uint8); ok = np.zeros(len(want), bool); miss = np.zeros((NY, NX), np.uint8)
    for i, w in enumerate(want):
        if not ts: break
        t, k = min(ts, key=lambda q: abs((q[0]-w).total_seconds()))
        if abs((t-w).total_seconds()) > 240: continue
        b = get(f'{M}/{k}')
        if b is None: continue
        try: a = png_grid(gzip.decompress(b))
        except Exception as e: print(day, k, repr(e), flush=True); continue
        y, x = np.nonzero(a >= 35); mx[i] = np.clip(top(a), 0, 80); ct[i] = np.bincount((y//5)*NX + x//5, minlength=NY*NX).reshape(NY, NX); ok[i] = True
        if i % 12 == 0: miss = np.maximum(miss, top(a) < -900)
    return dict(mx=mx, ct=ct, ok=ok, miss=miss, minutes=np.array([(w-d0).total_seconds()/60 for w in want]))
def rain(day):
    o = {}
    for n, p in (('r24', 'MultiSensor_QPE_24H_Pass2_00.00'), ('r06', 'MultiSensor_QPE_06H_Pass2_00.00')):
        b = get(f'{M}/CONUS/{p}/{day}/MRMS_{p}_{day}-120000.grib2.gz')
        if b is None: continue
        try: a = png_grid(gzip.decompress(b))
        except Exception as e: print(day, p, repr(e), flush=True); continue
        a = np.where(a < 0, np.nan, a)
        with np.errstate(all='ignore'): o[n] = np.nanmean(blocks(a), (1, 3)).astype(np.float16)
    return o
MAP = None
def hmap(h):
    """nearest HRRR point of each 0.05 degree cell (Lambert conformal, sphere)"""
    global MAP
    if MAP is None:
        lat = np.arange(NY)*-.05 + 49.975; lon = np.arange(NX)*.05 - 114.975
        r = 6371229.; p0 = np.radians(38.5); n = np.sin(p0); F = np.cos(p0)*np.tan(np.pi/4+p0/2)**n/n
        rho = lambda p: r*F/np.tan(np.pi/4+p/2)**n
        def xy(la, lo): q = rho(np.radians(la)); th = n*np.radians(lo+97.5); return q*np.sin(th), rho(p0)-q*np.cos(th)
        x0, y0 = xy(21.138123, -122.719528)
        x, y = xy(lat[:, None], lon[None, :])
        MAP = np.clip(np.rint((y-y0)/3000), 0, 1058).astype(int), np.clip(np.rint((x-x0)/3000), 0, 1798).astype(int)
    return MAP
F0 = ['CAPE:180-0 mb above ground', 'CIN:180-0 mb above ground', 'PWAT:entire', 'DPT:2 m above', 'TMP:2 m above', 'DPT:850 mb', 'TMP:700 mb', 'TMP:500 mb', 'UGRD:850 mb', 'VGRD:850 mb', 'TCDC:entire', 'MSTAV:0 m']
F7 = ['CAPE:180-0 mb above ground', 'CIN:180-0 mb above ground', 'PWAT:entire', 'DPT:2 m above', 'TMP:2 m above', 'UGRD:10 m above', 'VGRD:10 m above', 'TCDC:entire']
def hrrr(day, static=False):
    o = {}
    for fh in [0, 7] + [h for h in range(4, 15) if h != 7]:
        u = f'{H}/hrrr.{day}/conus/hrrr.t12z.wrfsfcf{fh:02d}.grib2'
        ix = get(u + '.idx')
        if ix is None: continue
        L = [l.split(':') for l in ix.decode().strip().split('\n')]
        st = [int(l[1]) for l in L] + [None]
        want = {0: F0, 7: F7}.get(fh, []) + ([f'REFD:263 K level:{fh-1}-{fh} hour max'] if fh else []) + (['HGT:surface', 'LAND:surface', 'VGTYP:surface'] if static and fh == 0 else [])
        for w in want:
            j = next((j for j, l in enumerate(L) if ':'.join(l[3:6]).startswith(w)), None)
            if j is None: continue
            b = get(u, {'Range': f'bytes={st[j]}-{st[j+1]-1 if st[j+1] else ""}'})
            if b is None: continue
            h = ec.codes_new_from_message(b); v = ec.codes_get_values(h).reshape(1059, 1799); ec.codes_release(h)
            if w.startswith('REFD'):        # largest of the 3x3 points around, so small storms aren't lost
                q = np.pad(v, 1, constant_values=-20); v = np.max([q[1+a:1060+a, 1+c:1800+c] for a in (-1, 0, 1) for c in (-1, 0, 1)], 0)
                o[f'ref{fh:02d}'] = np.clip(v[hmap(0)], 0, 80).astype(np.uint8)
            else: o[f'f{fh}_' + w.split(':')[0] + '_' + w.split(':')[1].split(' ')[0]] = v[hmap(0)].astype(np.float32 if 'HGT' in w else np.float16)
    return o
def one(job):
    day, kind, out = job; f = f'{out}/{kind}_{day}.npz'
    if os.path.exists(f): return
    t = time.time(); o = {'radar': radar, 'rain': rain, 'hrrr': hrrr}[kind](day)
    if o:
        np.savez_compressed(f + '.tmp.npz', **o); os.rename(f + '.tmp.npz', f)
    print(day, kind, len(o), round(time.time()-t, 1), flush=True)
if __name__ == '__main__':
    from lib import guard; out, what = sys.argv[1:3]; guard(what); n = min(4, int(sys.argv[3]) if len(sys.argv) > 3 else 4); os.makedirs(out, exist_ok=True)
    rows = build(); jobs = []
    if what == 'rain':
        for y in range(2021, 2027):
            jobs += [((dt.date(y, 4, 27) + dt.timedelta(i)).strftime('%Y%m%d'), 'rain', out) for i in range(163)]
    else:
        ds = [r[0] for r in rows if r[2] == what]; ds.sort(key=lambda d: hash((int(d) * 2654435761) % 2**32))
        if len(sys.argv) > 4: ds = ds[:int(sys.argv[4])]
        jobs = [(d, k, out) for d in ds for k in ('radar', 'hrrr')]
    with Pool(n) as p: list(p.imap_unordered(one, jobs))
