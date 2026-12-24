"""
The notification, and the tornadoes that lose the lead.   python extra.py <work> <out folder> <list of days> [<out folder> <list of days>…]

The notification picks from the same cells as the headline (up to 10 km to the side), but also where a warning already covers the
place. Only its rotating ones are counted here; it repeats a storm after 90 minutes, the count here after 30.
"""
import sys

import numpy as np
import pandas as pd
import shapely

import count as C
import tables as T
from rules import RULES


def names(work):
    use = ["EVENT_ID", "STATE", "CZ_NAME"]
    return pd.concat([pd.read_csv(f"{work}/events/{y}.csv.gz", dtype=str, usecols=use) for y in range(2020, 2026)]).set_index("EVENT_ID")


def notes(folder, ds):
    q = T.load(folder, ds, "headlines-0")
    q = q.assign(covered=False)
    print(f"NOTIFICATION, {len(ds)} days, places under a warning included\n{T.HEAD}")
    T.shares(q, ds, {"rotating, today": T.ALL, "  with a TVS (\"be ready to take shelter\")": lambda x: x.tvs, "  TVS under 45 dBZ": lambda x: x.tvs & (x.dbz < 45), "  TVS of 50 dBZ and more": lambda x: x.tvs & (x.dbz >= 50), "  no TVS": lambda x: ~x.tvs})
    for k in ("LEAD", "TOLD"):
        T.shares(T.load(folder, ds, f"headlines-{list(RULES).index(k)}").assign(covered=False), ds, {f"with the rule {k}": T.ALL})


def losers(work, folder, ds, war, who):
    z = T.load(folder, ds, "tornadoes")
    z = z[z["min"].notna() & ~z.covered.fillna(True).astype(bool)]
    z = z.assign(tvs=z.tvs.astype(bool), warned_storm=z.warned_storm.astype(bool))
    lead = set(z[RULES["LEAD"](z).to_numpy(bool)].id)
    plain = z[RULES["TOLD"](z).to_numpy(bool)]
    for i, g in z[~z.id.isin(lead)].groupby("id", sort=False):
        x = g.iloc[0]
        p = plain[plain.id == i]
        over = [w for w in war if w[0] < x.t0 + 1800 and w[1] > x.t0 - 3600 and shapely.contains_xy(w[3], x.lon, x.lat)]
        say = []
        for kind, word in (("TO", "tornado warning"), ("SV", "severe thunderstorm warning")):
            t = [w for w in over if w[2] == kind and w[1] > x.t0]
            if t:
                m = (x.t0 - min(w[0] for w in t)) / 60
                say.append(f"{word} {m:.0f} min before" if m >= 0 else f"{word} {-m:.0f} min AFTER it began")
        w = who.loc[i] if i in who.index else {"STATE": "?", "CZ_NAME": "?"}
        line = f"plain line from {p['min'].max():.0f} min before" if len(p) else "NO plain line"
        ef = "unknown strength" if x.ef < 0 else f"EF{int(x.ef)}"
        print(f"  {pd.Timestamp(x.t0, unit='s'):%Y-%m-%d %H:%M} UTC  {str(w['CZ_NAME']).title()}, {str(w['STATE']).title()}  {ef}; strongest echo {g.dbz.max():.0f} dBZ, top {g.top.max():.0f}; {line}; {', '.join(say) or 'no warning for the spot'}")


if __name__ == "__main__":
    work, *rest = sys.argv[1:]
    war, who = C.warnings(work), names(work)
    for folder, f in zip(rest[::2], rest[1::2]):
        ds = open(f).read().split()
        notes(folder, ds)
        print(f"TORNADOES THAT LOSE THE LEAD, {len(ds)} days")
        losers(work, folder, ds, war, who)
