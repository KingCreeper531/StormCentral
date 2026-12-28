"""RULE.md, counted. The reports lie as nov.csv, feb.csv and mar.csv in the folder given (IEM, `data=metar`, routine and special ones)."""
import csv, re, json, bisect, collections as C, datetime as D, random, sys, statistics as st
here = sys.argv[1]
P = json.load(open("pairs.json")); U = D.timezone.utc
W = "DZ|RA|SN|SG|PL|GR|GS|UP|IC"
EV = re.compile(rf"((?:FZ|SH|TS)?(?:{W})+)((?:[BE]\d{{2}}(?:\d{{2}})?)+)")
EVS = re.compile(rf"(?:(?:FZ|SH|TS)?(?:{W})+(?:[BE]\d{{2}}(?:\d{{2}})?)+)+")
def kinds(body):
    o = set()
    for t in body.split()[2:]:
        m = re.fullmatch(rf"[+-]?(?:TS|VCTS)?(?:SH|FZ)?((?:{W})+)(?:BR)?", t)
        if m: o |= {m[1][i:i + 2] for i in range(0, len(m[1]), 2)}
    return o
def load(fn):
    R = C.defaultdict(dict)
    for r in csv.DictReader(open(fn)):
        x = r["metar"] or ""
        body, _, rmk = x.partition(" RMK ")
        if not re.search(r"\bAO2A?\b", rmk) or "PWINO" in rmk: continue
        t = int(D.datetime.strptime(r["valid"], "%Y-%m-%d %H:%M").replace(tzinfo=U).timestamp())
        k = kinds(body)
        broken = bool(k) and not re.search(r"FZ(?:RA|DZ|UP)|\bTS", body) and bool(re.search(r"\s(?:CLR|SKC)\b", body) or not re.search(r"\dSM\b", body))
        ev = []
        for tok in rmk.split():
            if not EVS.fullmatch(tok): continue
            for m in EV.finditer(tok):
                ty = m[1][2:] if m[1][:2] in ("FZ", "SH", "TS") else m[1]
                for be, mm in re.findall(r"([BE])(\d{2,4})", m[2]):
                    e = t - t % 3600 + int(mm[-2:]) * 60
                    if e > t: e -= 3600
                    ev += [(e, be, ty[i:i + 2]) for i in range(0, len(ty), 2)]
        R["K" + r["station"] if len(r["station"]) == 3 else r["station"]][t] = (t, k, ev, broken)
    return {s: [v[t] for t in sorted(v)] for s, v in R.items()}
def hourly(R):
    m = C.Counter(r[0] // 60 % 60 for r in R).most_common(1)[0][0]
    return [r for r in R if abs(r[0] // 60 % 60 - m) <= 1]
def falls(H, T, t):
    i = bisect.bisect_left(T, t)
    if i == len(T) or T[i] - t > 3700: return None
    s = set(H[i][1])
    for e, be, ty in sorted(H[i][2], key=lambda x: -x[0]):
        if e <= t: break
        s.discard(ty) if be == "B" else s.add(ty)
    return bool(s)
BINS = [(0, 15), (15, 30), (30, 45), (45, 60)]
# By day: looks at wet and at dry places, all of them with the hourly report so many minutes old, and those with the airport's word.
def looks(files):
    N = C.defaultdict(C.Counter); pairs = set()
    for fn in files:
        R = load(f"{here}/{fn}.csv")
        for a, b, _ in P:
            for x, y in ((a[0], b[0]), (b[0], a[0])):
                A, B = R.get(x), R.get(y)
                if not A or not B: continue
                H, HB = hourly(A), [r[0] for r in hourly(B)]
                B = [r for r in B if not r[3]]
                if len(H) < 400 or len(HB) < 400: continue
                pairs.add((x, y)); T, TB = [r[0] for r in H], [r[0] for r in B]
                for t in range(T[0] // 600 * 600, T[-1], 600):
                    w = falls(H, T, t); j = bisect.bisect_right(TB, t) - 1; jh = bisect.bisect_right(HB, t) - 1
                    if w is None or j < 0 or jh < 0: continue
                    ph, age, n = (t - HB[jh]) / 60, (t - TB[j]) / 60, N[t // 86400]
                    wet = bool(B[j][1]) and age < 75
                    if 3 <= ph <= 12: n["ref", w] += 1; n["ref wet", w] += wet
                    k = next((k for k in range(j - 1, -1, -1) if TB[j] - TB[k] >= 1200), None)
                    twice = wet and k is not None and TB[j] - TB[k] <= 4500 and bool(B[k][1])
                    kind = "snow" if wet and B[j][1] & {"SN", "SG", "PL", "IC", "GS"} else "rain"
                    for i, (lo, hi) in enumerate(BINS):
                        if lo <= ph < hi: n["at", i, w] += 1
                        if lo <= age < hi and wet:
                            n["one", i, w] += 1; n["one " + kind, i, w] += 1
                            if twice: n["two", i, w] += 1; n["two " + kind, i, w] += 1
    return N, pairs
def share(n, what, i, p):
    try:
        ref = (n["ref wet", False] / n["ref", False]) / (n["ref wet", True] / n["ref", True])
        now = (n[what, i, False] / n["at", i, False]) / (n[what, i, True] / n["at", i, True])
    except ZeroDivisionError: return None
    odds = (1 - p) / p * now / ref
    return 100 / (1 + odds)
random.seed(8)
for half, files in (("November 2025", ["nov"]), ("February and March 2026", ["feb", "mar"])):
    N, pairs = looks(files); days = list(N); total = sum(N.values(), C.Counter())
    print(f"\n{half}: {len(days)} days, {len(pairs)} places")
    draws = [(sum((N[d] for d in random.choices(days, k=len(days))), C.Counter()), min(.9, max(.1, random.gauss(.55, .033)))) for _ in range(1000)]
    for what in ("two", "one", "two rain", "two snow"):
        for i, (lo, hi) in enumerate(BINS):
            o = sorted(x for x in (share(n, what, i, p) for n, p in draws) if x is not None)
            v = share(total, what, i, .55)
            if v is None or len(o) < 900: print(f"  {what} {lo}-{hi}: too few"); continue
            wet = total[what, i, True]; dd = sum(1 for d in days if N[d][what, i, True])
            print(f"  {what} {lo}-{hi} min: {v:.0f} ({o[25]:.0f}-{o[-26]:.0f}) | wet looks {wet} on {dd} days, of all {100 * wet / (wet + total[what, i, False]):.0f}")
