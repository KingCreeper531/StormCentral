"""
The TorNet network's input from Level III files alone: reflectivity, unfolded velocity, KDP, CC, ZDR of the two lowest tilts (about 1.2 MB
together, against 5.6 MB of Level II). There's no spectrum width at this resolution: the network gets `WIDTH` for it.

  python small.py check <looks of scan.py> <tornet-more.onnx> [<volumes>]      the same volumes against Level II's answers, no truth
"""
import base64
import datetime as dt
import glob
import json
import re
import struct
import sys
from concurrent.futures import ThreadPoolExecutor

import numpy as np

import base as B  # noqa: F401
import bz2
import radar
import sweep
from network import coordinates, scale

UTC = dt.timezone.utc
LOW, HIGH = ("N0B", "N0G", "N0K", "N0C", "N0X"), ("NAB", "NAG", "NAK", "NAC", "NAX")
CHANNEL = {"B": 0, "G": 1, "K": 2, "C": 3, "X": 4}


def dual(buf):
    """A CC, ZDR or KDP file (161, 159, 163) as sweep.read gives the others."""
    off = 0
    if buf[:4] == b"SDUS":
        off = buf.index(b"\r\r\n", buf.index(b"\r\r\n") + 3) + 3
    m = buf[off:]
    code = struct.unpack_from(">h", m, 0)[0]
    P = 18
    scale_, offset = struct.unpack_from(">ff", m, P + 42)
    top, leading = struct.unpack_from(">HH", m, P + 52)
    if struct.unpack_from(">h", m, P + 82)[0] == 1:
        m = m[: P + 102] + bz2.decompress(m[P + 102 :])
    p = struct.unpack_from(">I", m, P + 90)[0] * 2 + 16
    packet, first, gates, _, _, _, beams = struct.unpack_from(">Hhhhhhh", m, p)
    if packet != 16 or code not in (159, 161, 163):
        raise ValueError(f"packet {packet}, product {code}")
    p += 14
    raw, az, wide = np.zeros((beams, gates), np.uint8), np.zeros(beams), np.zeros(beams)
    for r in range(beams):
        n, a, w = struct.unpack_from(">hhh", m, p)
        az[r], wide[r] = a / 10, w / 10
        raw[r, : min(n, gates)] = np.frombuffer(m, np.uint8, min(n, gates), p + 6)
        p += 6 + n + (n & 1)
    v = np.where((raw >= max(leading, 2)) & (raw <= max(top, 2)), (raw.astype(np.float32) - offset) / scale_, np.nan).astype(np.float32)
    o = np.argsort(az, kind="stable")
    return {"code": code, "az": (az + wide / 2)[o] % 360, "gate_km": 0.25, "first": first, "v": v[o], "folded": (raw == 1)[o]}


def load(key):
    b = radar.get(f"{radar.L3}/{key}")
    if b is None:
        return None
    try:
        return (sweep.read if key[6] in "BG" else dual)(b.content)
    except Exception:
        return None


def grid(s, az, far_m, kdp=False):
    """One file on the network's grid, 120 × 240, as decode.ts lays it out; and where the range is folded."""
    want = (az - 30 + 0.25 + np.arange(120) * 0.5) % 360
    k = np.searchsorted(s["az"], want)
    a, b = s["az"][(k - 1) % len(s["az"])], s["az"][k % len(s["az"])]
    da, db = abs((want - a + 180) % 360 - 180), abs((want - b + 180) % 360 - 180)
    r = np.where(da <= db, k - 1, k) % len(s["az"])
    miss = np.minimum(da, db) > 360 / len(s["az"])
    label = far_m - 30000 + 125 + np.arange(240) * 250
    # The gate centred 250 m nearer than the label; TorNet's KDP lies 2 km off the rest (decode.ts).
    j = np.round((label - (2375 if kdp else 375)) / 250).astype(int) - s["first"]
    ok = (j >= 0) & (j < s["v"].shape[1])
    v, f = np.full((120, 240), np.nan, np.float32), np.zeros((120, 240), np.float32)
    v[:, ok], f[:, ok] = s["v"][r][:, j[ok]], s["folded"][r][:, j[ok]]
    v[miss], f[miss] = np.nan, 0
    return v, f


