"""The verdict by RULES.md from compare.py's counts. python final.py COUNTS"""
import pickle, sys
import numpy as np, score

by = pickle.load(open(sys.argv[1], "rb")); N = {"net": .35, "plain": 200, "rate": 100}
say = lambda f, d: "%.0f (%.0f to %.0f)" % (100 * f(sum(d)), *(100 * score.ranges(d, f)))
counts = lambda m, want, g, kind="storm", c=None: list(by.get((kind, m, c or N[m], want, g), {}).values())
places = {"border": ("radar", "border"), "airports": ("storm", "all")}
ok = {}
for place, k in places.items():
    for m in N:
        d = counts(m, *k); s = sum(d); ok[m, place] = score.found(s) >= .6 and score.false(s) <= .4
        print(f"{place:9} {m:5} found {say(score.found, d)} of {s[1]:.0f}, false {say(score.false, d)} of {s[3]:.0f}, both {score.both(s):.3f}  60 and 40: {ok[m, place]}")
    for m in ("plain", "rate"):
        a, b = by["storm", "net", N["net"], *k], by["storm", m, N[m], *k]; d = [np.r_[a[x], b[x]] for x in a]
        f = lambda s: score.both(s[:4]) - score.both(s[4:]); lo, hi = score.ranges(d, f); ok["lead", m, place] = lo > 0
        print(f"{place:9} network ahead of {m}: {f(sum(d)):+.3f} ({lo:+.3f} to {hi:+.3f})")
for g in ("May-Oct", "Nov-Apr", "day", "night", "coast", "highland"):
    d = counts("net", "storm", g); s = sum(d) if d else np.zeros(4)
    print(f"{g:9} " + ("too few to say" if s[1] < 100 or s[3] < 100 else f"found {say(score.found, d)}, false {say(score.false, d)}") + f"  ({s[1]:.0f} reports, {s[3]:.0f} shown)")
for want in ("rain", "steady"):
    d = counts("net", want, "all", "rain", .7); print(f"rain at airports, {want}: found {say(score.found, d)}, false {say(score.false, d)}")
net = all(v for k, v in ok.items() if k[0] in ("net", "lead")); plain = ok["plain", "border"] and ok["plain", "airports"]
print("VERDICT:", "the network is shown" if net else "the plain rule is shown" if plain else "nothing is shown")
