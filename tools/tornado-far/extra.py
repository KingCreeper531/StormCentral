"""
Idea 6: path 1's network on the extra low scans of the nearest radar.

  python extra.py jobs <work> <days.txt> <folder of low.py> <out.json>
  python extra.py run  <out.json> <folder> <decode.cjs> <tornet-more.onnx> [processes]
  python extra.py test <a volume's key> <decode.cjs>         the scan at the volume's start, cut out the same way, is the same to the last gate

The scan is cut out of the volume's Level II file and handed to the app's decoder as if it were the volume's first one; the
second tilt is the volume's own, taken at the storm's place then.
"""
import base64
import bz2
import datetime as dt
import glob
import json
import os
import struct
import sys
from concurrent.futures import ThreadPoolExecutor
from multiprocessing import Process

import numpy as np
import pandas as pd

import base as B
import radar
import scan
from compare import nearest
from count import UTC
from jobs import KDP, VELOCITY
from storms import RADARS


LOWEST = 0.03  # path 1's second chance at the row that could know the scan: a live version wouldn't look at less either


def day_jobs(a):
    day, f, g = a
    x = pd.read_parquet(f)
    sure = g.second.reindex(x.row).to_numpy() >= LOWEST
    x = x.assign(sure=sure)
    x = x[(x.kind == "w") & (x.seen > 0) & (x.km <= scan.MOST_KM)].sort_values("start")
    fs, js = scan.Files(), {}
    for storm, y in x.groupby("storm"):
        start, km, site = y.start.to_numpy(float), y.km.to_numpy(float), y.site.to_numpy()
        ok = y.sure.to_numpy()
        for i in range(len(y)):
            if not ok[i]:
                continue
            near = (start >= start[i] - 720) & (start <= start[i])
            closest = {s: km[near & (site == s)][-1] for s in set(site[near])}
            if min(closest, key=closest.get) != site[i]:
                continue
            q, s = int(start[i]), site[i]
            d = dt.datetime.fromtimestamp(q, UTC).date()
            v = fs.volumes(s, d)
            at = max((k for k in v if k <= q + 5), default=None)
            if at is None or not 30 < q - at < 720:
                continue  # a volume's first scan: path 1 has looked at it
            key = f"{v[at]}#{q}"
            if key not in js:
                e = dt.datetime.fromtimestamp(at, UTC).date()
                n = len(v)
                kdp = [nearest(fs.level3(s, KDP[0], d, n), q), nearest(fs.level3(s, KDP[1], e, n), at)]
                vel = [nearest(fs.level3(s, VELOCITY[0], d, n), q), nearest(fs.level3(s, VELOCITY[1], e, n), at)]
                kdp = [k if k and k[1] - q <= 300 else None for k in kdp]
                js[key] = {"key": key, "start": q, "volume": at, "day": day, "kdp": [k and k[0] for k in kdp], "vel": [k and k[0] for k in vel], "up": max([float(q)] + [k[1] for k in (*kdp, *vel) if k]), "cells": []}
            az, far = float(y.az.iat[i]), km[i]
            if any(np.hypot(c[2] / 1000 - far, np.radians((c[1] - az + 180) % 360 - 180) * far) < 8 for c in js[key]["cells"]):
                continue
            # Where the storm was when the second tilt was taken.
            r = g.loc[y.row.iat[i]]
            back = (r.t - 40 - (at + 50)) / 1000
            la = r.lat - r.north * back / 111.195
            lo = r.lon - r.east * back / (111.195 * np.cos(np.radians(la)))
            az2, far2 = scan.bearing(*RADARS[s], la, lo)
            js[key]["cells"].append([int(storm), round(az, 1), int(round(far * 1000)), 10.0, round(float(az2), 1), int(round(float(far2) * 1000))])
    return [j for j in js.values() if all(j["vel"])], len(js)


def radial(r):
    """Where a record's first radial begins; other messages may lie before it (None: no radial)."""
    at = 0
    while at + 60 <= len(r):
        if r[at + 15] == 31:
            return at
        at += 2432
    return None


