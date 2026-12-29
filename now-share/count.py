"""RULE.md, counted. In the data folder: count.py choosing (writes chosen.json beside this file) | count.py closed (once: refuses when closed.txt is there)"""
import bisect, collections as C, contextlib, csv, datetime as D, glob, io, json, math, os, random, re, statistics as st, sys
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from lot import A as START, BLOCK, LOT, Z
part = sys.argv[1]; assert part in ("choosing", "closed", "rehearse")
TODAY = [.5, .5 - .2 / 3, .5 - .4 / 3, .3, .3 - .1 / 3, .3 - .2 / 3, .2]; TRY = [.5, .65, .8, 1.]; LAPSE = .0065
P = {p["id"]: p for p in json.load(open(HERE + "/places.json"))}
DATA = "choosing" if part == "rehearse" else part
FALL = r"(?:^|\s)[+-]?(?:TS|SH|FZ)?(?:DZ|RA|SN|SG|PL|GR|GS|UP|IC)+(?:BR)?(?=\s|$)"
def number(x, body, dew):
    """°C to the tenth where the report has it, unless it disagrees with the whole degrees"""
    w = re.search(r"\s(M?)(\d\d)/(M?)(\d\d)?", body); g = (3, 4) if dew else (1, 2)
    whole = (-1 if w[g[0]] else 1) * int(w[g[1]]) if w and w[g[1]] else None
    m = re.search(r" T([01])(\d{3})([01])(\d{3})\b", x)
    if m:
        a = (-1 if m[g[0]] == "1" else 1) * int(m[g[1]]) / 10
        return a if whole is None or abs(a - whole) <= 1 else whole
    return whole
def miles(body):
    m = re.search(r"\s(M)?(?:(\d+)\s)?(?:(\d+)/(\d+)|(\d+))SM", body)
    return None if not m else (int(m[2] or 0) + (int(m[3]) / int(m[4]) if m[3] else int(m[5])))
R = C.defaultdict(dict)
for f in sorted(glob.glob("obs/m-*.csv")):
    for r in csv.DictReader(open(f)):
        x = r["metar"] or ""; body = x.partition(" RMK ")[0]; t = int(D.datetime.strptime(r["valid"], "%Y-%m-%d %H:%M").replace(tzinfo=Z).timestamp())
        w = re.search(r"\s(?:\d{3}|VRB)(\d\d+)(?:G(\d\d+))?KT", body); v = miles(body)
        R["K" + r["station"]][t] = dict(t=number(x, body, False), d=number(x, body, True), fog=bool(re.search(r"\s(?:FZ|MI|BC|PR)?FG(?=\s|$)", body)) or (v is not None and v < 1), wind=bool(w) and (int(w[1]) >= 20 or int(w[2] or 0) >= 30), wet=bool(re.search(FALL, body[12:])))
