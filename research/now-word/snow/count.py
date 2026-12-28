"""RULE.md, counted: `count.py <folder of get.py>`."""
import csv, re, json, glob, os, bisect, collections as C, datetime as D, random, sys, statistics as st
raw = sys.argv[1]
WINTERS = tuple(int(a) for a in sys.argv[2:]) or (2023, 2024)
P = json.load(open("places.json")); U = D.timezone.utc
W = "DZ|RA|SN|SG|PL|GR|GS|UP|IC"
EV = re.compile(rf"((?:FZ|SH|TS)?(?:{W})+)((?:[BE]\d{{2}}(?:\d{{2}})?)+)")
EVS = re.compile(rf"(?:(?:FZ|SH|TS)?(?:{W})+(?:[BE]\d{{2}}(?:\d{{2}})?)+)+")
SNOW = {"SN", "SG", "PL", "IC", "GS"}
def split(s): return {s[i:i + 2] for i in range(0, len(s), 2)}
def kinds(body):
    o = set()
    for t in body.split()[2:]:
        m = re.fullmatch(rf"[+-]?(?:TS)?(SH|FZ)?((?:{W})+)(?:BR)?", t)
        if m: o |= split(m[2]) | ({"FZ"} if m[1] == "FZ" else set())
    return o
def temp(x):
    m = re.search(r" T([01])(\d{3})[01]\d{3}\b", x)
    if m: return (-1 if m[1] == "1" else 1) * int(m[2]) / 10
    m = re.search(r" (M?)(\d\d)/(?:M?\d\d)? ", x)
    return (-1 if m[1] else 1) * int(m[2]) if m else None
def stamp(s, f): return int(D.datetime.strptime(s, f).replace(tzinfo=U).timestamp())
def load(winter):
    R = C.defaultdict(dict)
    names = [f"{winter}-11", f"{winter}-12"] + [f"{winter + 1}-0{m}" for m in (1, 2, 3)]
    for fn in sorted(f for n in names for f in glob.glob(f"{raw}/m-{n}-*.csv")):
        for r in csv.DictReader(open(fn)):
            x = r["metar"] or ""
            body, _, rmk = x.partition(" RMK ")
            if not re.search(r"\bAO2A?\b", rmk) or "PWINO" in rmk: continue
            t = stamp(r["valid"], "%Y-%m-%d %H:%M"); k = kinds(body)
            broken = bool(k) and not re.search(r"FZ(?:RA|DZ|UP)|\bTS", body) and bool(re.search(r"\s(?:CLR|SKC)\b", body) or not re.search(r"\dSM\b", body))
            ev = []
            for tok in rmk.split():
                if not EVS.fullmatch(tok): continue
                for m in EV.finditer(tok):
                    fz, ty = m[1][:2] == "FZ", m[1][2:] if m[1][:2] in ("FZ", "SH", "TS") else m[1]
                    for be, mm in re.findall(r"([BE])(\d{2,4})", m[2]):
                        e = t - t % 3600 + int(mm[-2:]) * 60
                        if e > t: e -= 3600
                        ev += [(e, be, x) for x in split(ty) | ({"FZ"} if fz else set())]
            R["K" + r["station"]][t] = (t, k, ev, broken, temp(x), "TS" in body.partition(" ")[2])
    return {s: [v[t] for t in sorted(v)] for s, v in R.items()}
