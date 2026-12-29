"""RULE-LATER.md, counted: `later.py <folder of get.py>`."""
import json, sys, bisect, statistics as st, collections as C
import count
from count import ci
LEFT = {1: .6, 2: .5, 3: .4, 6: .3}
L = []
for winters, blend in (((2022,), "nbm-2022.json"), ((2023, 2024), "nbm.json")):
    count.WINTERS = winters; F = json.load(open(blend)); now = [l for l in count.looks(F) if l[11] and l[6] == "snow" and l[12] >= .1 and l[7] > 1]
    R = {w: count.load(w) for w in winters}; H = {}
    for w in winters:
        for p in count.P:
            x = p["place"][0]
            if len(R[w].get(x, [])) >= 1000: h = count.hourly(R[w][x]); H[w, x] = (h, [r[0] for r in h])
    for (w, day, x, km, dh, age, kind, tf, A, fell, own, _, mm, t) in now:
        word = "snow" if A <= 1 and (km < 20 or tf <= 3) else "open" if A <= 3 and (km < 20 or tf <= 4) else None
        if not word: continue
        for k in (1, 2, 3, 6):
            f = F.get(str(t + 3600 * k), {}).get(x); h = count.here(*H[w, x], t + 3600 * k)
            if f and h: L.append(dict(w=w, day=day, x=x, word=word, k=k, F=f[0], mm=f[1], T=f[0] + LEFT[k] * (A - tf), off=A - tf, fell=h[0], own=h[1]))
def share(q, kind): return ci([(0, l["day"], l) for l in q], lambda l: l[2]["fell"] == kind)
def text(c): return "-" if not c else f"{c[0]:.0f} ({c[1]:.0f}-{c[2]:.0f})"
for word in ("snow", "open"):
    print(f'\nThe page says "{word}" now; later, where the forecast has rain and something fell:')
    for name, ok in (("W, the snow stays", lambda l: True), ("T, by the heat that is left", lambda l: l["T"] <= 1), ("shown: the hours T leaves out", lambda l: l["T"] > 1)):
        print(" ", name)
        for k in (1, 2, 3, 6):
            q = [l for l in L if l["word"] == word and l["k"] == k and l["mm"] >= .1 and l["F"] > 1 and l["fell"] != "none" and ok(l)]
            by = ", ".join(text(share([l for l in q if l["w"] == w], "snow")).split(" ")[0] for w in (2022, 2023, 2024))
            print(f"    +{k} h: snow {text(share(q, 'snow'))}, rain {text(share(q, 'rain'))}, ice {text(share(q, 'ice'))}; {len(q)} looks, {len({l['day'] for l in q})} days, {len({l['x'] for l in q})} places; winters {by}")
print("\nThe temperature: share left by 2023/24 and 2024/25; error in 2022/23 with it | the page's | the forecast alone")
for k in (1, 2, 3, 6):
    q = [l for l in L if l["k"] == k and l["own"] is not None]; err = lambda s, c: st.mean(abs(l["F"] + c * l["off"] - l["own"]) for l in s)
    a, b = [l for l in q if l["w"] > 2022], [l for l in q if l["w"] == 2022]
    best = min((err(a, c / 10), c / 10) for c in range(11))[1]
    print(f"  +{k} h: {best}; {err(b, best):.2f} | {err(b, LEFT[k]):.2f} | {err(b, 0):.2f}; {len(b)} looks (the two winters: {err(a, best):.2f} | {err(a, LEFT[k]):.2f} | {err(a, 0):.2f}, {len(a)})")
