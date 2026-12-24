"""The numbers. usage: analyze.py open|closed [section ...]"""
import json, math, os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *; from features import AIR, SFC, MOD
from sklearn.neighbors import BallTree
G = sys.argv[1]; guard(G); guard(G, len([f for f in os.listdir(f'{RAW}/closed') if f.startswith('radar_') and f.endswith('.npz')]) if G == 'closed' and os.path.isdir(f'{RAW}/closed') else 0)
def load(g):
    E = dict(np.load(f'{RAW}/events_{g}.npz')); F = dict(np.load(f'{RAW}/features_{g}.npz')); E['la'], E['lo'] = LAT[E['i']], LON[E['j']]; return E, F
E, F = load(G)
if os.environ.get('FS_SHUFFLE'):                                  # a test of the machinery: a random place plays the storm
    k = np.random.default_rng(int(os.environ['FS_SHUFFLE'])).integers(1, 61, len(E['day'])); r = np.arange(len(k))
    for A in (E, F):
        for n, v in A.items():
            if v.ndim == 2: v[r, 0] = v[r, k]
    for n in ('i', 'j', 'la', 'lo'): E[n] = E[n].copy()
O = load('open')[0] if G == 'closed' else E                 # 'openrand': fake storms at random places (events.py with FS_RANDOM)
def climate():
    """how often first storms form there on OTHER days: storms against comparison places of the open days, other blocks only, within about 40 km"""
    pt = lambda a, b: np.radians(np.c_[a.ravel(), b.ravel()]); Q = pt(E['la'], E['lo']); N = E['la'].shape; out = []
    n1 = np.zeros(N[0]*N[1]); n0 = n1.copy(); S = pt(O['la'][:, :1], O['lo'][:, :1]); C = pt(O['la'][:, 1:9], O['lo'][:, 1:9]); cb = np.repeat(O['block'], 8); qb = np.repeat(E['block'], N[1])
    for P, B, tgt in ((S, O['block'], n1), (C, cb, n0)):
        T = BallTree(P, metric='haversine'); tgt += T.query_radius(Q, 40/6371, count_only=True)
        if G != 'closed':
            for b in np.unique(B):
                k = qb == b
                if k.any() and (B == b).any(): tgt[k] -= BallTree(P[B == b], metric='haversine').query_radius(Q[k], 40/6371, count_only=True)
    return (np.log((n1+2)/(n0/8+2))).reshape(N)
F['climate'] = climate()
ii = E['i'].shape
for n in AIR + SFC + MOD + ['conv']:                                  # a missing model day keeps its place, with no information
    F[n] = np.where(np.isfinite(F[n]), F[n], 0)
PLACE = ['climate', 'height', 'relief', 'higher', 'coast', 'forest', 'crop', 'city', 'east', 'north']
def X(tag, edge, cov=PLACE + AIR, extra=()):
    c, e = F[tag+'c'], F[tag+'e']; x = design(np.where(c < 0, 0, c), e if edge else None); x[c < 0] = np.nan
    return np.concatenate([x] + [F[n][..., None] for n in cov] + [q[..., None] for q in extra], -1).astype(np.float64)
def both(tags, edge, k, sel, cov=PLACE + AIR):
    """average coefficient of the maps in tags, with redraws"""
    r = [fit(X(t, edge, cov)[sel], E['block'][sel]) for t in tags]; return np.mean([a[0][k] for a in r]), np.mean([a[1][:, k] for a in r], 0)
def say(n, b, B): lo, hi = ci(B); print(f'  {n:44s} {np.exp(b):.2f} ({np.exp(lo):.2f} to {np.exp(hi):.2f})   p={2*min((B > 0).mean(), (B < 0).mean()):.3f}'); return [float(np.exp(v)) for v in (b, lo, hi)] + [float(2*min((B > 0).mean(), (B < 0).mean()))]
MV = ['mv0_', 'mv1_', 'mv2_', 'mv3_']; ALL = np.ones(ii[0], bool); CALM = ~(F['front'] <= 300)
def trio(name, sel, edge, k, cov=PLACE + AIR):
    print(f'{name}: {sel.sum()} storms, {len(np.unique(E["day"][sel]))} days, {len(np.unique(E["block"][sel]))} blocks'); r = {}
    a = both(['yes_'], edge, k, sel, cov); t = both(['tom_'], edge, k, sel, cov); m = both(MV, edge, k, sel, cov)
    r['real'] = say("yesterday's rain", *a); r['tomorrow'] = say("FAKE tomorrow's rain", *t); r['moved'] = say('FAKE map moved 130 miles (mean of 4)', *m)
    r['real/tomorrow'] = say('yesterday / tomorrow', a[0]-t[0], a[1]-t[1]); r['real/moved'] = say('yesterday / moved', a[0]-m[0], a[1]-m[1]); return r
