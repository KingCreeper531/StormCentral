"""TODAY.md, step 1: which finished inputs are shifted. An input is shifted for a day ahead when in at least 8 of 12 cells (4 seasons, 3 regions) its median, or its 90th percentile, lies outside all blocks
of five years before, all on the same side, by more than those blocks lie apart from each other. usage, in the data folder: shifted.py old   (2015 to 2019 against the three blocks before: hardly anything should be shifted)
                                      shifted.py today (y/, the operational runs of 2021 to 2025, against the four blocks of 2000 to 2019)"""
import datetime as dt, glob, json, os, sys
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__))
NAMES = open(f"{HERE}/names.txt").read().split("\n")[:-1]
lon = np.load("truth.npz")["lon"]
P = np.arange(0, len(lon), 5)
REGION = np.digitize(lon[P], [-105, -90])
CELLS = 8
BEYOND = 1


def numbers(files, lead):
    """season x region x (median, 90th) x input"""
    v = [[] for _ in range(4)]
    for f in files:
        d = dt.datetime.strptime(os.path.basename(f)[:8], "%Y%m%d") + dt.timedelta(lead - 1)
        v[d.month % 12 // 3].append(np.load(f, mmap_mode="r")[P])
    out = np.empty((4, 3, 2, len(NAMES)), "f4")
    for s in range(4):
        a = np.stack(v[s])
        for r in range(3): out[s, r] = np.percentile(a[:, REGION == r].reshape(-1, len(NAMES)).astype("f4"), [50, 90], axis=0)
    return out


def shifted(new, old):
    old = np.stack(old)
    wide = (old.max(0) - old.min(0)) * BEYOND
    up, down = (new > old.max(0) + wide).sum((0, 1)), (new < old.min(0) - wide).sum((0, 1))  # (median, 90th) x input
    return (np.maximum(up, down) >= CELLS).any(0), up, down


if __name__ == "__main__":
    out = {}
    for lead in range(2, 8):
        of = lambda a, b, folder="x": sorted(f for f in glob.glob(f"{folder}/*_{lead}.npy") if a <= int(os.path.basename(f)[:4]) <= b)
        blocks = [numbers(of(a, a + 4), lead) for a in ((2000, 2005, 2010) if sys.argv[1] == "old" else (2000, 2005, 2010, 2015))]
        new = numbers(of(2015, 2019), lead) if sys.argv[1] == "old" else numbers(of(2021, 2025, "y"), lead)
        yes, up, down = shifted(new, blocks)
        out[lead] = [NAMES[i] for i in np.flatnonzero(yes)]
        one = (np.maximum(up, down) >= 4).any(0).sum()
        print(f"day {lead}: {yes.sum()} of {len(NAMES)} shifted ({one} in a third of the cells)", *[f"{NAMES[i]} (up {up[0, i]}/{up[1, i]}, down {down[0, i]}/{down[1, i]})" for i in np.flatnonzero(yes)], sep="\n    " , flush=True)
    if sys.argv[1] == "today": json.dump(out, open("shifted.json", "w"))
