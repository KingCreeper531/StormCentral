"""How often the creeks named rose, and how many that rose were missed. python 4-judge.py FOLDER"""

import sys
import json, datetime as D, re, random, statistics as st

P = sys.argv[1].rstrip("/") + "/"
T = lambda s: D.datetime.fromisoformat(s.replace("Z", "+00:00"))
S = json.load(open(P + "sample.json"))
G = json.load(open(P + "readings.json"))
th = json.load(open(P + "thresholds.json"))
N = json.load(open(P + "nwm.json"))
ix = {w: i for i, w in enumerate(N["want"])}
drop = {}
C = []
TIDAL = re.compile(r"tid(e|al)|\bbay\b|harbor|lake|reservoir|\bres\b|\bdam\b|pool|sound|inlet|ocean|beach|intracoastal|canal|lagoon|gulf", re.I)


def no(w):
    drop[w] = drop.get(w, 0) + 1


for n, e in enumerate(S):
    t = T(e["issue"])
    for l in e["gauges"]:
        g = G[l]
        if not g or not g["obs"]:
            no("no readings")
            continue
        if g["unit"] != "ft" or "tage" not in (g["pname"] or "Stage"):
            no("not a stage: %s %s" % (g["pname"], g["unit"]))
            continue
        if TIDAL.search(g["name"]):
            no("tidal or lake by name")
            continue
        r = g["reach"]
        a = th.get(r)
        if not a or not a["high_water_threshold"]:
            no("no reach or threshold")
            continue
        o = [(T(v), s) for v, s, _ in g["obs"] if s is not None and s > -900]
        b = [x for x in o if t - D.timedelta(hours=1.5) <= x[0] <= t + D.timedelta(minutes=15)]
        w = [x for x in o if t < x[0] <= t + D.timedelta(hours=12)]
        if not b or len(w) < 8 or w[-1][0] < t + D.timedelta(hours=9):
            no("readings with a gap")
            continue
        s0 = b[-1][1]
        top = max(x[1] for x in w)
        q = [N["q"].get(f"{e['run']}|{h}", [None] * len(ix))[ix[r]] for h in range(1, 13)]
        if any(v is None for v in q):
            no("no forecast")
            continue
        H = a["high_water_threshold"]
        rt = D.datetime.strptime(e["run"], "%Y%m%d %H").replace(tzinfo=D.timezone.utc)
        A = max(q) >= H and max(q) >= 1.25 * q[0]
        on = next((h for h in range(1, 12) if q[h] >= 2 * q[h - 1] and q[h - 1] > 0 and max(q[h : h + 7]) >= H), None)
        B = on is not None and a["strm_order"] <= 4
        f = (g["flood"] or {}).get("minor", {}).get("stage")
        f = f if f and f > 0 else None
        start = next((x[0] for x in w if x[1] >= s0 + 1), None)
        C.append(
            dict(
                ev=n,
                l=l,
                name=g["name"],
                order=a["strm_order"],
                rise=top - s0,
                rose=top - s0 >= 2,
                crossed=bool(f and s0 < f <= top),
                A=A,
                B=B,
                t=rt + D.timedelta(hours=on + 1) if on is not None else None,
                start=start,
                ratio=max(q) / H,
                q=q,
            )
        )
print("left out", drop)
print("cases", len(C), "warnings", len({c["ev"] for c in C}), "rose", sum(c["rose"] for c in C), "crossed flood stage", sum(c["crossed"] for c in C))


def pct(a, b):
    return f"{a}/{b}" + (f" = {100 * a / b:.0f}%" if b else "")


def judge(k, C=C):
    n = [c for c in C if c[k]]
    r = [c for c in C if c["rose"]]
    x = [c for c in C if c["crossed"]]
    return n, r, x


for k in "AB":
    n, r, x = judge(k)
    base = sum(c["rose"] for c in C) / len(C)
    print(
        f"RULE {k}: named {len(n)} in {len({c['ev'] for c in n})} warnings; rose {pct(sum(c['rose'] for c in n), len(n))} (all gauges {100 * base:.0f}%); of risers named {pct(sum(c[k] for c in r), len(r))}; of crossings named {pct(sum(c[k] for c in x), len(x))}"
    )
    evs = sorted({c["ev"] for c in C})
    by = {v: [c for c in C if c["ev"] == v] for v in evs}
    p = []
    q = []
    random.seed(1)
    for _ in range(2000):
        s = [c for v in random.choices(evs, k=len(evs)) for c in by[v]]
        a = [c for c in s if c[k]]
        b = [c for c in s if c["rose"]]
        if a and b:
            p.append(sum(c["rose"] for c in a) / len(a))
            q.append(sum(c[k] for c in b) / len(b))
    ci = lambda v: "%.0f-%.0f%%" % (100 * sorted(v)[int(0.025 * len(v))], 100 * sorted(v)[int(0.975 * len(v))])
    if p:
        print("   95% ranges, resampling whole warnings: rose", ci(p), " found", ci(q))
e = [abs((c["t"] - c["start"]).total_seconds()) / 3600 for c in C if c["B"] and c["start"]]
if e:
    print("start of rise, B: median error", round(st.median(e), 1), "h, n", len(e))
print("-- information only")
for lab, f in (("order<=4", lambda c: c["order"] <= 4), ("order>4", lambda c: c["order"] > 4)):
    s = [c for c in C if f(c)]
    print(lab, len(s), "rose", sum(c["rose"] for c in s), "A named", sum(c["A"] for c in s), "hit", sum(c["A"] and c["rose"] for c in s))
big = [c for c in C if c["rise"] >= 6]
print("rose 6 ft or more:", len(big), "named A", sum(c["A"] for c in big), "B", sum(c["B"] for c in big))
for c in sorted(C, key=lambda c: -c["rise"])[:14]:
    print(f"  +{c['rise']:.1f} ft order {c['order']:.0f} A={c['A']} B={c['B']} peak/threshold {c['ratio']:.2f} {c['name']}")
json.dump(C, open(P + "cases.json", "w"), default=str)
