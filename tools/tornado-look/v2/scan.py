"""
The TorNet network (network.py, MIT license) on the storms that a first model picks out.

  python scan.py jobs <table folder> <list of days> <first model's scores> <way> <lowest chance> <out.json>
  python scan.py run  <out.json> <folder> <decode.cjs> <tornet-more.onnx> [processes]
  python scan.py turn <out.json> <folder> <decode.cjs> [processes]                    only the measured rotation (turn.py), no network
  python scan.py build <tornet.onnx> <tornet-more.onnx>       the same network, its map and last inner layer as outputs too

A storm is looked at in every volume of the nearest radar within 150 km that begins at most 4 minutes after a file with the
lowest chance or above. Kept per look: the network's whole map (8 × 15, each about 7.5 degrees × 4 km), and its last inner
layer at the map's highest place near the storm's middle, and the rotation measured in the same input (turn.py). No warning, no report, nothing from later volumes.
"""
import datetime as dt
import glob
import json
import os
import sys
from concurrent.futures import ThreadPoolExecutor
from multiprocessing import Process

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(1, os.path.join(HERE, ".."))
import objects as O  # noqa: E402
import radar  # noqa: E402
import train as T  # noqa: E402
from compare import nearest  # noqa: E402
from jobs import KDP, VELOCITY  # noqa: E402
from storms import RADARS  # noqa: E402
from truth import km  # noqa: E402

UTC = dt.timezone.utc
MOST_KM, AFTER_S, SCAN_S = 150, 240, 75  # the two lowest tilts take at least so long
SITES = sorted(RADARS)
SLAT, SLON = np.array([RADARS[s] for s in SITES]).T


def bearing(lat, lon, la, lo):
    """From the radar to the storm: degrees from north, and km."""
    a, b, d = np.radians(lat), np.radians(la), np.radians(lo - lon)
    az = np.degrees(np.arctan2(np.sin(d) * np.cos(b), np.cos(a) * np.sin(b) - np.sin(a) * np.cos(b) * np.cos(d))) % 360
    return az, km(lat, lon, la, lo)


def looks(folder, day, scores, way, low):
    """Storms worth a look: (storm, its rows, when it was at the lowest chance or above)."""
    t = T.Table(folder, day, ["_track", "_up", "_lat", "_lon", "_east", "_north", "long"])
    p = np.load(f"{scores}/{way}-{day}.npy")
    out = []
    edge = np.flatnonzero(np.diff(t.track)) + 1
    for g in np.split(np.arange(len(p)), edge):
        on = g[p[g] >= low]
        if len(on):
            out.append((int(t.track[g[0]]), {k: t.c["_" + k][g].astype(float) for k in ("up", "lat", "lon", "east", "north")} | {"long": np.nan_to_num(t.c["long"][g].astype(float), nan=10.0)}, t.c["_up"][on]))
    return out


def known(r, now):
    """Place and reach of a storm by the newest file that was there, moved on with its motion."""
    i = max(np.searchsorted(r["up"], now + SCAN_S, side="right") - 1, 0)
    d = (now - r["up"][i]) / 1000
    return r["lat"][i] + r["north"][i] * d / 111.195, r["lon"][i] + r["east"][i] * d / (111.195 * np.cos(np.radians(r["lat"][i]))), r["long"][i]


class Files:
    """Lists of radar files, each radar and day looked up once."""

    def __init__(self):
        self.v, self.l = {}, {}

    def volumes(self, site, d):
        if (site, d) not in self.v:
            self.v[(site, d)] = radar.volumes("K" + site, d)
        return self.v[(site, d)]

    def level3(self, site, codes, d, scans):
        k = (site, codes, d)
        if k not in self.l:
            got = {}
            for c in codes:
                got = {**radar.level3_files(site, c, d), **got}
                if len(got) >= 0.8 * scans:
                    break
            self.l[k] = got
        return self.l[k]


