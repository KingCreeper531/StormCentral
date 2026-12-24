"""Two checks on the open days: is the haze really different at the storms used, and does another folding change the number? Argument: 0 or 1."""
from analyze import *
from real import aodmap
s = load("open")
sm, cl = (s.col >= SMOKY).values, (s.col <= CLEAN).values
if sys.argv[1] == "0":
    a = aodmap(s)
    f = np.isfinite(a)
    print(f"storms in smoke: satellite haze over 0.4 at {100 * (a[sm & f] >= .4).mean():.0f}%, under 0.25 at {100 * (a[sm & f] < .25).mean():.0f}%; clean storms: over 0.4 at {100 * (a[cl & f] >= .4).mean():.0f}%")
    P = pairs(s, sm & f, cl & f)
    print("same-day difference in haze at the storms used:", np.average(daily(P, a), weights=[p[4] for p in P]).round(2))
y = ["lmesh", "lfl"][int(sys.argv[1])]
P = pairs(s, sm, cl)
print("other foldings,", y, [pct(summary(P, daily(P, leftover(s, cl, y, AIR, seed=k)), 200)["m"]) for k in (1, 2)])
