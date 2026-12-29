"""RULE-HOLD.md, counted: `hold.py <folder of get.py>`."""
import csv, glob, io, contextlib, statistics as st, sys
with contextlib.redirect_stdout(io.StringIO()): import heat
K = {}
for m in (1, 4, 7, 10):
    for fn in sorted(glob.glob(f"{heat.RAW}/m-2024-{m:02}-*.csv")):
        for r in csv.DictReader(open(fn)):
            k = heat.snow.kinds((r["metar"] or "").partition(" RMK ")[0])
            if k: K["K" + r["station"], heat.snow.stamp(r["valid"], "%Y-%m-%d %H:%M")] = k
def word(l, k):
    F, A = l["F"], l["A"]; own = "rain" if F > 1 else "snow"
    if "FZ" in k: return "ice" if A <= .56 else own
    if k & heat.snow.SNOW: return "snow" if F <= 2 or A <= 1 else "open" if A <= 3 else own
    return "rain" if F > .5 else own
def held(l, w):
    F, C = l["F"], l["C"]
    return max(C, min(F, .56)) if w == "rain" else min(C, max(F, .56)) if w == "ice" else min(C, max(F, 3))
q = []
for l in heat.L:
    # The report's time: its age is in minutes.
    k = K.get((l["s"], round(l["t"] - l["age"] * 60)))
    if not l["wet"] or not k or abs(l["off"]) > 8: continue
    l["w"] = word(l, k); l["H"] = held(l, l["w"]); q.append(l)
show = lambda s: " | ".join(f"{st.mean(abs(l[x] - l['own']) for l in s):.2f}" for x in "FCH")
for name, ms in (("all", (1, 4, 7, 10)), ("January", (1,)), ("April", (4,)), ("July", (7,)), ("October", (10,))):
    s = [l for l in q if l["m"] in ms]
    print(f"{name}: F | C | H {show(s)}; H less than F by {heat.ci(s, lambda l: heat.err(l, 'F') - heat.err(l, 'H'))}; H above C by {heat.ci(s, lambda l: heat.err(l, 'H') - heat.err(l, 'C'))}; n={len(s)}")
for w in ("rain", "snow", "open", "ice"):
    s = [l for l in q if l["w"] == w]; h = [l for l in s if abs(l["H"] - l["C"]) > .01]
    print(f"{w}: {len(s)} looks, {len(h)} held" + (f", {len({l['day'] for l in h})} days; those: F | C | H {show(h)}" if h else ""))