OBS = {}
for s, q in R.items():
    m = C.Counter(t // 60 % 60 for t, r in q.items() if r["t"] is not None)
    if not m: continue
    m = m.most_common(1)[0][0]; T = sorted(t for t, r in q.items() if r["t"] is not None and abs(t // 60 % 60 - m) <= 1); OBS[s] = T, [q[t] for t in T]
def truth(s, t):
    T, V = OBS.get(s, ((), ())); i = bisect.bisect_left(T, t)
    if i == len(T) or i == 0 or T[i] - T[i - 1] > 4500: return None
    a, b = V[i - 1], V[i]; near = a if t - T[i - 1] <= T[i] - t else b; u = (t - T[i - 1]) / (T[i] - T[i - 1])
    line = lambda k: None if a[k] is None or b[k] is None else a[k] + (b[k] - a[k]) * u
    return dict(near, t=line("t"), d=line("d"))
def sun(la, lo, t):
    d = D.datetime.fromtimestamp(t, Z); n = d.timetuple().tm_yday; dec = -23.44 * math.cos(math.radians(360 / 365 * (n + 10))); h = math.radians((d.hour + d.minute / 60) * 15 + lo - 180)
    return math.sin(math.radians(la)) * math.sin(math.radians(dec)) + math.cos(math.radians(la)) * math.cos(math.radians(dec)) * math.cos(h) > 0
PT = json.load(open("points.json")); HP = next(v for k, v in PT.items() if k.startswith("hrrr"))
left = {}; L = []
region = lambda p: "West" if p["lon"] <= -103 else "middle" if p["lon"] <= -88 else "Northeast" if p["lat"] >= 38 else "Southeast"
GRID = {h: json.load(open(f"grid/{DATA}/{h}.json")) for h in LOT[DATA] if os.path.exists(f"grid/{DATA}/{h}.json")}
for s, p in P.items():
    mine = []; up = (HP[s]["m"] - p["elev"]) * LAPSE
    for h, g in GRID.items():
        for a in range(7):
            o = truth(s, h + a * 3600); f, n, fd, nd = (g[m][k][s][a] for k in "td" for m in ("hrrr", "nbm"))
            if o is None or o["t"] is None or None in (f, n): continue
            when = D.datetime.fromtimestamp(h + a * 3600, Z)
            mine.append(dict(s=s, h=h, a=a, block=(h - START) // BLOCK, f=f + up, n=n + up / 2, fd=fd, nd=nd, o=o, new=p["new"], region=region(p), month=when.month, late=when >= D.datetime(2026, 5, 10, tzinfo=Z), day=sun(p["lat"], p["lon"], h + a * 3600)))
    have = len({l["h"] for l in mine})
    if have < len(LOT[DATA]) * 2 / 3: left[s] = f"{have} hours"
    else: L += mine
def off(l, w, dew=False):
    a, b, o = (l["fd"], l["nd"], l["o"]["d"]) if dew else (l["f"], l["n"], l["o"]["t"])
    return None if None in (a, b, o) else abs(w * a + (1 - w) * b - o)
def draw(q, w, a, dew=False):
    """How much less error with the share w than with today's: mean and 95 % range over blocks of 8 days"""
    by = C.defaultdict(lambda: [0, 0])
    for l in q:
        x, y = off(l, TODAY[a], dew), off(l, w, dew)
        if x is not None: by[l["block"]][0] += x - y; by[l["block"]][1] += 1
    v = list(by.values())
    if len(v) < 3: return None
    r = random.Random(1); o = sorted(sum(x for x, _ in k) / sum(n for _, n in k) for k in (r.choices(v, k=len(v)) for _ in range(1000)))
    return sum(x for x, _ in v) / sum(n for _, n in v), o[25], o[974]
say = lambda c: "too few" if c is None else f"{c[0]:+.3f} ({c[1]:+.3f} to {c[2]:+.3f})"
loss = lambda c: c is not None and c[2] < 0 and c[0] <= -.05
mean = lambda q, w: st.mean(off(l, w) for l in q)
SEASON = {"winter": (12, 1, 2), "spring": (3, 4, 5), "summer": (6, 7, 8), "fall": (9, 10, 11)}
def parts(a):
    page = lambda l: TODAY[a] * l["f"] + (1 - TODAY[a]) * l["n"]
    for k, m in SEASON.items(): yield k, lambda l, m=m: l["month"] in m
    for k in ("Northeast", "Southeast", "middle", "West"): yield k, lambda l, k=k: l["region"] == k
    yield "day", lambda l: l["day"]; yield "night", lambda l: not l["day"]; yield "fog", lambda l: l["o"]["fog"]; yield "wind", lambda l: l["o"]["wind"]
    yield "under 0 °C", lambda l: page(l) < 0; yield "0 to 3 °C", lambda l: 0 <= page(l) <= 3; yield "30 °C or more", lambda l: page(l) >= 30; yield "while something falls", lambda l: l["o"]["wet"]
    yield "the 26 places", lambda l: not l["new"]; yield "the 34 new ones", lambda l: l["new"]
def head(): print(f"{DATA}: {len(GRID)} of {len(LOT[DATA])} hours, {len({l['s'] for l in L})} places, {len(L)} cases. Left out: {left or 'none'}")
def choose():
    head(); new = []
    for a in range(7):
        q = [l for l in L if l["a"] == a]; e = {w: mean(q, w) for w in TRY}; now = mean(q, TODAY[a]); w = min(e, key=e.get)
        take = w if now - e[w] >= .02 else TODAY[a]; new.append(take)
        print(f"+{a} h: today's {TODAY[a]:.2f} {now:.3f} °C off; " + ", ".join(f"{w:.2f} {v:.3f}" for w, v in e.items()) + f"; the Blend alone {mean(q, 0):.3f}: {take:.2f}")
    for a in range(1, 7): new[a] = max(TODAY[a], min(new[a], new[a - 1]))
    go = new[0] > TODAY[0]
    print("chosen: " + (", ".join(f"{w:.2f}" for w in new) if go else "today's stay, IT ENDS HERE"))
    if part == "choosing": json.dump({"shares": new, "go_on": go}, open(HERE + "/chosen.json", "w"))
def judge():
    J = json.load(open(HERE + "/chosen.json"))
    if not J["go_on"]: raise SystemExit("it ended with the choice")
    head(); fine = True
    def ask(q, w, a):
        c = draw(q, w, a); bad = []
        print(f"  1. {mean(q, TODAY[a]):.3f} °C off with {TODAY[a]:.2f}, {mean(q, w):.3f} with {w:.2f}: less by {say(c)}, {len(q)} cases")
        for k, f in parts(a):
            s = [l for l in q if f(l)]; d = draw(s, w, a) if s else None
            print(f"  2. {k}: {say(d)}, {len(s)} cases" + (" CLEAR LOSS" if loss(d) else ""))
            if loss(d): bad.append(k)
        worst = min((draw([l for l in q if l["s"] != s], w, a)[0], s) for s in {l["s"] for l in q}); d = draw(q, w, a, True)
        print(f"  3. without {worst[1]}: {worst[0]:+.3f}\n  4. dew point: {say(d)}" + (" CLEAR LOSS" if loss(d) else ""))
        return c[1] > 0 and worst[0] > 0 and not loss(d), bad
    for a, w in enumerate(J["shares"]):
        q = [l for l in L if l["a"] == a]; print(f"\n+{a} HOURS")
        if w == TODAY[a]: print("  today's share"); fine = False; continue
        ok, bad = ask(q, w, a); only = [k for k in bad if k in SEASON]
        if ok and bad and len(only) == len(bad) == 1:
            print(f"  asked again without {only[0]}"); ok, bad = ask([l for l in q if l["month"] not in SEASON[only[0]]], w, a); ok = ok and not bad; note = f" outside {only[0]}"
        else: ok, note = ok and not bad, ""
        fine = fine and ok
        print("  " + (f"PASSES{note}" if ok and fine else "fails" if not ok else "passes for itself, but one before it failed") + ("" if fine else ": today's share stays"))
        print(f"  shown: HRRR alone {mean(q, 1):.3f}, Blend alone {mean(q, 0):.3f}; since May 10: {say(draw([l for l in q if l['late']], w, a))}; the page would differ by 1 °F or more in {100*st.mean(abs((w-TODAY[a])*(l['f']-l['n'])) >= 5/9 for l in q):.0f} of 100")
        if a == 0:
            for s in sorted({l["s"] for l in q}): print(f"    {s}: {say(draw([l for l in q if l['s'] == s], w, a))}")
if __name__ == "__main__":
    f = {"closed": "closed.txt", "choosing": "choosing.txt"}.get(part)
    if part == "closed" and os.path.exists(f"{HERE}/{f}"): raise SystemExit("it was counted already")
    b = io.StringIO()
    with contextlib.redirect_stdout(b): (choose if part == "choosing" else judge)()
    print(b.getvalue())
    if f: open(f"{HERE}/{f}", "w").write(b.getvalue())
