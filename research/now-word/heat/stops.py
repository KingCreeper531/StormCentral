"""How long after the last rain or snow at the airport (within 20 km) its number still beats the forecast. Asked after the count, so that the number doesn't jump back: shown."""
import heat
from heat import *
W = {}
for m in (1, 4, 7, 10):
    for s, v in load(m).items(): W[s, m] = ([r[0] for r in v if r[2]])
near = {p["place"][0]: p["near"] for p in P}
def since(l):
    t = l["t"]; w = W.get((l["s"], l["m"]), []); j = bisect.bisect_right(w, t) - 1
    return (t - w[j]) / 60 if j >= 0 else 1e9
q = [l for l in L if not l["wet"] and not (l["x"] == "KJVY" and l["m"] == 7)]
for lo, hi in ((0, 60), (60, 120), (120, 180), (180, 360), (360, 1e10)):
    s = [l for l in q if lo <= since(l) < hi]
    print(f"dry report, last rain or snow {lo}-{hi} min ago: F {st.mean(err(l, 'F') for l in s):.2f} C {st.mean(err(l, 'C') for l in s):.2f}; C less by {ci(s, lambda l: err(l, 'F') - err(l, 'C'))}; half of it by {ci(s, lambda l: err(l, 'F') - abs(l['F'] + l['off'] / 2 - l['own']))} n={len(s)}")
print("As built: whole up to 2 hours after the last rain or snow, then less by and by until 6 hours after")
share = lambda l: 1 if l["wet"] else max(0, min(1, (360 - since(l)) / 240))
s = [l for l in L if share(l) > 0 and not (l["x"] == "KJVY" and l["m"] == 7)]; built = lambda l: abs(l["F"] + share(l) * l["off"] - l["own"])
for label, ms in (("all", (1, 4, 7, 10)), ("January", (1,)), ("April", (4,)), ("July", (7,)), ("October", (10,))):
    k = [l for l in s if l["m"] in ms]; print(f"  {label}: {st.mean(err(l, 'F') for l in k):.2f}, as built {st.mean(map(built, k)):.2f}, less by {ci(k, lambda l: err(l, 'F') - built(l))} n={len(k)}, {100 * len(k) / sum(l['m'] in ms for l in L):.0f} of 100 looks")
for i, (k, left) in enumerate(((1, .6), (2, .5), (3, .4), (6, .3))):
    h = [(l["day"], l["after"][i][1], l["after"][i][2], share(l) * left * l["off"]) for l in s if l["after"] and l["after"][i][2] is not None]
    print(f"  +{k} h: {st.mean(abs(f - o) for _, f, o, _ in h):.2f}, with {left} of it less by {ci([dict(day=d, v=abs(f - o) - abs(f + c - o)) for d, f, o, c in h], lambda l: l['v'])}")
print("  steps of the number from one look to the next 20 minutes later, 2 °C or more, of 100:")
N2 = C.defaultdict(dict)
for l in L: N2[l["x"], l["t"] // 3600][l["late"]] = l
for name, f in (("forecast", lambda l: l["F"]), ("as built", lambda l: l["F"] + share(l) * l["off"]), ("as reported", lambda l: l["A"])):
    d = [abs(f(v[b]) - f(v[a])) for v in N2.values() for a, b in ((10, 30), (30, 50)) if a in v and b in v and (share(v[a]) or share(v[b]))]; print(f"    {name}: {100 * sum(x >= 2 for x in d) / len(d):.1f}, mean {st.mean(d):.2f}")