def chip(low, high, az, far_m, width):
    """14 × 120 × 240 from the five files of each tilt (None: missing)."""
    x = np.full((14, 120, 240), np.nan, np.float32)
    x[12:] = 0
    for t, files in enumerate((low, high)):
        for c, s in enumerate(files):
            if s is not None:
                x[2 * c + t], f = grid(s, az, far_m, kdp=c == 2)
                if c == 1:
                    x[12 + t] = f
        x[8 + t][x[8 + t] < -8] = np.nan
        if width is not None:
            x[10 + t] = np.where(np.isfinite(x[2 + t]), width, np.nan)
    return x


def session(model):
    import onnxruntime as ort

    o = ort.SessionOptions()
    o.intra_op_num_threads = o.inter_op_num_threads = 1
    return ort.InferenceSession(model, o, providers=["CPUExecutionProvider"])


def ask(net, chips, fars):
    out = []
    for i in range(0, len(chips), 8):
        out += list(zip(*net.run(["logit", "heatmap"], {"x": scale(np.stack(chips[i : i + 8])), "coordinates": np.stack([coordinates(f - 30000) for f in fars[i : i + 8]])})))
    return [(float(z[0]), m[0]) for z, m in out]


def names(site, start, uploads):
    d = dt.datetime.fromtimestamp(start, UTC)
    return [f"{site}_{c}_{d:%Y_%m_%d_%H_%M_%S}" for c in uploads]


if __name__ == "__main__":
    import time

    _, folder, model, *n = sys.argv[1:]
    rows = [json.loads(l) for f in glob.glob(f"{folder}/*.jsonl") for l in open(f) if l.endswith("\n")]
    rows = [r for r in rows if r.get("looks")]
    rows = [rows[i] for i in np.random.default_rng(0).permutation(len(rows))[: int(n[0]) if n else 150]]
    net, got, spent = session(model), [], [0.0, 0.0]
    with ThreadPoolExecutor(16) as ex:
        waiting = [(r, [ex.submit(load, k) for k in names(re.search(r"/K(\w{3})/", r["key"])[1], r["start"], LOW + HIGH)]) for r in rows]
        for r, f in waiting:
            s = [x.result() for x in f]
            if s[1] is None or s[6] is None:
                continue
            for q in r["looks"]:
                old = np.frombuffer(base64.b64decode(q[7]), "<f2").reshape(8, 15)
                one = []
                for w in (None, 1.0, 2.0, 3.0):
                    a = time.time()
                    c = chip(s[:5], s[5:], q[1], q[2], w)
                    b = time.time()
                    z, m = ask(net, [c], [q[2]])[0]
                    spent[0] += b - a
                    spent[1] += time.time() - b
                    one.append((z, m[2:6, 4:11].max()))
                got.append([(q[3], old[2:6, 4:11].max())] + one)
    g = np.array(got)
    print(len(g), "looks; seconds to lay out and to ask", *(round(x / len(g) / 4, 3) for x in spent))
    for i, w in enumerate(("nothing", "1 m/s", "2 m/s", "3 m/s")):
        for k, what in enumerate(("whole chip", "map's middle")):
            a, b = g[:, 0, k], g[:, i + 1, k]
            r = lambda v: np.argsort(np.argsort(v))
            high = a > np.quantile(a, 0.8)
            print(f"width {w}, {what}: correlation {np.corrcoef(np.clip(a, -15, 9), np.clip(b, -15, 9))[0, 1]:.3f}, of ranks {np.corrcoef(r(a), r(b))[0, 1]:.3f}; difference, middle {np.median(b - a):+.2f}, in the highest fifth {np.median((b - a)[high]):+.2f} (middle half {np.percentile((b - a)[high], 25):+.2f} to {np.percentile((b - a)[high], 75):+.2f})")
