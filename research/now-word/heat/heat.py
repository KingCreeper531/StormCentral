"""RULE.md, counted: `heat.py <folder of get.py>`."""
import bisect, collections as C, json, random, statistics as st, sys
sys.path.insert(0, "../snow"); sys.argv = [sys.argv[0], sys.argv[1]]
import csv, glob, re, os
P = json.load(open("../snow/places.json")); os.chdir("../snow"); import count as snow; os.chdir("../heat")
N = {int(k): v for k, v in json.load(open("nbm.json")).items()}
RAW = sys.argv[1]
def load(m):
    R = C.defaultdict(dict)
    for fn in sorted(glob.glob(f"{RAW}/m-2024-{m:02}-*.csv")):
        for r in csv.DictReader(open(fn)):
            x = r["metar"] or ""; body, _, rmk = x.partition(" RMK "); a = snow.temp(x)
            if a is None: continue
            # As lib/feeds/aviation: tenths that don't fit the degrees are a slip.
            w = re.search(r"\s(M?)(\d\d)/", body); whole = (-1 if w and w[1] else 1) * int(w[2]) if w else None
            if whole is not None and abs(a - whole) > 1: a = whole
            t = snow.stamp(r["valid"], "%Y-%m-%d %H:%M"); R["K" + r["station"]][t] = (t, a, bool(snow.kinds(body)))
    return {s: [v[t] for t in sorted(v)] for s, v in R.items()}
def hourly(R):
    m = C.Counter(r[0] // 60 % 60 for r in R).most_common(1)[0][0]; return [r for r in R if abs(r[0] // 60 % 60 - m) <= 1]
def line(H, T, t):
    i = bisect.bisect_left(T, t)
    if i == len(T) or i == 0 or T[i] - T[i - 1] > 4500: return None
    a, b = H[i - 1], H[i]; return a[1] + (b[1] - a[1]) * (t - a[0]) / (b[0] - a[0])
HOURS = (-1, 0, 1, 2, 3, 6)
def fc(f, h, t):
    x = (t - h) / 3600
    if x < -1 or x > 1: return None
    i = 0 if x < 0 else 1; return f[i] + (f[i + 1] - f[i]) * (x - HOURS[i])
L = []
for m in (1, 4, 7, 10):
    R = load(m); hs = sorted(h for h in N if snow.D.datetime.fromtimestamp(h, snow.U).month == m)
    for p in P:
        x = p["place"][0]
        if len(R.get(x, [])) < 300: continue
        H = hourly(R[x]); T = [r[0] for r in H]
        near = [(s, km, dh, R[s], [r[0] for r in R[s]]) for s, km, dh in p["near"] if s in R]
        for h in hs:
            f = N[h][x]
            for late in (10, 30, 50):
                t = h + late * 60; own, F = line(H, T, t), fc(f, h, t)
                got = []
                for s, km, dh, B, TB in near:
                    j = bisect.bisect_right(TB, t) - 1
                    if j >= 0 and t - TB[j] <= 4500: got.append((km, B[j][1] + .0065 * dh, (t - TB[j]) / 60, B[j][2], TB[j], s))
                if own is None or not got or got[0][0] >= 20: continue
                km, A, age, wet, at, _ = got[0]; then = fc(f, h, max(at, h - 3600))
                L.append(dict(s=got[0][5], t=t, m=m, day=t // 86400, x=x, km=km, age=age, wet=wet, late=late, own=own, F=F, A=A, C=F + A - then, off=A - then, others=[g[1] for g in got[1:]],
                    after=[(k, f[HOURS.index(k)], line(H, T, h + 3600 * k)) for k in (1, 2, 3, 6)] if late == 10 else None))
def ci(q, value):
    by = C.defaultdict(list)
    for l in q: by[l["day"]].append(value(l))
    v = [(sum(x), len(x)) for x in by.values()]
    if not v: return "-"
    random.seed(1); o = sorted(sum(a for a, _ in s) / sum(b for _, b in s) for s in (random.choices(v, k=len(v)) for _ in range(1000)))
    return f"{sum(a for a, _ in v) / sum(b for _, b in v):.2f} ({o[25]:.2f} to {o[974]:.2f})"
err = lambda l, w: abs(l[w] - l["own"])
def table(name, q):
    print(f"\n{name}: {len(q)} looks, {len({l['x'] for l in q})} places. Mean error F | A | C; A less than F by; C less than F by")
    for label, ms in (("all", (1, 4, 7, 10)), ("January", (1,)), ("April", (4,)), ("July", (7,)), ("October", (10,))):
        s = [l for l in q if l["m"] in ms]
        if s: print(f"  {label}: " + " | ".join(f"{st.mean(err(l, w) for l in s):.2f}" for w in "FAC") + f"; {ci(s, lambda l: err(l, 'F') - err(l, 'A'))}; {ci(s, lambda l: err(l, 'F') - err(l, 'C'))} n={len(s)}")
    for w in "AC":
        far = [l for l in q if abs(l[w] - l["F"]) >= 2]
        if far: print(f"  2 or more apart: {w} nearer in {ci(far, lambda l: 100 * (err(l, w) < err(l, 'F')))} of 100, {len(far)} looks")
    for lo, hi in ((0, 20), (20, 40), (40, 76)):
        s = [l for l in q if lo <= l["age"] < hi]
        if s: print(f"  {lo}-{hi} min old: A {ci(s, lambda l: err(l, 'F') - err(l, 'A'))}, C {ci(s, lambda l: err(l, 'F') - err(l, 'C'))} less, n={len(s)}")
near = [l for l in L if l["km"] < 10]; mid = [l for l in L if l["km"] >= 10]
table("1. Under 10 km", near); table("2. 10 to 20 km, rain or snow there", [l for l in mid if l["wet"]]); table("2. 10 to 20 km, dry there (shown)", [l for l in mid if not l["wet"]])
print("\n4. The hours after, under 10 km, and 10 to 20 while something falls: share of the correction left")
q = [l for l in L if l["after"] and (l["km"] < 10 or l["wet"])]
for i, k in enumerate((1, 2, 3, 6)):
    s = [(l["m"], l["day"], l["after"][i][1], l["after"][i][2], l["off"]) for l in q if l["after"][i][2] is not None]
    best = min((st.mean(abs(f + c / 10 * o - own) for m, _, f, own, o in s if m in (1, 7)), c / 10) for c in range(11))[1]
    test = [dict(day=d, v=abs(f - own) - abs(f + best * o - own)) for m, d, f, own, o in s if m in (4, 10)]
    print(f"  +{k} h: {best}; on April and October less error by {ci(test, lambda l: l['v'])}, without {st.mean(abs(f - own) for m, _, f, own, _ in s if m in (4, 10)):.2f}")
print("\n5. Airport 5 or more from the forecast")
for name, s in (("under 10 km", near), ("10 to 20 km, wet", [l for l in mid if l["wet"]])):
    f = [l for l in s if abs(l["A"] - l["F"]) >= 5]; ok = lambda l: any(abs(o - l["A"]) <= 3 for o in l["others"])
    print(f"  {name}: {len(f)} of {len(s)}; airport nearer in {ci(f, lambda l: 100 * (err(l, 'A') < err(l, 'F')))}; with another airport within 3: {ci([l for l in f if ok(l)], lambda l: 100 * (err(l, 'A') < err(l, 'F')))} n={sum(map(ok, f))}; without: {ci([l for l in f if not ok(l)], lambda l: 100 * (err(l, 'A') < err(l, 'F')))}")