def number(r):
    """The elevation number of a record's first radial (0: none)."""
    at = radial(r)
    return 0 if at is None else r[at + 50]


def renumbered(r, now):
    out, at = bytearray(r), 0
    while at + 60 <= len(r):
        size, kind = struct.unpack_from(">H", r, at + 12)[0], r[at + 15]
        if kind != 31:
            at += 2432
            continue
        out[at + 50] = now
        at += 12 + 2 * size
    return bytes(out)


def pattern(first):
    """(angle, waveform, super resolution?) of each cut of the scan pattern in the first record."""
    at = 0
    while at + 16 < len(first):
        if first[at + 15] == 5:
            m = first[at + 28 :]
            n = struct.unpack_from(">H", m, 6)[0]
            return [(struct.unpack_from(">H", m, 22 + 46 * j)[0] * 180 / 32768, m[22 + 46 * j + 3], bool(m[22 + 46 * j + 4] & 1)) for j in range(n)]
        at += 2432
    return []


def when(r):
    ms, day = struct.unpack_from(">IH", r, radial(r) + 32)
    return (day - 1) * 86400 + ms / 1000


def cut_out(buf, q, own=False):
    """Records for the decoder: the pattern, the low scan that begins at q as cuts 1 and 2, the volume's cuts 3 and 4. own: the volume's own first scan."""
    at, pos = [], 24
    while pos + 4 <= len(buf):
        n = abs(struct.unpack_from(">i", buf, pos)[0])
        if not n or pos + 4 + n > len(buf):
            break
        at.append((pos + 4, n))
        pos += 4 + n
    have = {}

    def rec(i):
        if i not in have:
            have[i] = bz2.decompress(buf[at[i][0] : at[i][0] + at[i][1]])
        return have[i]

    first = 0
    while number(rec(first)) == 0:  # the pattern can fill more than one record
        first += 1
    cuts = pattern(rec(0))
    low = cuts[0][0]
    pairs = [j + 1 for j in range(len(cuts) - 1) if abs(cuts[j][0] - low) < 0.1 and abs(cuts[j + 1][0] - low) < 0.1 and cuts[j][1] == 1 and cuts[j + 1][1] == 2]

    def begins(el):
        """First record of a cut, by halving."""
        a, b = first, len(at)
        while a < b:
            m = (a + b) // 2
            n = number(rec(m)) or 99
            a, b = (m + 1, b) if n < el else (a, m)
        return a

    want = None
    for el in pairs if own else pairs[1:]:
        i = begins(el)
        if i < len(at) and number(rec(i)) == el and abs(when(rec(i)) - q) <= 12:
            want = el, i
    if want is None:
        raise ValueError("no such scan in the volume")

    def whole(el, i):
        out = []
        while i < len(at) and number(rec(i)) == el:
            out.append(rec(i))
            i += 1
        return out, i

    a, i = whole(*want)
    b, _ = whole(want[0] + 1, i)
    c, i = whole(3, begins(3))
    d, _ = whole(4, i)
    if not (a and b and c and d):
        raise ValueError("cuts missing")
    return [*(rec(i) for i in range(first)), *(renumbered(r, 1) for r in a), *(renumbered(r, 2) for r in b), *c, *d], b


def fetch(key, kdp, vel):
    got = radar.get(f"{radar.L2}/{key.partition('#')[0]}")
    l3 = [[None if k is None else getattr(radar.get(f"{radar.L3}/{k}"), "content", None) for k in ks] for ks in (kdp, vel)]
    return None if got is None else got.content, *l3