def hourly(R):
    m = C.Counter(r[0] // 60 % 60 for r in R).most_common(1)[0][0]
    return [r for r in R if abs(r[0] // 60 % 60 - m) <= 1]
def here(H, T, t):
    """What falls at the place at that minute, and its temperature."""
    i = bisect.bisect_left(T, t)
    if i == len(T) or i == 0 or T[i] - t > 3700 or t - T[i - 1] > 3700: return None
    s = set(H[i][1])
    for e, be, ty in sorted(H[i][2], key=lambda x: -x[0]):
        if e <= t: break
        s.discard(ty) if be == "B" else s.add(ty)
    a, b = H[i - 1][4], H[i][4]
    warm = None if a is None or b is None else a + (b - a) * (t - T[i - 1]) / (T[i] - T[i - 1])
    s2 = s - {"FZ"}
    return ("none" if not s2 else "ice" if "FZ" in s else "snow" if s2 & SNOW else "rain"), warm
KM = [(0, 10), (10, 20), (20, 30), (30, 41)]; DH = [(0, 100), (100, 250), (250, 501)]; AGE = [(0, 30), (30, 61)]
def looks(blend=None):
    """All looks, or with `blend` (nbm.json: hour > place > °C, mm) those with a forecast, and what it said."""
    out = []
    for winter in WINTERS:
        R = load(winter)
        for p in P:
            x = p["place"][0]
            if x not in R or len(R[x]) < 1000: continue
            H = hourly(R[x]); T = [r[0] for r in H]
            N = [(s, km, dh, B, [r[0] for r in B]) for s, km, dh in p["near"] for B in [[r for r in R.get(s, []) if not r[3]]] if B]
            for t in range(T[0] // 600 * 600, T[-1], 600):
                full = (t + 1800) // 3600 * 3600
                f = blend and blend.get(str(full), {}).get(x)
                if blend and not f: continue
                got = []
                for s, km, dh, B, TB in N:
                    j = bisect.bisect_right(TB, t) - 1
                    if j >= 0 and t - TB[j] <= 3600: got.append((km, dh, (t - TB[j]) / 60, B[j]))
                if not got: continue
                wet = next((g for g in got if g[3][1] and not g[3][5] and "FZ" not in g[3][1] and g[3][4] is not None), None)
                if not wet and t % 3600: continue
                g = wet or got[0]
                w, (tf, mm) = here(H, T, t), f or (None, None)
                if w is None: continue
                km, dh, age, r = g
                if r[4] is None: continue
                kind = None if not wet else "snow" if r[1] & SNOW else "rain"
                out.append((winter, t // 86400, x, km, dh, age, kind, tf, r[4] + .0065 * dh, w[0], w[1], t % 3600 == 0, mm, full))
    return out
def ci(q, yes):
    """Share of `yes` in q, with its range by days."""
    by = C.defaultdict(lambda: [0, 0])
    for l in q: by[l[1]][0] += yes(l); by[l[1]][1] += 1
    v = list(by.values())
    if not v: return None
    random.seed(1)
    o = sorted(sum(a for a, _ in s) / sum(b for _, b in s) for s in (random.choices(v, k=len(v)) for _ in range(1000)))
    return 100 * sum(a for a, _ in v) / sum(b for _, b in v), 100 * o[25], 100 * o[974], len(q), len(v)
def line(name, q, yes):
    s = []
    for winter in WINTERS:
        c = ci([l for l in q if l[0] == winter], yes)
        s.append("-" if not c else f"{c[0]:.0f} ({c[1]:.0f}-{c[2]:.0f}) of {c[3]} looks, {c[4]} days")
    print(f"  {name}: " + " | ".join(s))
if __name__ == "__main__":
    L = looks(json.load(open("nbm.json"))); print(len(L), "looks,", len({l[2] for l in L}), "places. Winters 2023/24 | 2024/25. In 100.")
    snow = lambda l: l[9] == "snow"; falls = lambda l: l[9] != "none"
    def asked(title, q):
        print(f"\n{title}\n beside a wet forecast, snow where something fell at the place:"); w = [l for l in q if falls(l) and l[12] >= .1]
        line("all", w, snow)
        line("rain alone", w, lambda l: l[9] == "rain"); line("freezing rain", w, lambda l: l[9] == "ice")
        for lo, hi in KM: line(f"{lo}-{hi} km", [l for l in w if lo <= l[3] < hi], snow)
        for lo, hi in DH: line(f"{lo}-{hi} m apart", [l for l in w if lo <= abs(l[4]) < hi], snow)
        line("airport 150 m higher or more", [l for l in w if l[4] >= 150], snow)
        for lo, hi in AGE: line(f"{lo}-{hi} min old", [l for l in w if lo <= l[5] < hi], snow)
        q = [l for l in q if l[12] < .1]; print(" beside a dry forecast, anything fell at the place:"); line("all", q, falls); line("snow", q, snow)
        for lo, hi in KM: line(f"{lo}-{hi} km", [l for l in q if lo <= l[3] < hi], falls)
    S = [l for l in L if l[6] == "snow"]
    asked("1. Asked: forecast above 1, airport up to 1", [l for l in S if l[7] > 1 and l[8] <= 1])
    asked("1a. Forecast above 2, airport up to 1", [l for l in S if l[7] > 2 and l[8] <= 1])
    asked("1b. Forecast 1 to 2, airport up to 1", [l for l in S if 1 < l[7] <= 2 and l[8] <= 1])
    asked("2a. Forecast above 2, airport 1 to 2", [l for l in S if l[7] > 2 and 1 < l[8] <= 2])
    asked("2b. Forecast above 2, airport above 2", [l for l in S if l[7] > 2 and l[8] > 2])
    asked("3. Believed today: forecast up to 1", [l for l in S if l[7] <= 1])
    asked("3b. Believed today, though the airport is above 1: forecast up to 1", [l for l in S if l[7] <= 1 and l[8] > 1])
    asked("4. The other way: airport rain above 2, forecast 0 or less", [l for l in L if l[6] == "rain" and l[7] <= 0 and l[8] > 2])
    print("\n5. The number: degrees C from the place's own at the full hours (mean): forecast, airport | 2 or more apart: airport nearer, of 100")
    Q = [l for l in L if l[11] and l[10] is not None]
    for lo, hi in KM + [(0, 41)]:
        q = [l for l in Q if lo <= l[3] < hi]
        if not q: continue
        print(f"  {lo}-{hi} km: {st.mean(abs(l[7] - l[10]) for l in q):.2f}, {st.mean(abs(l[8] - l[10]) for l in q):.2f} ({len(q)})")
        line("  airport nearer", [l for l in q if abs(l[7] - l[8]) >= 2], lambda l: abs(l[8] - l[10]) < abs(l[7] - l[10]))
        w = [l for l in q if l[6]]
        if w: print(f"    while it rains or snows at the airport: {st.mean(abs(l[7] - l[10]) for l in w):.2f}, {st.mean(abs(l[8] - l[10]) for l in w):.2f} ({len(w)})")
