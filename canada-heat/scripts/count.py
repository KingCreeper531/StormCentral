"""RULES.md, counted. Usage, in the data folder: count.py choosing | closed | today. "closed" needs the pushed chosen.json beside RULES.md."""
import bisect, collections as C, csv, datetime as D, glob, json, os, random, re, statistics as st, sys
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from lot import LOT
part = sys.argv[1]; KIND = "-" + sys.argv[2] if len(sys.argv) > 2 else ""; NOW = "rrfs" if part == "today" and KIND != "-hrrr" else "hrrr"; LEAST = 67 if part == "today" else 300; Z = D.timezone.utc
US = (.6, .5, .4, .3); KS = (1, 2, 3, 6); AT = (-1, 0, 1, 2, 3, 6); LAPSE = .0065
P = json.load(open("places.json"))
POINT = next(v for k, v in json.load(open("grid/points.json")).items() if k.startswith(NOW))
FELL = "DZ|RA|SN|SG|PL|GR|GS|UP|IC"
def kinds(body):
    o = set()
    for w in body.split()[2:]:
        m = re.fullmatch(rf"[+-]?(?:TS)?(SH|FZ|BL|DR)?((?:{FELL})+)(?:BR)?", w)
        if m and m[1] not in ("BL", "DR"): o |= {m[2][i:i + 2] for i in range(0, len(m[2]), 2)} | ({"FZ"} if m[1] == "FZ" else set())
    return o
def degrees(x, body):
    w = re.search(r"\s(M?)(\d\d)/", body); whole = (-1 if w[1] else 1) * int(w[2]) if w else None
    m = re.search(r" T([01])(\d{3})[01]\d{3}\b", x)
    if m:
        a = (-1 if m[1] == "1" else 1) * int(m[2]) / 10
        return a if whole is None or abs(a - whole) <= 1 else whole
    return whole
stamp = lambda s, f: int(D.datetime.strptime(s, f).replace(tzinfo=Z).timestamp())
MONTHS = sorted({f"{D.datetime.fromtimestamp(h + d, Z):%Y-%m}" for q in LOT[part].values() for h in q for d in (-7 * 3600, 7 * 3600)})
R = C.defaultdict(dict)
for m in MONTHS:
    for r in csv.DictReader(open(f"obs/m-{m}.csv")):
        x = r["metar"] or ""; body = x.partition(" RMK ")[0]; t = stamp(r["valid"], "%Y-%m-%d %H:%M"); s = r["station"]
        R[s if len(s) == 4 else "C" + s][t] = (t, degrees(x, body), kinds(body))
R = {s: [v[t] for t in sorted(v)] for s, v in R.items()}
WARM = {s: [r for r in v if r[1] is not None] for s, v in R.items()}; WT = {s: [r[0] for r in v] for s, v in WARM.items()}
RAIN = {s: [r[0] for r in v if r[2]] for s, v in R.items()}
def line(T, t):
    a = t - t % 3600; x, y = T.get(a), T.get(a + 3600)
    if t == a: return x
    return None if x is None or y is None else x + (y - x) * (t - a) / 3600
def fc(f, h, t):
    x = (t - h) / 3600; i = 0 if x < 0 else 1; return f[i] + (f[i + 1] - f[i]) * (x - AT[i])
