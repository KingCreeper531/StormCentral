"""Rain over the land above each gauge for the hours of its crests: python3 fetch.py open. A block of the rain is loaded once, whatever number of gauges need it, 4 at a time."""
import json, os, sys, time
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
import numpy as np
import rain
from crest import lead

RC = os.environ["RC"]
half = sys.argv[1]
END = 368184
ev = json.load(open(f"{RC}/events-{half}.json"))
land = np.load(f"{RC}/land.npz")
st = json.load(open(f"{RC}/stages.json"))
# (gauge, first hour, last hour) of each crest, and in the open years the same ten days earlier, for the fake test.
spans = []
for s, es in ev.items():
    for i, b, *_ in es:
        a = b - lead(st[s]["km2"]) + 1
        spans.append((s, a, i))
        if half == "open":
            spans.append((s, a - 240, i - 240))
assert half != "open" or max(x[2] for x in spans) < END
need = defaultdict(set)
cells = {}
for s in ev:
    for kind in ("", "o"):
        c = land[kind + s]
        yx = c[:, :2].astype(int)
        groups = defaultdict(list)
        for n, (y, x) in enumerate(yx):
            groups[(y // rain.Y, x // rain.X)].append(n)
        cells[kind + s] = [(k, yx[g, 0] % rain.Y, yx[g, 1] % rain.X, c[g, 2]) for k, g in ((k, np.array(g)) for k, g in groups.items())]
for s, a, z in spans:
    for h in {*range(a, z + 1, 24), z}:
        yr, t, _ = rain.where_in_time(h)
        need[(yr, t)].add(s)
jobs = [(yr, t, *k, ) for (yr, t), ss in need.items() for k in {g[0] for s in ss for kind in ("", "o") for g in cells[kind + s]}]
done_file = f"{RC}/rain-{half}.npz"
keep = f"{RC}/sums-{half}"
os.makedirs(keep, exist_ok=True)
jobs.sort()
print(len(spans), "spans,", len(jobs), "blocks", flush=True)
by_block = defaultdict(list)
for s in ev:
    for kind in ("", "o"):
        for k, y, x, w in cells[kind + s]:
            by_block[k].append((kind + s, y, x, w))


def one(j):
    yr, t, y, x = j
    name = f"{keep}/{yr}.{t}.{y}.{x}.npz"
    if os.path.exists(name):
        return
    v = rain.block(yr, t, y, x)
    out = {}
    for who, yy, xx, w in by_block[(y, x)]:
        if who.lstrip("o") in need[(yr, t)]:
            out[who] = np.concatenate([(v[:, yy, xx] * w).sum(1), [w.sum()]]).astype("f4")
    np.savez_compressed(name + ".part.npz", **out)
    os.replace(name + ".part.npz", name)


def same_files():
    """The rain files of the closed years have to be built like those of 2021: size, blocks, number type, factor, missing value."""
    want = [json.loads(rain.get(f"2021.zarr/APCP_surface/{f}")) for f in (".zarray", ".zattrs")]
    for yr in sorted({j[0] for j in jobs}):
        have = [json.loads(rain.get(f"{yr}.zarr/APCP_surface/{f}")) for f in (".zarray", ".zattrs")]
        for h, w in zip(have, want):
            h, w = dict(h), dict(w)
            if "shape" in w:
                assert h.pop("shape") == [rain.hours_of(yr), *w.pop("shape")[1:]], yr
            assert h == w, (yr, h, w)
    print("rain files built like those of 2021:", sorted({j[0] for j in jobs}), want, flush=True)


same_files()
if sys.argv[2:] == ["look"]:
    sys.exit()
t0 = time.time()
with ThreadPoolExecutor(4) as pool:
    for n, _ in enumerate(pool.map(one, jobs)):
        if n % 500 == 0:
            print(n, round(time.time() - t0), "s", flush=True)
print("DONE", flush=True)