def nobig(sel):
    d, n = np.unique(E['day'][sel], return_counts=True); return sel & (E['day'] != d[n.argmax()])
HR = ['near20', 'near50', 'conv'] + MOD
def cv(sel, tag, west, reps=1000):
    """HRRR's morning forecast + place, with and without the rain map; every block predicted by the others"""
    W = np.broadcast_to(west[:, None], ii).astype(float); base = np.stack([F[n] for n in PLACE + HR], -1).astype(float)
    r = X(tag, True, []); plus = np.concatenate([base, r, r[..., :3]*W[..., None]], -1); ok = sel & np.isfinite(plus).all((1, 2)) & (np.ptp(base[..., -1], axis=1) > 0)
    f = np.array([hash_block(b) for b in E['block']]); sc = {}
    for n, M in (('a', base), ('b', plus)):
        s = np.zeros(ii)
        for q in range(10):
            tr = ok & (f != q); te = ok & (f == q); b = clogit(M[tr], ridge=5.); s[te] = M[te]@b
        rk = ((s[:, 1:] < s[:, :1]) + .5*(s[:, 1:] == s[:, :1])).mean(1); sc[n] = np.c_[rk*100, (rk >= .8)*100.][ok]
    u, k = np.unique(E['block'][ok], return_inverse=True); S = lambda v: np.array([np.bincount(k, v[:, c]) for c in (0, 1)]).T; N = np.bincount(k)
    w = np.random.default_rng(1).multinomial(len(u), np.ones(len(u))/len(u), reps); out = {'storms': int(ok.sum())}
    for n, v in (('base', sc['a']), ('withrain', sc['b']), ('gain', sc['b']-sc['a'])):
        e = v.mean(0); B = (w@S(v))/(w@N)[:, None]
        for c, t in ((0, 'rank'), (1, 'top fifth')): lo, hi = ci(B[:, c]); wd = WIDER if n == 'gain' else 1.; lo, hi = e[c]-wd*(e[c]-lo), e[c]+wd*(hi-e[c]); out[f'{n} {t}'] = [float(e[c]), float(lo), float(hi)]; print(f'  {tag}{n:9s} {t:10s} {e[c]:6.2f} ({lo:.2f} to {hi:.2f})')
    return out
WIDER = 1.4                                                        # 160 random runs: the plain ranges of the gain missed 12% instead of 5%, 1.4 times as wide they miss 3%
def verdict(R):
    """the rules of PLAN.md, applied by the machine: yes / no / undecided for the four main numbers, with one Holm bar"""
    L = np.log; q = {}; w, e, d, g = R['1 wet'], R['2 edge'], R['3 west east']['ratio'], R['4 hrrr']; G = {t: g[t]['gain rank'] for t in g}
    out1 = lambda v: v[1] > 1 or v[2] < 1; same = lambda a, b: L(a[0])*L(b[0]) > 0
    for n, m, plain, moved in (('1', w['real/tomorrow'], w['real'], w['moved']), ('2', e['real/tomorrow'], e['real'], e['moved']), ('3', d['main'], d['yes_'], None)):
        q[n] = dict(main=m[:3], p=max(m[3], .001), yes=out1(m) and out1(plain) and same(m, plain) and (moved is None or L(moved[0])/L(plain[0]) < .5), no=m[1] >= .8 and m[2] <= 1.25)
    a = G['yes_']; se = max(a[2]-a[1], 1e-9)/3.92; z = abs(a[0])/se
    q['4'] = dict(main=a, p=max(math.erfc(z/2**.5), .001), yes=a[1] > 0 and a[0] >= .5 and a[0] > max(G['mv0_'][0], G['mv1_'][0]), no=a[2] < 1)
    good = True
    for r, n in enumerate(sorted(q, key=lambda n: q[n]['p'])): good &= q[n]['p'] <= .05/(4-r); q[n]['holm'] = bool(good)
    print('VERDICT by the rules')
    for n in sorted(q): v = q[n]; v['verdict'] = 'YES' if v['yes'] and v['holm'] else 'NO' if v['no'] else 'UNDECIDED'; v['yes'], v['no'] = bool(v['yes']), bool(v['no']); print(f"  idea {n}: {v['main'][0]:.2f} ({v['main'][1]:.2f} to {v['main'][2]:.2f}) p={v['p']:.3f} {v['verdict']}")
    return q