def day_jobs(a):
    folder, day, scores, way, low = a
    fs, js = Files(), {}
    for track, rows, on in looks(folder, day, scores, way, low):
        begin, end = on[0] - SCAN_S, on[-1] + AFTER_S
        # The nearest radar every 5 minutes, in case the storm moves from one to the next.
        for start in np.arange(begin, end, 300):
            now = start
            y, x, _ = known(rows, now)
            dist = km(SLAT, SLON, y, x)
            for s in np.argsort(dist)[:3]:
                if dist[s] > MOST_KM:
                    break
                d = dt.datetime.fromtimestamp(start, UTC).date()
                v = {**fs.volumes(SITES[s], d)}
                if end >= dt.datetime.combine(d + dt.timedelta(1), dt.time(), UTC).timestamp():
                    v |= fs.volumes(SITES[s], d + dt.timedelta(1))
                k = np.array(sorted(v))
                if not len(k) or np.abs(k - now).min() > 1200:
                    continue  # not working then: the next nearest
                for q in k[(k >= start) & (k < min(start + 300, end))]:
                    q = int(q)
                    # Decided with what was known by then, not because the storm comes back later.
                    if not ((on >= q - AFTER_S) & (on <= q + SCAN_S)).any():
                        continue
                    y, x, r = known(rows, q)
                    az, far = bearing(SLAT[s], SLON[s], y, x)
                    if v[q] not in js:
                        d = dt.datetime.fromtimestamp(q, UTC).date()
                        kdp, vel = ([nearest(fs.level3(SITES[s], c, d, len(fs.volumes(SITES[s], d))), q) for c in which] for which in (KDP, VELOCITY))
                        # Without both velocity files there's no score; a KDP file more than 5 minutes late isn't waited for.
                        kdp = [f if f and f[1] - q <= 300 else None for f in kdp]
                        js[v[q]] = {"key": v[q], "start": q, "day": day, "kdp": [f and f[0] for f in kdp], "vel": [f and f[0] for f in vel], "up": max([float(q)] + [f[1] for f in (*kdp, *vel) if f]), "cells": []}
                    # One look serves every storm within 8 km of its middle; netjoin.py reads the map at each one's place.
                    if any(np.hypot(c[2] / 1000 - far, np.radians((c[1] - az + 180) % 360 - 180) * far) < 8 for c in js[v[q]]["cells"]):
                        continue
                    js[v[q]]["cells"].append([track, round(float(az), 1), int(round(float(far) * 1000)), round(r / 2 + 5, 1)])
                break
    return [j for j in js.values() if all(j["vel"])], len(js)


def last_ray(records, cuts=4):
    """When the last ray of the first cuts was taken (seconds since 1970), as each ray says it. Four cuts are two tilts."""
    import struct

    end = None
    for r in records:
        at = 0
        while at + 52 <= len(r):
            size, kind = struct.unpack_from(">H", r, at + 12)[0], r[at + 15]
            if kind != 31:
                at += 2432  # all other messages have this length
                continue
            if r[at + 50] > cuts:
                return end
            ms, day = struct.unpack_from(">IH", r, at + 32)
            t = (day - 1) * 86400 + ms / 1000
            end = t if end is None else max(end, t)
            at += 12 + 2 * size
    return end


def decode(dec, key, buf, kdp, cells, vel):
    """radar.decode, which also says when the last ray was taken."""
    records, pos = radar.unpack(buf, last=4)
    while True:
        info, data = dec(buf[:24], records, kdp, cells, vel)
        if info["ok"] or info.get("why") != "more":
            return info, data, last_ray(records)
        more, at = radar.unpack(buf, pos)
        if more:
            records, pos = records + more, at
            continue
        r = radar.get(f"{radar.L2}/{key}", {"Range": f"bytes={len(buf)}-{len(buf) + radar.MORE - 1}"})
        if r is None or not r.content:
            return info, None, None
        buf += r.content


def build(src, dst):
    import onnx
    from onnx import helper

    m = onnx.load(src)
    m.graph.output.append(helper.make_tensor_value_info("head1_r", onnx.TensorProto.FLOAT, ["n", None, 8, 15]))
    onnx.save(m, dst)


