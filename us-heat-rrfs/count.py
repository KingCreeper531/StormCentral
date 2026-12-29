"""RULE.md, counted, on the base of ../canada-heat/scripts/count.py. Usage, in the data folder: count.py"""
import bisect, collections as C, csv, datetime as D, glob, json, os, random, re, statistics as st, sys
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE + "/../canada-heat/scripts")
from lot import LOT
KIND = "-" + sys.argv[2] if len(sys.argv) > 2 else ""; part, NOW, LEAST = "today", "hrrr" if KIND == "-hrrr" else "rrfs", 67; Z = D.timezone.utc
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
        R["K" + s][t] = (t, degrees(x, body), kinds(body))
R = {s: [v[t] for t in sorted(v)] for s, v in R.items()}
WARM = {s: [r for r in v if r[1] is not None] for s, v in R.items()}; WT = {s: [r[0] for r in v] for s, v in WARM.items()}
RAIN = {s: [r[0] for r in v if r[2]] for s, v in R.items()}
def hourly(v):
    m = C.Counter(r[0] // 60 % 60 for r in v).most_common(1)[0][0]; return [r for r in v if abs(r[0] // 60 % 60 - m) <= 1]
def line(H, t):
    T, V = H; i = bisect.bisect_left(T, t)
    if i == len(T) or i == 0 or T[i] - T[i - 1] > 4500: return None
    return V[i - 1] + (V[i] - V[i - 1]) * (t - T[i - 1]) / (T[i] - T[i - 1])
def fc(f, h, t):
    x = (t - h) / 3600; i = 0 if x < 0 else 1; return f[i] + (f[i + 1] - f[i]) * (x - AT[i])
base = lambda a: .5 - .2 * a / 3 if a <= 3 else .3 - .1 * (a - 3) / 3
WHICH = sys.argv[1] if len(sys.argv) > 1 else "page"
GRID = {}; L = []; left = {}
for p in P:
    q = POINT[p["id"]]
    if q["km"] > 5: left[p["name"]] = "not on the forecast's map"; continue
    H = hourly(WARM.get(p["id"], [])) if WARM.get(p["id"]) else []; T = [r[0] for r in H], [r[1] for r in H]
    mine = []; up = (q["m"] - p["elev"]) * LAPSE
    for season, hs in LOT[part].items():
        for h in hs:
            fn = f"grid/{part}{KIND}/{h}.json"
            if not os.path.exists(fn): continue
            if h not in GRID: GRID[h] = json.load(open(fn))
            g = GRID[h]
            f, n = g[NOW][p["id"]], g["nbm"][p["id"]]
            if None in f or None in n: continue
            r, n = [v + up for v in f], [v + up / 2 for v in n]
            f = [(base(max(0, a)) * x + (1 - base(max(0, a))) * y) if WHICH == "page" else x if WHICH in ("rrfs", "hrrr") else y for a, x, y in zip(AT, r, n)]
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
                    after=[(f[AT.index(hh)], line(T, h + 3600 * hh)) for hh in KS] if late == 10 else None))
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
q = [l for l in L if l["share"] > 0]; take = US
if WHICH != "page": show(f"against {WHICH} alone, all", q); sys.exit()
show("1. all", q); c = draw(q, gain); one = c[1] > 0; two = []
for label, f in (("under 10 km", lambda l: l["km"] < 10), ("10 to 20 km", lambda l: l["km"] >= 10), ("forecast under 0 °C", lambda l: l["F"] < 0), ("forecast 0 °C or more", lambda l: l["F"] >= 0), ("East", lambda l: l["lon"] > -90), ("West", lambda l: l["lon"] <= -90)):
    s = [l for l in q if f(l)]; show("2. " + label, s); two.append(bool(s) and loss(s))
for i, k in enumerate(KS):
    a = ahead(q, i, take[i]); c = draw(a, lambda l: l["v"]); two.append(c[2] < 0 and c[0] <= -.05); print(f"  2. +{k} h: without {st.mean(x['e'] for x in a):.2f}, with {take[i]} of it less by {say(c)}")
worst = min((draw([l for l in q if l["x"] != x], gain), x) for x in {l["x"] for l in q}); print(f"  2. without {worst[1]}, which helps most: {say(worst[0])}"); two.append(worst[0][0] <= 0)
print(f"  1 {'holds' if one else 'FAILS'}, 2 {'FAILS' if any(two) else 'holds'}: {'it stays' if one and not any(two) else 'narrowed to the fields whose range is above 0'}")
print("The four fields")
for a in (True, False):
    for b in (True, False): show(f"{'under 10 km' if a else '10 to 20 km'}, {'under 0 °C' if b else '0 °C or more'}", [l for l in q if (l["km"] < 10) == a and (l["F"] < 0) == b])
print("Shown")
far = [l for l in q if abs(l["C"] - l["F"]) >= 1]; print(f"  1 °C or more apart: C nearer in {say(draw(far, lambda l: 100 * (err(l, 'C') < err(l, 'F'))), 0)} of 100, {len(far)} looks")
show("while it falls", [l for l in q if l["k"]]); show("up to six hours after", [l for l in q if not l["k"]])
show("freezing rain at the airport", [l for l in q if "FZ" in l["k"]])
show("the airport's number as reported", [dict(l, C=l["A"]) for l in q])
show("dry, as if moved in full", [dict(l, C=l["F"] + l["off"]) for l in L if l["share"] == 0 and abs(l["off"]) <= 8])
for x in sorted({l["name"] for l in q}): show("place " + x, [l for l in q if l["name"] == x])
