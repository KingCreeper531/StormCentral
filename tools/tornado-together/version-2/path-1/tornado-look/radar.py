"""
Fetches the first two tilts of a radar volume and its two KDP files, has the app's decoder turn them into the
network's input, and scores every storm asked for. Files are thrown away after use.
"""
import bz2
import datetime as dt
import json
import os
import re
import struct
import subprocess
import threading
import time
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import requests

L2 = "https://unidata-nexrad-level2.s3.amazonaws.com"
L3 = "https://unidata-nexrad-level3.s3.amazonaws.com"
UTC = dt.timezone.utc
FIRST, MORE = 5_600_000, 1_500_000

_local = threading.local()


def session():
    if not hasattr(_local, "s"):
        _local.s = requests.Session()
    return _local.s


def get(url, headers=None, ok=(200, 206), tries=6):
    """The bytes, or None when the file isn't there."""
    for k in range(tries):
        try:
            r = session().get(url, headers=headers, timeout=60)
            if r.status_code in ok:
                return r
            if r.status_code in (404, 416):
                return None
        except requests.RequestException:
            pass
        time.sleep(1.5 * (k + 1))
    raise RuntimeError(f"gave up on {url}")


def listing(bucket, prefix):
    """[(key, uploaded, size)] of an S3 bucket."""
    out, token = [], ""
    while True:
        r = get(f"{bucket}/?list-type=2&prefix={prefix}" + (f"&continuation-token={requests.utils.quote(token, safe='')}" if token else ""))
        for k, m, s in re.findall(r"<Key>([^<]+)</Key><LastModified>([^<]+)</LastModified>.*?<Size>(\d+)</Size>", r.text):
            out.append((k, dt.datetime.fromisoformat(m.replace("Z", "+00:00")).timestamp(), int(s)))
        t = re.search(r"<NextContinuationToken>([^<]+)<", r.text)
        if not t:
            return out
        token = t[1]


def volumes(icao, day):
    """Start time (epoch s) → key, for a UTC day."""
    out = {}
    for k, _, size in listing(L2, f"{day:%Y/%m/%d}/{icao}/"):
        m = re.search(r"(\d{8})_(\d{6})(?:_V\d\d)?(?:\.gz)?$", k)
        if m and size > 200_000:
            out[int(dt.datetime.strptime(m[1] + m[2], "%Y%m%d%H%M%S").replace(tzinfo=UTC).timestamp())] = k
    return out


def level3_files(site3, code, day):
    """A Level III product's files for a UTC day: start time → (key, uploaded)."""
    out = {}
    for k, up, _ in listing(L3, f"{site3}_{code}_{day:%Y_%m_%d}"):
        out[int(dt.datetime.strptime(k[-19:], "%Y_%m_%d_%H_%M_%S").replace(tzinfo=UTC).timestamp())] = (k, up)
    return out


def unpack(buf, pos=24, last=99):
    """The whole records in the bytes so far, unpacked (the same bytes the app's bzip2 gives), and where they end. Stops after the first with a cut past `last`."""
    out = []
    while pos + 4 <= len(buf):
        n = abs(struct.unpack(">i", buf[pos : pos + 4])[0])
        if not n or pos + 4 + n > len(buf):
            break
        try:
            out.append(bz2.decompress(buf[pos + 4 : pos + 4 + n]))
        except (OSError, ValueError):
            pass
        pos += 4 + n
        # The first message's type and, for a radial, its cut's number.
        if out and len(out[-1]) > 51 and out[-1][15] == 31 and out[-1][50] > last:
            break
    return out, pos