def near(maps, inner, cells):
    """The highest place of the map within the storm's reach of its middle: value, row, column, and the inner layer there."""
    az = (np.arange(8) + 0.5) * 7.5 - 30  # from the storm's middle
    rg = (np.arange(15) + 0.5) * 4 - 30
    out = []
    for m, v, (_, _, r, reach) in zip(maps, inner, cells):
        off = np.hypot(rg[None, :], np.radians(az)[:, None] * (r / 1000 + rg[None, :]))
        w = np.where(off <= max(reach, off.min() + 0.1), m, -np.inf)
        i, j = np.unravel_index(np.argmax(w), w.shape)
        out.append((float(w[i, j]), int(i), int(j), v[:, i, j]))
    return out


def work(js, out, decoder_js, model, done, ahead=10):
    import base64

    from turn import turning

    if model:
        import onnxruntime as ort
        from network import coordinates, scale

        o = ort.SessionOptions()
        o.intra_op_num_threads = o.inter_op_num_threads = 1
        net = ort.InferenceSession(model, o, providers=["CPUExecutionProvider"])
    dec = radar.Decoder(decoder_js)
    js = [j for j in js if (j["key"], j["day"]) not in done]
    code = lambda a: base64.b64encode(np.asarray(a, "<f2").tobytes()).decode()
    with ThreadPoolExecutor(ahead) as ex, open(out, "a") as f:
        it, waiting = iter(js), []

        def more():
            while len(waiting) < ahead and (j := next(it, None)):
                waiting.append((j, ex.submit(radar.fetch, j["key"], j["kdp"], j["vel"])))

        more()
        while waiting:
            j, fut = waiting.pop(0)
            more()
            row = {k: j[k] for k in ("key", "start", "day", "up")}
            try:
                buf, kdp, vel = fut.result()
                if buf is None:
                    raise ValueError("no file")
                cells = j["cells"]
                info, data, row["end"] = decode(dec, j["key"], buf, kdp, [(c[1], c[2]) for c in cells], vel)
                if data is None or not all(info.get("guided") or [0]):
                    raise ValueError(info.get("why") or "no velocity guide")
                row["turn"] = [[c[0], c[1], c[2], code(turning(d, c[2]))] for c, d in zip(cells, data)]
                if model:
                    row["looks"] = []
                for i in range(0, len(cells) if model else 0, 8):
                    c = cells[i : i + 8]
                    logit, maps, inner = net.run(["logit", "heatmap", "head1_r"], {"x": scale(data[i : i + 8]), "coordinates": np.stack([coordinates(q[2] - 30000) for q in c])})
                    for q, z, m, (v, a, b, h) in zip(c, logit[:, 0], maps[:, 0], near(maps[:, 0], inner, c)):
                        row["looks"].append([q[0], q[1], q[2], round(float(z), 3), round(v, 3), a, b, code(m), code(h)])
            except Exception as e:  # one broken file mustn't stop the rest
                row["why"] = f"{type(e).__name__}: {e}"[:120]
                if dec.p.poll() is not None:
                    dec = radar.Decoder(decoder_js)
            f.write(json.dumps(row) + "\n")
            f.flush()
    dec.close()


if __name__ == "__main__":
    what, *a = sys.argv[1:]
    if what == "build":
        build(*a)
    elif what == "jobs":
        folder, listed, scores, way, low, out = a
        ds = T.days(folder, listed)
        with ThreadPoolExecutor(12) as ex:
            got = list(ex.map(day_jobs, [(folder, d, scores, way, float(low)) for d in ds]))
        js = [j for g, _ in got for j in g]
        json.dump(js, open(out, "w"))
        print(len(ds), "days,", len(js), "volumes with both velocity files of", sum(n for _, n in got), ",", sum(len(j["cells"]) for j in js), "looks")
    else:
        src, folder, script, *n = a
        model = n.pop(0) if what == "run" else None
        os.makedirs(folder, exist_ok=True)
        js, n = json.load(open(src)), int(n[0]) if n else 4
        # All files count, not only a process's own: the jobs may be split differently after a restart.
        # By day as well: a scan about 12 UTC can belong to two days.
        done = {(r["key"], r["day"]) for f in glob.glob(f"{folder}/*.jsonl") for l in open(f) if l.endswith("\n") for r in [json.loads(l)]}
        ps = [Process(target=work, args=(js[i::n], f"{folder}/{i}.jsonl", script, model, done)) for i in range(n)]
        [p.start() for p in ps]
        [p.join() for p in ps]