def work(js, out, decoder_js, model, done, ahead=5):
    import onnxruntime as ort
    from network import coordinates, scale

    o = ort.SessionOptions()
    o.intra_op_num_threads = o.inter_op_num_threads = 1
    net = ort.InferenceSession(model, o, providers=["CPUExecutionProvider"])
    dec = radar.Decoder(decoder_js)
    code = lambda a: base64.b64encode(np.asarray(a, "<f2").tobytes()).decode()
    js = iter([j for j in js if j["key"] not in done])
    with ThreadPoolExecutor(ahead) as ex, open(out, "a") as f:
        waiting = []

        def more():
            while len(waiting) < ahead and (j := next(js, None)):
                waiting.append((j, ex.submit(fetch, j["key"], j["kdp"], j["vel"])))

        more()
        while waiting:
            j, fut = waiting.pop(0)
            more()
            row = {k: j[k] for k in ("key", "start", "day", "up")}
            try:
                buf, kdp, vel = fut.result()
                if buf is None:
                    raise ValueError("no file")
                records, low = cut_out(buf, j["start"])
                row["end"] = scan.last_ray(low, 99)
                cells = j["cells"]
                info, data = dec(buf[:24], records, kdp, [(c[1], c[2]) for c in cells] + [(c[4], c[5]) for c in cells], vel)
                if data is None or not all(info.get("guided") or [0]):
                    raise ValueError(info.get("why") or "no velocity guide")
                x = np.array(data[: len(cells)])
                x[:, 1::2] = data[len(cells) :, 1::2]  # the second tilt's channels
                row["looks"] = []
                for i in range(0, len(cells), 8):
                    c = cells[i : i + 8]
                    z, m = net.run(["logit", "heatmap"], {"x": scale(x[i : i + 8]), "coordinates": np.stack([coordinates(q[2] - 30000) for q in c])})
                    row["looks"] += [[q[0], q[1], q[2], round(float(a), 3), 0, 0, 0, code(b[0])] for q, a, b in zip(c, z[:, 0], m)]
            except Exception as e:  # one broken file mustn't stop the rest
                row["why"] = f"{type(e).__name__}: {e}"[:120]
                if dec.p.poll() is not None:
                    dec = radar.Decoder(decoder_js)
            f.write(json.dumps(row) + "\n")
            f.flush()
    dec.close()


if __name__ == "__main__":
    what, *a = sys.argv[1:]
    if what == "jobs":
        work_, listed, folder, out = a
        d, _ = B.storms(work_)
        days = [x for x in B.words(listed) if os.path.exists(f"{folder}/{x}.parquet")]
        with ThreadPoolExecutor(8) as ex:
            got = list(ex.map(day_jobs, [(x, f"{folder}/{x}.parquet", d[d.day == x]) for x in days]))
        js = [j for g, _ in got for j in g]
        json.dump(js, open(out, "w"))
        print(len(js), "extra scans of", sum(n for _, n in got), ",", sum(len(j["cells"]) for j in js), "looks,", len({j["key"].partition("#")[0] for j in js}), "volumes")
    elif what == "run":
        src, folder, script, model, *n = a
        os.makedirs(folder, exist_ok=True)
        js, n = json.load(open(src)), int(n[0]) if n else 4
        done = {json.loads(l)["key"] for f in glob.glob(f"{folder}/*.jsonl") for l in open(f) if l.endswith("\n")}
        ps = [Process(target=work, args=(js[i::n], f"{folder}/{i}.jsonl", script, model, done)) for i in range(n)]
        [p.start() for p in ps]
        [p.join() for p in ps]
    else:
        key, script = a
        buf = radar.get(f"{radar.L2}/{key}").content
        dec = radar.Decoder(script)
        q = radar.dt.datetime.strptime(key.split("/")[-1][4:19], "%Y%m%d_%H%M%S").replace(tzinfo=UTC).timestamp()
        cells = [(200.0, 60000), (30.0, 90000)]
        one = scan.decode(dec, key, buf, [None, None], cells, ())[1]
        records, _ = cut_out(buf, q, own=True)
        info, two = dec(buf[:24], records, [None, None], cells, (), "guide")
        print(info, "same as the usual way:", np.array_equal(one, two, equal_nan=True))
        cuts = pattern(bz2.decompress(buf[28 : 28 + abs(struct.unpack_from(">i", buf, 24)[0])]))
        print("pattern", [(round(c[0], 2), c[1]) for c in cuts])
