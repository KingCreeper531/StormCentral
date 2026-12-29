"""One line for each station and moment, by RULE.md; `python cases.py open|closed` writes cases-<which>.npz"""
import bisect, collections as C, csv, os, datetime as D, glob, json, math, re, sys
import numpy as np
U = D.timezone.utc; S = json.load(open("sites.json")); R = [r for r in json.load(open("radars.json")) if r[0][0] == "K"]
W = "DZ|RA|SN|SG|PL|GR|GS|UP|IC"
EV = re.compile(rf"((?:FZ|SH|TS)?(?:{W})+)((?:[BE]\d{{2}}(?:\d{{2}})?)+)"); EVS = re.compile(rf"(?:(?:FZ|SH|TS)?(?:{W})+(?:[BE]\d{{2}}(?:\d{{2}})?)+)+")
def km(a, b, c, d): p = math.radians; x = math.sin(p(c - a) / 2) ** 2 + math.cos(p(a)) * math.cos(p(c)) * math.sin(p(d - b) / 2) ** 2; return 12742 * math.asin(math.sqrt(x))
def beam(la, lo, el): return min((d * math.sin(math.radians(.5)) + d * d / (2 * 4 / 3 * 6371) + (e - el) / 1000, d) for _, a, b, e in R for d in [km(la, lo, a, b)] if d < 460)
B = [beam(s[1], s[2], s[3] or 0) for s in S]
NEAR = [[j for j, u in enumerate(S) if j != i and abs(u[1] - s[1]) < .4 and abs(u[2] - s[2]) < .6 and km(s[1], s[2], u[1], u[2]) <= 40] for i, s in enumerate(S)]
NEAR = [sorted(n, key=lambda j: km(S[i][1], S[i][2], S[j][1], S[j][2])) for i, n in enumerate(NEAR)]
def kinds(body):
    o = set()
    for t in body.split()[2:]:
        m = re.fullmatch(rf"[+-]?(?:TS|VCTS)?(?:SH|FZ)?((?:{W})+)(?:BR)?", t)
        if m: o |= {m[1][i:i + 2] for i in range(0, len(m[1]), 2)}
    return o
def load(f):
    o = C.defaultdict(dict)
    for r in csv.DictReader(open(f)):
        x = r["metar"] or ""; body, _, rmk = x.partition(" RMK ")
        if not re.search(r"\bAO2A?\b", rmk) or "PWINO" in rmk: continue
        t = int(D.datetime.strptime(r["valid"], "%Y-%m-%d %H:%M").replace(tzinfo=U).timestamp()); k = kinds(body)
        broken = bool(k) and not re.search(r"FZ(?:RA|DZ|UP)|\bTS", body) and bool(re.search(r"\s(?:CLR|SKC)\b", body) or not re.search(r"\dSM\b", body)); ev = []
        for tok in rmk.split():
            if not EVS.fullmatch(tok): continue
            for m in EV.finditer(tok):
                ty = m[1][2:] if m[1][:2] in ("FZ", "SH", "TS") else m[1]
                for be, mm in re.findall(r"([BE])(\d{2,4})", m[2]):
                    e = t - t % 3600 + int(mm[-2:]) * 60; e -= 3600 * (e > t); ev += [(e, be, ty[i:i + 2]) for i in range(0, len(ty), 2)]
        p = re.search(r"\bP(\d{4})\b", rmk); o[r["station"]][t] = (t, k, ev, broken, int(p[1]) if p else 0)
    return {s: [v[t] for t in sorted(v)] for s, v in o.items()}
def falls(H, T, t):
    """What falls at minute t (a set), by the hourly report after it; None without one."""
    i = bisect.bisect_left(T, t)
    if i == len(T) or T[i] - t > 3720 or H[i][3]: return None
    s = set(H[i][1])
    for e, be, ty in sorted(H[i][2], key=lambda x: -x[0]):
        if e <= t: break
        s.discard(ty) if be == "B" else s.add(ty)
    return s
if __name__ == "__main__":
    out = []; gone = C.Counter()
    for o in json.load(open("days.json")):
        if o["closed"] != (sys.argv[1] == "closed") or not os.path.exists(f"m/{o['day']}.csv"): continue
        Q = load(f"m/{o['day']}.csv"); G = {}
        for s, r in Q.items():
            m = C.Counter(x[0] // 60 % 60 for x in r).most_common(1)[0][0]; h = [x for x in r if abs(x[0] // 60 % 60 - m) <= 1]
            if len(h) >= 20: G[s] = (h, [x[0] for x in h], [x for x in r if not x[3]])
        for f in sorted(glob.glob(f"x/{o['day']}T*.json")):
            d = json.load(open(f)); wd = json.load(open("w" + f[1:])); t = int(D.datetime.fromisoformat(d["t"]).replace(tzinfo=U).timestamp()); fc = d["hrrr"]; k = fc["slot"]; last = {}
            for s, (h, T, r) in G.items():
                q = [x for x in r if t - 3600 <= x[0] <= t - 300]; last[s] = bool(q[-1][1]) if q else None
            for i, s in enumerate(S):
                if s[0] not in G: gone["no reports"] += 1; continue
                h, T, _ = G[s[0]]; w = falls(h, T, t)
                if w is None: gone["no next report"] += 1; continue
                p = [x[i] for x in d["dbz"]]
                if any(x is None for x in p): gone["no radar cover"] += 1; continue
                near = any(falls(h, T, t + n) for n in (-600, -300, 300, 600)) or bool(w); j = bisect.bisect_left(T, t)
                out.append([t, i, bool(w), bool(w & {"SN", "SG", "PL", "IC", "GS"}), near, h[j][4], *[y for x in p for y in x], d["rqi"][i], B[i][0], B[i][1], fc["mm"][k][i], max(m[i] for m in fc["mm"]), fc["tempC"][i], fc["tempC"][i] - fc["dewC"][i], any(last.get(S[j][0]) for j in NEAR[i]), bool(last[s[0]]), *wd[i], next((1 if last[S[j][0]] else 2 for j in NEAR[i] if last.get(S[j][0]) is not None), 0)])
    a = np.array(out, float); np.savez_compressed(f"cases-{sys.argv[1]}.npz", a=a); print(a.shape, dict(gone), "stations", len(set(a[:, 1])), "days", len(set(a[:, 0] // 86400)))