base = lambda a: .5 - .2 * a / 3 if a <= 3 else .3 - .1 * (a - 3) / 3
near = lambda a: 1 - (1 - base(6)) * a / 6
GRID = {}; L = []; left = {}
for p in P:
    q = POINT[p["id"]]
    if q["km"] > 5: left[p["name"]] = "not on the forecast's map"; continue
    T = {stamp(t, "%Y-%m-%dT%H:%M:%S"): v for t, v, flag in json.load(open(f"obs/e-{part}-{p['id']}.json")) if v is not None and not flag}
    mine = []; up = (q["m"] - p["elev"]) * LAPSE
    for season, hs in LOT[part].items():
        for h in hs:
            fn = f"grid/{part}{KIND}/{h}.json"
            if not os.path.exists(fn): continue
            if h not in GRID: GRID[h] = json.load(open(fn))
            g = GRID[h]
            f, n = g[NOW][p["id"]], g["nbm"][p["id"]]
            if None in f or None in n: continue
            f = [v + up for v in f]
            for late in (10, 30, 50):
                t = h + late * 60; own = line(T, t)
                if own is None: continue
                got = None
                for a in p["near"]:
                    j = bisect.bisect_right(WT.get(a["icao"], []), t) - 1
                    if j >= 0 and t - WT[a["icao"]][j] <= 4500: got = a, WARM[a["icao"]][j]; break
                if not got: continue
                a, (at, c, k) = got; w = RAIN[a["icao"]]; j = bisect.bisect_right(w, at) - 1
                since = 0 if k else (t - w[j]) / 60 if j >= 0 else 1e9
                share = max(0, min(1, (360 - since) / 240)); F = fc(f, h, t); off = c + a["higher"] * LAPSE - fc(f, h, max(at, h - 3600))
                move = 0 if abs(off) > 8 else share * off
                mine.append(dict(x=p["id"], name=p["name"], lon=p["lon"], season=season, t=t, day=t // 86400, late=late, km=a["km"], icao=a["icao"], age=(t - at) / 60, k=k, share=share, own=own, F=F, off=off, move=move, C=F + move, A=c,
                    after=[(near(e) * f[i] + (1 - near(e)) * n[i], T.get(h + 3600 * hh)) for hh, i, e in ((hh, AT.index(hh), hh - late / 60) for hh in KS)] if late == 10 else None))
    if len({l["t"] // 3600 for l in mine}) < LEAST: left[p["name"]] = f"{len({l['t'] // 3600 for l in mine})} hours only"
    else: L += mine
def draw(q, value):
    by = C.defaultdict(list)
    for l in q: by[l["day"]].append(value(l))
    v = [(sum(x), len(x)) for x in by.values()]
    if not v: return None
    r = random.Random(1); o = sorted(sum(a for a, _ in s) / sum(b for _, b in s) for s in (r.choices(v, k=len(v)) for _ in range(1000)))
    return sum(a for a, _ in v) / sum(b for _, b in v), o[25], o[974]
say = lambda c, d=2: "-" if c is None else f"{c[0]:.{d}f} ({c[1]:.{d}f} to {c[2]:.{d}f})"
err = lambda l, w: abs(l[w] - l["own"]); gain = lambda l: err(l, "F") - err(l, "C")
mean = lambda q, w: st.mean(err(l, w) for l in q)
def show(label, q):
    if q: print(f"  {label}: F {mean(q, 'F'):.2f}, C {mean(q, 'C'):.2f}, less by {say(draw(q, gain))}; {len(q)} looks, {len({l['day'] for l in q})} days, {len({l['x'] for l in q})} places")
loss = lambda q: (c := draw(q, gain)) is not None and c[2] < 0 and c[0] <= -.05
def ahead(q, i, share):
    """Error without and with this share of it left, one row a look."""
    return [dict(day=l["day"], v=abs(l["after"][i][0] - l["after"][i][1]) - abs(l["after"][i][0] + share * l["move"] - l["after"][i][1]), e=abs(l["after"][i][0] - l["after"][i][1])) for l in q if l["after"] and l["after"][i][1] is not None]
hours = sum(map(len, LOT[part].values())); have = sum(os.path.exists(f"grid/{part}{KIND}/{h}.json") for q in LOT[part].values() for h in q)
print(f"{part}: {have} of {hours} hours with a forecast, {len({l['x'] for l in L})} places, {len(L)} looks. Left out: {left}")
wetq = {s: [l for l in L if l["season"] == s and l["share"] > 0] for s in ("winter", "summer")}
if part == "choosing":
    q = wetq["winter"]; print("\nWinter, wet or after"); show("now", q)
    best = []
    for i, k in enumerate(KS):
        e = [st.mean(a["e"] - a["v"] for a in ahead(q, i, s / 10)) for s in range(11)]; b = min(range(11), key=lambda s: e[s]); best.append(b / 10)
        print(f"  +{k} h: without {e[0]:.3f}, US share {US[i]} {e[round(US[i] * 10)]:.3f}, best {b / 10} {e[b]:.3f}")
    total = lambda sh: st.mean(a["e"] - a["v"] for i in range(4) for a in ahead(q, i, sh[i]))
    u, m = total(US), total(best); take = best if u - m >= .02 else list(US)
    c = draw(q, gain); go = c[1] > 0
    print(f"  four hours together: US {u:.3f}, best {m:.3f}: taken {take}. C better now with its whole range: {go}")
    json.dump({"shares": take, "go_on": go}, open("chosen.json", "w"))
else: take = json.load(open(f"{HERE}/../chosen.json"))["shares"]
for season, q in wetq.items():
    if not q: continue
    print(f"\n{season}: wet or up to six hours after"); show("1. all", q); c = draw(q, gain); ok = [c[0] >= .1 and c[1] > 0]
    far = [l for l in q if abs(l["C"] - l["F"]) >= 1]; n = draw(far, lambda l: 100 * (err(l, "C") < err(l, "F")))
    print(f"  2. 1 °C or more apart: C nearer in {say(n, 0)} of 100, {len(far)} looks"); ok.append(n[0] >= 55 and n[1] > 50)
    halves = [[l for l in q if (l["lon"] > -90) == e] for e in (True, False)]; show("3. East", halves[0]); show("3. West", halves[1])
    out = sorted((draw([l for l in q if l["x"] != x], gain), x) for x in {l["x"] for l in q}); worst = out[0]
    print(f"  3. without the place that helps most: {say(worst[0])}"); ok.append(not any(map(loss, halves)) and worst[0][0] >= .1 and all(o[0][1] > 0 for o in out))
    cold = [[l for l in q if (l["F"] < 0) == e] for e in (True, False)]; show("4. forecast under 0 °C", cold[0]); show("4. forecast 0 °C or more", cold[1]); ok.append(not any(map(loss, cold)))
    for i, k in enumerate(KS):
        a = ahead(q, i, take[i]); c = draw(a, lambda l: l["v"]); print(f"  5. +{k} h: without {st.mean(x['e'] for x in a):.2f}, with {take[i]} of it less by {say(c)}: {'used' if c[1] > 0 else 'not moved'}")
    print("  marks 1 to 4:", ["holds" if o else "FAILS" for o in ok])
    print("  shown:")
    fz = [l for l in q if "FZ" in l["k"]]; show("freezing rain at the airport", fz)
    if fz: print(f"    mean F {st.mean(l['F'] for l in fz):.1f}, C {st.mean(l['C'] for l in fz):.1f}, truth {st.mean(l['own'] for l in fz):.1f}")
    show("dry, as if moved in full", [dict(l, C=l["F"] + l["off"]) for l in L if l["season"] == season and l["share"] == 0 and abs(l["off"]) <= 8])
    for a, b in ((0, 10), (10, 20.1)): show(f"{a} to {b:.0f} km", [l for l in q if a <= l["km"] < b])
    for a, b in ((0, 20), (20, 40), (40, 76)): show(f"report {a} to {b} min old", [l for l in q if a <= l["age"] < b])
    show("the airport's number as reported", [dict(l, C=l["A"]) for l in q]); show("5 °C or more apart", [l for l in q if abs(l["off"]) >= 5])
    for x in sorted({l["name"] for l in q}): show("place " + x, [l for l in q if l["name"] == x])
