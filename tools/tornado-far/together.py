"""
Ideas 4 and 5: columns of all radars in one regression, learned on all rows.

  python together.py <work> <days.txt> <joined.parquet> [<network.parquet of the second radar>,<of the extra scans>]
"""
import sys

import numpy as np
import pandas as pd

import base as B
import gate as G

ONE = ["second", "f_vrot", "f_max30", "f_antivrot"]
ALL = ["m_vrot", "h_vrot", "m_max30", "h_max30"]
NET = ["s_net", "s_net30", "s_netmean"]
NEW = ["x_net", "x_net30", "x_netmean"]


def table(work, listed, joined, net=None):
    """Rows of the days (index as in base.storms) with path 1's chance as log odds and the radars put together."""
    d, _ = B.storms(work)
    days = [x for x in B.words(listed)]
    x = pd.concat([pd.read_parquet(f) for f in joined.split(",")])
    d = d[d.day.isin(set(days))]
    x = x.reindex(d.index)
    x["second"] = G.logit(d.second)
    for n in ("vrot", "max30"):
        v = x[[f"{p}_{n}" for p in "fsta"]]
        x[f"m_{n}"], x[f"h_{n}"] = v.mean(axis=1), v.max(axis=1)
    x["others"] = x[["s_vrot", "t_vrot", "a_vrot"]].notna().sum(axis=1)
    if net:
        x = x.join(pd.concat([pd.read_parquet(f) for f in net.split(",")], axis=1))
        if "e_net" in x:
            # The newest look of either kind: path 1's at a volume's start, or an extra scan's.
            young = x.e_netage < d.net_age.fillna(np.inf)
            x["extra"] = young
            x["x_net"] = np.where(young, x.e_net, d.net)
            x["x_net30"] = np.fmax(x.e_net30, d.net_max30)
            x["x_netmean"] = np.nanmean(np.stack([x.e_netmean, d.net_mean30]), 0)
    return d, days, x


def fill(x, cols):
    """The network's words about the second radar are empty where there is none: a flag and zero instead of the middle."""
    x = x[cols].copy()
    for c in cols:
        if c in NET + NEW:
            x[c] = x[c].clip(-20, 20)
    if any(c in NET for c in cols):
        x["has"] = x["s_net"].notna().astype(float)
        m = {c: x[c].median() for c in NET}
        x = x.fillna(m)
    return x.to_numpy(float)


def chance(d, x, cols, c=1.0):
    return G.learn(fill(x, cols), d.right.to_numpy(), d.day.to_numpy(), c=c)


if __name__ == "__main__":
    work, listed, joined, *net = sys.argv[1:]
    d, days, x = table(work, listed, joined, *net)
    y, day = d.right.to_numpy(), d.day.to_numpy()
    begun = y & (d.minutes.to_numpy() <= 0)
    p0, p1, p4 = chance(d, x, ["second"]), chance(d, x, ONE), chance(d, x, ONE + ALL)
    see, other = x.f_vrot.notna().to_numpy(), (x.others > 0).to_numpy()
    kinds = {"idea 1 over path 1, all with a look": (p0, p1, see), "idea 4 over idea 1, rows with another radar": (p1, p4, other), "  of them with an airport radar": (p1, p4, x.a_vrot.notna().to_numpy()), "  of them nearest radar over 100 km": (p1, p4, other & (x.f_km > 100).to_numpy()), "idea 4 over path 1, all with a look": (p0, p4, see)}
    if net:
        p5, p6 = chance(d, x, ONE + NET), chance(d, x, ONE + ALL + NET)
        has = x.s_net.notna().to_numpy()
        if "e_net" not in x:
            raise SystemExit("join-extra first")
        p7, p8 = chance(d, x, ONE + ALL + NEW), chance(d, x, ONE + ALL + NET + NEW)
        ex = x.extra.to_numpy()
        kinds |= {"idea 6 over ideas 1 and 4, rows whose newest look is an extra one": (p4, p7, ex), "  the same, nearest radar over 100 km": (p4, p7, ex & (x.f_km > 100).to_numpy()), "idea 6 over ideas 1, 4 and 5, the same rows": (p6, p8, ex), "everything over path 1, all with a look": (p0, p8, see), "1, 4 and 6 over path 1, all with a look": (p0, p7, see)}
        kinds |= {"idea 5 over idea 1, rows with such a look": (p1, p5, has), "  nearest radar over 100 km": (p1, p5, has & (x.f_km > 100).to_numpy()), "ideas 4 and 5 over idea 1, rows with another radar": (p1, p6, other | has), "ideas 4 and 5 over path 1, all with a look": (p0, p6, see)}
    for name, (p, q, m) in kinds.items():
        for title, k in (("all", m), ("not begun", m & ~begun)):
            print(f"{name}, {title}: {k.sum()} rows, {y[k].sum()} right; {G.gain(p[k], q[k], y[k], day[k], days)}")