def hash_block(b): return (int(b[:4])*7 + int(b[5:])*3) % 10
if __name__ == '__main__':
    todo = sys.argv[2:] or ['1', '2', '3', '4', 'checks']; west = E['lo'][:, 0] < -97; res = {}
    if '1' in todo: res['1 wet'] = trio('1 WET (5 mm+) against DRY (<1 mm), no front within 300 km', CALM, False, 0)
    if '2' in todo: res['2 edge'] = trio('2 WITHIN 15 km OF THE WET-DRY EDGE against >30 km, no front', CALM, True, 3)
    if '3' in todo:
        a = trio('3 west of 97W', CALM & west, False, 0), trio('3 east of 97W', CALM & ~west, False, 0); d = {}
        for t in (['yes_'], ['tom_'], MV):
            p, q = both(t, False, 0, CALM & west), both(t, False, 0, CALM & ~west); d[t[0]] = say(f'west / east {t[0]}', p[0]-q[0], p[1]-q[1])
        D = {t: (both([t], False, 0, CALM & west), both([t], False, 0, CALM & ~west)) for t in ('yes_', 'tom_')}; y, m = ((D[t][0][0]-D[t][1][0], D[t][0][1]-D[t][1][1]) for t in ('yes_', 'tom_'))
        d['main'] = say('west / east, yesterday / tomorrow', y[0]-m[0], y[1]-m[1])
        res['3 west east'] = dict(west=a[0], east=a[1], ratio=d)
    if '4' in todo:
        print('4 HRRR FROM 12 UTC, with and without the rain map (rank of the true place, luck is about 56)'); res['4 hrrr'] = {t: cv(CALM, t, west) for t in ('yes_', 'tom_', 'mv0_', 'mv1_')}
    if 'checks' in todo:
        c = res['checks'] = {}
        c['all days'] = trio('CHECK all days, fronts too', ALL, False, 0); c['no big'] = trio('CHECK without the biggest day', nobig(CALM), False, 0)
        c['no big edge'] = trio('CHECK edge without the biggest day', nobig(CALM), True, 3)
        c['place only'] = trio('CHECK no air fields', CALM, False, 0, PLACE); c['with 2 m'] = trio('CHECK plus 2 m air of the morning', CALM, False, 0, PLACE+AIR+SFC)
        for n, s in (('before 14', E['lst'] < 14), ('14 to 16', (E['lst'] >= 14) & (E['lst'] < 16)), ('after 16', E['lst'] >= 16)): c[n] = trio(f'CHECK sun time {n}', CALM & s, False, 0)
        b = X('bef_', False); b[F['yes_c'] != 0] = np.nan; z = fit(b[CALM], E['block'][CALM]); print('CHECK rain the day before yesterday, only places dry yesterday'); c['before'] = say('wet two days ago', z[0][0], z[1][:, 0])
    p = f'{RAW}/result_{G}' + ('_shuffled' if os.environ.get('FS_SHUFFLE') else '') + '.json'; old = json.load(open(p)) if os.path.exists(p) else {}; old.update(res)
    if all(n in old for n in ('1 wet', '2 edge', '3 west east', '4 hrrr')): old['verdict'] = verdict(old)
    json.dump(old, open(p, 'w'), indent=1)
