"""
Path 1's storms as they stand now: its own code (tornado-look/v2/chains.py) run on what is known at this minute and nothing else.

The code reads a day's files. So the last hours are laid down as such files in a folder in memory, and only the rows of the
newest ProbSevere file are taken. What a live run computes and what the tests computed can't drift apart that way.
"""
import datetime as dt
import os
import sys

import numpy as np
import orjson
import pandas as pd
import pyarrow as pa
import pyarrow.parquet as pq

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [os.path.join(HERE, "..", "tornado-look", "v2"), os.path.join(HERE, "..", "tornado-look")]
import chains  # noqa: E402
import fetch  # noqa: E402
import objects as O  # noqa: E402

PS_S, LISTS_S = 110 * 60, 4 * 3600  # what the features look back over (100 minutes), and what linking the storms needs
EMPTY = pa.schema([(c, pa.int64() if c == "id" else pa.float32()) for c in fetch.NAMES] + [("t", pa.int64()), ("up", pa.float64()), ("v3", pa.bool_()), ("ring", pa.list_(pa.int16()))])


def probsevere(raw, t, up):
    """One ProbSevere file as a small table, as fetch.py makes it."""
    rows, rings, new = fetch.parse(raw, t, up)
    x = np.array(rows, float).reshape(-1, len(fetch.NAMES))
    cols = {c: x[:, i].astype(np.int64 if c == "id" else np.float32) for i, c in enumerate(fetch.NAMES)}
    n = len(x)
    return pa.table({**cols, "t": np.full(n, int(t)), "up": np.full(n, float(up)), "v3": np.full(n, new), "ring": rings}, schema=EMPTY)


class Now:
    """What is known, and the storms at the newest file. ps: file time → (upload, table); lists: the cells known so far."""

    def __init__(self, folder):
        self.folder, self.ps, self.lists = folder, {}, None
        for f in ("ps", "lists"):
            os.makedirs(f"{folder}/{f}", exist_ok=True)

    def forget(self, now):
        self.ps = {t: v for t, v in self.ps.items() if t > now - PS_S}
        if self.lists is not None:
            self.lists = self.lists[self.lists.t > now - LISTS_S]

    def rows(self, now):
        """The table of the newest ProbSevere file, as chains.py builds it; None without a storm."""
        have = {t: v for t, v in self.ps.items() if v[0] <= now}
        if not have or self.lists is None or not len(self.lists):
            return None
        newest = max(have, key=lambda t: (have[t][0], t))
        day = O.day_of(have[newest][0])
        b = O.begins(day)
        files = [[t, v[0], v[1].num_rows] for t, v in sorted(have.items())]
        meta = {b"files": orjson.dumps(files), b"bad": b"[]"}
        both = pa.concat_tables([v[1] for _, v in sorted(have.items())]).replace_schema_metadata(meta)
        pq.write_table(both, f"{self.folder}/ps/{day}.parquet", compression="none")
        after = dt.date.fromisoformat(day) + dt.timedelta(1)
        pq.write_table(EMPTY.empty_table().replace_schema_metadata({b"files": b"[]", b"bad": b"[]"}), f"{self.folder}/ps/{after}.parquet")
        cells = self.lists[(self.lists.t + chains.LIST_S <= now) & (self.lists.t >= b - 3600)]
        turning = ((cells["rank"] >= chains.RANK) | cells.tvs) & (cells.RANGE <= chains.storms.MAX_RANGE_KM) & cells.NEXRAD.isin(chains.storms.RADARS)
        if not turning.any():  # the usual case in quiet hours; whole days always have one, so chains.py doesn't expect it
            return None
        cells.reset_index(drop=True).to_parquet(f"{self.folder}/lists/{day}.parquet", compression=None)
        t = chains.build(self.folder, day, [])
        if t is None:
            return None
        q = t.to_pandas()
        q = q[q._t == newest]
        return q.reset_index(drop=True) if len(q) else None


def cells(csv):
    """The list's rows as lists.py keeps them."""
    c = pd.read_csv(csv, dtype={"VALID": str}, low_memory=False)
    c["t"] = (pd.to_datetime(c.VALID, format="%Y%m%d%H%M") - pd.Timestamp(0)) // pd.Timedelta(seconds=1)
    c["tvs"], c["rank"] = c.TVS.eq("TVS"), pd.to_numeric(c.MESO, errors="coerce").fillna(0).astype("int8")
    c = c[["t", "NEXRAD", "AZIMUTH", "RANGE", "tvs", "rank", "POSH", "MAX_DBZ", "TOP", "VIL", "DRCT", "SKNT", "LAT", "LON"]]
    return c.apply(lambda s: s if s.name in ("NEXRAD", "tvs", "rank", "t") else pd.to_numeric(s, errors="coerce").astype("float32"))