class Decoder:
    """The app's decoder in a Node process."""

    def __init__(self, script):
        self.p = subprocess.Popen(["node", script], stdin=subprocess.PIPE, stdout=subprocess.PIPE)

    def __call__(self, header, records, kdp, cells, vel=(), unfold="guide"):
        ask = json.dumps({"header": len(header), "records": [len(r) for r in records], "kdp": [len(k) if k else 0 for k in kdp], "vel": [len(k) if k else 0 for k in vel], "cells": [{"az": a, "rangeM": r} for a, r in cells], "unfold": unfold}).encode()
        self.p.stdin.write(struct.pack("<I", len(ask)) + ask + header + b"".join(records) + b"".join(k for k in [*kdp, *vel] if k))
        self.p.stdin.flush()
        n = struct.unpack("<I", self.p.stdout.read(4))[0]
        info = json.loads(self.p.stdout.read(n))
        data = np.frombuffer(self.p.stdout.read(4 * info["floats"]), "<f4").reshape(-1, 14, 120, 240) if info["floats"] else None
        return info, data

    def close(self):
        self.p.stdin.close()
        self.p.wait()


def fetch(key, *level3):
    """The beginning of a volume, and each list of Level III files (KDP, velocity)."""
    buf = get(f"{L2}/{key}", {"Range": f"bytes=0-{FIRST - 1}"})
    return (None if buf is None else buf.content), *([None if k is None else getattr(get(f"{L3}/{k}"), "content", None) for k in keys] for keys in level3)


def decode(decoder, key, buf, kdp, cells, vel=(), unfold="guide"):
    """Info and input for one volume, asking for more of the file until both tilts are whole."""
    # Two tilts are four cuts in the usual scan patterns.
    records, pos = unpack(buf, last=4)
    while True:
        info, data = decoder(buf[:24], records, kdp, cells, vel, unfold)
        if info["ok"] or info.get("why") != "more":
            return info, data
        more, at = unpack(buf, pos)
        if more:
            records, pos = records + more, at
            continue
        r = get(f"{L2}/{key}", {"Range": f"bytes={len(buf)}-{len(buf) + MORE - 1}"})
        if r is None or not r.content:
            return info, None
        buf += r.content


def run(jobs, decoder_js, model, out, keep=None, ahead=12, unfold="guide"):
    """jobs: [{ key, start, kdp: [key|None, key|None], vel: [key|None, key|None], cells: [[id, az, rangeM]…] }]. One JSON line per job in `out`."""
    from network import Network

    dec, net = Decoder(decoder_js), Network(model)
    done = set()
    if os.path.exists(out):
        with open(out) as f:
            done = {json.loads(l)["key"] for l in f if l.endswith("\n")}
    jobs = [j for j in jobs if j["key"] not in done]
    with ThreadPoolExecutor(ahead) as ex, open(out, "a") as f:
        waiting = []
        it = iter(jobs)

        def top_up():
            while len(waiting) < ahead:
                j = next(it, None)
                if j is None:
                    return
                waiting.append((j, ex.submit(fetch, j["key"], j["kdp"], j["vel"])))

        top_up()
        while waiting:
            j, fut = waiting.pop(0)
            top_up()
            row = {"key": j["key"], "start": j["start"]}
            try:
                buf, kdp, vel = fut.result()
                if buf is None:
                    row["why"] = "no file"
                else:
                    cells = [(a, r) for _, a, r in j["cells"]]
                    info, data = decode(dec, j["key"], buf, kdp, cells, vel, unfold)
                    row |= {k: info[k] for k in ("vcp", "angles", "nyquist", "why") if k in info}
                    row["kdp"] = [bool(k) for k in info.get("kdp", [])]
                    row["guided"] = info.get("guided")
                    if data is not None:
                        p = net(data, [r - 30000 for _, r in cells])
                        row["scores"] = {str(c[0]): round(float(x), 5) for c, x in zip(j["cells"], p)}
                        if keep:
                            keep(j, data)
            except Exception as e:  # one broken file mustn't stop the rest
                row["why"] = f"{type(e).__name__}: {e}"[:200]
                if dec.p.poll() is not None:
                    dec = Decoder(decoder_js)
            f.write(json.dumps(row) + "\n")
            f.flush()
    dec.close()
