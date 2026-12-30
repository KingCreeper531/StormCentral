"""
Try 2 (TRY-2.md): the pictures of the days that another machine has read. Only those that try 2 needs are read again, by the frozen reader's own parts
(radar-only/read.py), and each has to be the same as the first one, bit by bit.

  python try2_again.py stand <teach-pictures-2.parquet> <looks>          <day>.parquet as read.py leaves them, with the checksum (bytes) in place of the picture
  (then: try2_rows.py day …)
  python try2_again.py read <out of try2_rows.py day> <rows> <first> <looks> <to> [days.txt]      <to>/<day>.parquet: storm, site, start, a, same
  python try2_again.py put <looks> <to>                                  puts them in; refuses if one isn't the same
"""
import hashlib
import json
import os
import sys
import time
import zlib
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor

import numpy as np
import pandas as pd

KEY = ["storm", "site", "start"]
digest = lambda b: hashlib.sha256(b).hexdigest()[:16]


def site(a):
    """near_site of read.py, as far as picture A."""
    import read as V

    day, s, d, todo, script = a
    out, bad, size, name = [], [], 0, V.scan.SITES[s]
    dec, row = V.F.radar.Decoder(script), {i: r for i, r in zip(d.index, d.itertuples())}
    with ThreadPoolExecutor(3) as ex:
        ahead = [ex.submit(V.F.fetch, j[1], whole=False) for j in todo[:3]]
        for n, (k, key, cells) in enumerate(todo):
            if n + 3 < len(todo):
                ahead.append(ex.submit(V.F.fetch, todo[n + 3][1], whole=False))
            try:
                v = ahead[n].result()
                ahead[n] = None
                size += v.size
                ask = []
                for i in cells:
                    az, far = V.scan.bearing(V.scan.SLAT[s], V.scan.SLON[s], *V.moved(row[i], k + 30, True))
                    ask.append((float(az), int(far * 1000)))
                records = v.first()
                info, x = dec(v.head, records, [None, None], ask, (), "app")
                if x is None and info.get("why") == "more":
                    v = V.F.fetch(key) or v
                    size, records = size + v.size, v.first()
                    info, x = dec(v.head, records, [None, None], ask, (), "app")
                for last in (8, 99):
                    if x is None and info.get("why") == "more":
                        records = v.first(last)
                        info, x = dec(v.head, records, [None, None], ask, (), "app")
                if x is None:
                    raise ValueError(info.get("why"))
                for i, (az, m), z in zip(cells, ask, x):
                    out.append(dict(storm=int(row[i].storm), site=name, start=k, a=zlib.compress(V.A.square(z, az, m, row[i].east, row[i].north).tobytes(), 1)))
            except Exception as e:
                bad.append(f"{key}: {type(e).__name__} {e}"[:120])
                if dec.p.poll() is not None:
                    dec = V.F.radar.Decoder(script)
    dec.close()
    return out, size, bad


def needed(folder):
    """The looks of the rows that teach or are judged: by day."""
    import try2_rows as Q

    days = sorted(f[:-8] for f in os.listdir(folder) if f.endswith(".parquet"))
    d = pd.concat([pd.read_parquet(f"{folder}/{x}.parquet") for x in days], ignore_index=True)
    d["learn"], _ = Q.drawn(d)
    d = d[(d.learn | ((d.without >= Q.NEAR_MARKS) & (d.y >= 0))) & (d.l0 >= 0)]
    return {f: np.unique(z[z >= 0]) for f, g in d.groupby("file") for z in [g[["l0", "l1", "l2"]].to_numpy()]}


if __name__ == "__main__":
    what, *a = sys.argv[1:]
    if what == "stand":
        t = pd.read_parquet(a[0])
        os.makedirs(a[1], exist_ok=True)
        t["a"] = [x.encode() if isinstance(x, str) and x else None for x in t["sum"]]
        for x, g in t.groupby("day"):
            g.drop(columns="sum").reset_index(drop=True).to_parquet(f"{a[1]}/{x}.parquet", index=False)
        print(t.day.nunique(), "days", t.a.notna().sum(), "pictures")
    elif what == "read":
        sys.path.insert(0, os.environ["RADAR"])
        import read as V
        import which_days as D

        folder, rows, first, looks, to, *few = a
        os.makedirs(to, exist_ok=True)
        few = open(few[0]).read().split() if few else None
        want = {os.path.basename(f)[:-8]: k for f, k in needed(folder).items() if os.path.realpath(os.path.dirname(f)) == os.path.realpath(looks)}
        want = {x: want[x] for x in D.may_know(want) if few is None or x in few}
        print(len(want), "days", sum(map(len, want.values())), "pictures", flush=True)
        script, border = os.path.join(os.environ["RADAR"], "frozen", "decode-one.cjs"), json.load(open(f"{first}/first.json"))["reading border"]
        with ProcessPoolExecutor(4) as pool, ThreadPoolExecutor(12) as ex:
            for x, k in want.items():
                if os.path.exists(f"{to}/{x}.parquet"):
                    continue
                t0 = time.time()
                g = pd.read_parquet(f"{looks}/{x}.parquet").sort_values("start", kind="stable").reset_index(drop=True).iloc[k]
                on = {(int(q.storm), q.site, int(q.start)) for q in g.itertuples()}
                d = pd.read_parquet(f"{rows}/{x}.parquet")
                d["p"] = V.chances(first, x, d)
                q, near, _, vs = V.plan(d, border, ex)
                storm = q.storm.to_dict()
                jobs = []
                for s, j in near.items():
                    todo = [(n, vs[s][n], [i for i, deep in c if deep and (int(storm[i]), V.scan.SITES[s], n) in on]) for n, c in sorted(j.items())]
                    todo = [z for z in todo if z[2]]
                    if todo:
                        jobs.append((x, s, q.loc[sorted({i for z in todo for i in z[2]})], todo, script))
                r = list(pool.map(site, sorted(jobs, key=lambda z: -len(z[3]))))
                o = pd.DataFrame([z for y in r for z in y[0]], columns=[*KEY, "a"])
                o = g[[*KEY, "a"]].rename(columns={"a": "was"}).merge(o, on=KEY, how="left", validate="one_to_one")
                was = [w.decode() if len(w) == 16 else digest(zlib.decompress(w)) for w in o.was]
                o["same"] = [isinstance(z, bytes) and digest(zlib.decompress(z)) == w for z, w in zip(o.a, was)]
                o.drop(columns="was").to_parquet(f"{to}/{x}.part", index=False)
                os.rename(f"{to}/{x}.part", f"{to}/{x}.parquet")
                print(json.dumps({"day": x, "asked": len(o), "read": int(o.a.notna().sum()), "same": int(o.same.sum()), "MB": round(sum(y[1] for y in r) / 1e6), "s": round(time.time() - t0, 1), "bad": [b for y in r for b in y[2]][:3]}), flush=True)
    else:
        looks, to = a
        got = {f[:-8]: pd.read_parquet(f"{to}/{f}") for f in sorted(os.listdir(to)) if f.endswith(".parquet")}
        n, no = sum(map(len, got.values())), sum(int((~o.same).sum()) for o in got.values())
        print(n, "pictures read again,", no, "not the same")
        if no:
            raise SystemExit("stopped: nothing put in")
        for x, o in got.items():
            g = pd.read_parquet(f"{looks}/{x}.parquet")
            z = o.set_index(KEY).a
            g["a"] = [z.get(k, None) for k in zip(g.storm, g.site, g.start)]
            g.to_parquet(f"{looks}/{x}.parquet", index=False)
