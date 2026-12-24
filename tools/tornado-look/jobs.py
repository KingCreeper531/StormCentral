"""Finds the files for every radar scan with eligible cells, then scores them on several processes."""
import datetime as dt
import json
import os
import sys
from concurrent.futures import ThreadPoolExecutor
from multiprocessing import Process

import radar
from compare import nearest

UTC = dt.timezone.utc
KDP = (("N0K",), ("NAK",))
VELOCITY = (("N0G", "N0U"), ("NAG", "NAU"))


def lookup(scans, threads=32):
    """scans: {(site3, t in whole minutes)} → {(site3, t): { key, start, kdp, kdp_up, vel }}; without a volume: absent."""
    days = sorted({(s, dt.datetime.fromtimestamp(t, UTC).date()) for s, t in scans})
    # A velocity product's older name is only looked up where the newer one isn't there.
    with ThreadPoolExecutor(threads) as ex:
        vol = dict(zip(days, ex.map(lambda x: radar.volumes("K" + x[0], x[1]), days)))
        l3 = {}
        for codes in (*KDP, *VELOCITY):
            todo = days
            for c in codes:
                got = dict(zip(todo, ex.map(lambda x: radar.level3_files(x[0], c, x[1]), todo)))
                for k, v in got.items():
                    l3.setdefault((codes[0], *k), {}).update({**v, **l3.get((codes[0], *k), {})})
                todo = [k for k in todo if len(got[k]) < 0.8 * len(vol[k])]
    out = {}
    for s, t in scans:
        d = dt.datetime.fromtimestamp(t, UTC).date()
        # The list gives the scan's start without its seconds.
        starts = [x for x in vol[(s, d)] if x // 60 == t // 60]
        if not starts:
            continue
        x = starts[0]
        k = [nearest(l3[(c[0], s, d)], x) for c in KDP]
        v = [nearest(l3[(c[0], s, d)], x) for c in VELOCITY]
        out[(s, t)] = {"key": vol[(s, d)][x], "start": x, "kdp": [f and f[0] for f in k], "vel": [f and f[0] for f in v], "l3_up": [f and f[1] for f in (*k, *v)]}
    return out


def score(jobs, decoder_js, model, folder, workers=4, ahead=12, unfold="guide"):
    os.makedirs(folder, exist_ok=True)
    ps = [Process(target=radar.run, args=(jobs[i::workers], decoder_js, model, f"{folder}/{i}.jsonl"), kwargs={"ahead": ahead, "unfold": unfold}) for i in range(workers)]
    for p in ps:
        p.start()
    for p in ps:
        p.join()


def scores(folder):
    out = {}
    for f in os.listdir(folder):
        if f.endswith(".jsonl"):
            for line in open(os.path.join(folder, f)):
                r = json.loads(line)
                out[r["key"]] = r
    return out


if __name__ == "__main__":
    score(json.load(open(sys.argv[1])), *sys.argv[2:5])
