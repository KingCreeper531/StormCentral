"""What was chosen for a warned storm's path on set A, read once on B: python check_path.py <folder> <A|B>      The claims: RULES-PATH.md, last part."""
import sys

import numpy as np
import pandas as pd

import count_path as C
from count import Drawn

V, WIDE = "at45", [8, 0.2]


def main(w, sets):
    q, cones = C.load(w, sets)
    q = q[q.event != "Snow Squall Warning"].reset_index(drop=True)
    D = Drawn(q.day.unique())
    each = lambda x, yes: f"{100 * pd.Series(np.asarray(yes, float)).groupby(x.w.to_numpy()).mean().mean():.0f}"
    say = lambda what, want, x, yes: print(f"| {what} | {want} | {len(x)}, {x.w.nunique()} | {D.share(x.day, yes)} | {each(x, yes)} |")
    print(f"Set {sets}, without snow squalls: {q.w.nunique()} warnings at {q.day.nunique()} moments\n\n| Claim | Has to be | Towns, warnings | Of 100 | Each warning the same |\n|---|---|---|---|---|")
    p = q[q.named.notna()]
    y = p[p[V] <= p.named + 30]
    n = y.named.round()
    print("| **The time alone comes too late:** 5 minutes or more before it, or there already, where the storm came | | | | |")
    say("told 6 to 60 min", "more than 10", y[n > 5], (y[V] <= y.named - 5)[n > 5])
    print("| **\"Any minute\" up to 15, then \"from about\" 15 minutes before the time:** not there before that | | | | |")
    say("told 16 to 30 min", "90 or more", y[n.between(16, 30)], (y[V] >= y.named - 15)[n.between(16, 30)])
    say("told 31 to 60 min", "90 or more", y[n > 30], (y[V] >= y.named - 15)[n > 30])
    q = q[q.inside]
    hit = q[V] <= np.minimum(q.left, 60)
    print("| **A town in the outline that isn't named isn't safer:** reached before the warning's end | | | | |")
    a, b = q.named.isna(), q.named.notna()
    say("not named", "at least as many as named", q[a], hit[a])
    say("named", "", q[b], hit[b])
    k = cones.index(WIDE)
    wide = pd.Series([r[k] is not None for r in q.cone], q.index)
    print("| **8 km to each side and behind instead of 1.5 km:** names, of the towns in the outline that were reached | | | | |")
    say("as now", "", q[hit], b[hit])
    say("8 km", "at least 15 more", q[hit], wide[hit])
    print("| and of the towns it names in the outline, never reached | | | | |")
    say("as now", "", q[b], ~hit[b])
    say("8 km", "not more than now", q[wide], ~hit[wide])
    print("| shown: 8 km, towns reached later than right now | | | | |")
    late = hit & (q[V] > 0)
    say("as now", "", q[late], b[late])
    say("8 km", "", q[late], wide[late])


if __name__ == "__main__":
    main(*sys.argv[1:])
