"""Whole days: of 100 marks, how many had a tornado of that storm begin within 30 minutes? Every day counts with its weight."""
import numpy as np
import pandas as pd

from sets import STRONG, line
from tracks import chain

AHEAD = 1800


def series(o, tor, day):
    """Storm rows that can be judged, with rotation of the last 10 minutes and the storm's next tornado."""
    o = o.copy()
    o["rot"] = o.groupby("id").p98ll.transform(lambda x: x.rolling(5, min_periods=1).max())
    o["pt"] = o.groupby("id").probtor.transform(lambda x: x.rolling(5, min_periods=1).max())
    par = line(o)
    nxt, tid = np.full(len(o), np.inf), np.full(len(o), "", object)
    if len(tor):
        for r in tor[tor.id >= 0].sort_values("t", ascending=False).itertuples():
            k = np.isin(o.id.values, chain(r.id, par)) & (o.t.values < r.t)
            nxt[k], tid[k] = r.t - o.t.values[k], str(r.event)
    o["next"], o["tid"], o["day"] = nxt, tid, day["day"]
    o["weight"], o["block"], o["stratum"] = day["weight"], day["block"], day["stratum"]
    # Clock and radar only: no lightning needed to be judged except its history.
    return o.loc[o.judged, ["day", "block", "stratum", "weight", "id", "step", "rot", "pt", "start", "inside", "sig", "next", "tid", "n", "lat", "lon", "beam"]]


def marks(s, on, rearm=15):
    """Rows where a mark is set: the condition holds and the storm had none in the 30 minutes before."""
    k = np.flatnonzero(on)
    keep, last = [], {}
    g, st = (s.day + s.id.astype(str)).values, s.step.values
    for i in k:
        if st[i] - last.get(g[i], -999) >= rearm:
            keep.append(i)
            last[g[i]] = st[i]
    return np.array(keep, int)
