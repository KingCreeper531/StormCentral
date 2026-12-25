"""
(For the first rules. The final rules use power.py: here the tools were measured too well.)
The calculation on made-up signs, put on the real sets (sizes, days and spells only; no radar number is read).

  python madeup.py [rounds]
Every storm has a hidden strength; it drives the hail, the cell list's hail size (MESH), the storm-top divergence (STD) and the
sign. Each spell has its own level. `true`: odds ratio per SD of the sign's own part, the part strength doesn't explain.
wrong: this share of small-hail storms dropped giant hail nobody reported (the made-up truth is drawn, then hidden).
"""
import sys
from multiprocessing import Pool

import numpy as np
import pandas as pd

import clogit as C
import sets
from where import WORK


def one(a):
    true, noise, wrong, strength, seed = a
    rnd = np.random.default_rng(seed)
    names = pd.unique(pd.concat([S.name, F.name]))
    n, sp = len(names), SPELL.reindex(names).to_numpy()
    lev = rnd.normal(0, 0.7, sp.max() + 1)[sp]
    hid = rnd.normal(0, 1, n) + lev
    own = rnd.normal(0, 1, n)
    N = lambda k: rnd.normal(0, k, n)
    u = pd.DataFrame(dict(name=names, sign=0.6 * hid + own + N(noise), mesh=hid + N(noise), std=hid + N(noise), late=0.8 * hid + 0.6 * N(1) + N(noise), eta=strength * hid + np.log(true) * own))
    # The event of each set is drawn by its odds; with `wrong`, a set's event is sometimes just any of its storms.
    d = S[["set", "name", "spell"]].merge(u, on="name")
    d["key"] = d.eta + rnd.gumbel(0, 1, len(d))
    d["tor"] = d.key == d.groupby("set").key.transform("max")
    off = d.set.map({k: rnd.random() < wrong for k in d.set.unique()})
    any_ = pd.Series(rnd.random(len(d)), index=d.index)
    d["tor"] = np.where(off, any_ == any_.groupby(d.set).transform("max"), d.tor)
    r0 = C.odds(d, "sign")
    r1 = C.odds(d, "sign", ["std"], ["mesh"])
    # The fake event: small storms only, the one that becomes strongest.
    small = set(names) - set(d.name[d.tor])
    f = F[F.name.isin(small)][["set", "name", "spell"]].merge(u, on="name")
    f["tor"] = f.late == f.groupby("set").late.transform("max")
    f1 = C.odds(f, "sign", ["std"], ["mesh"])
    return r0["b"], r0["p"], r1["b"], r1["p"], f1["b"], np.hypot(r1["se"], f1["se"]), f1["p"]


if __name__ == "__main__":
    S = pd.read_parquet(f"{WORK}/sets-open.parquet")
    F = pd.read_parquet(f"{WORK}/fakes-mesh_t-open.parquet")
    SPELL = pd.concat([S, F]).drop_duplicates("name").set_index("name").spell
    rounds = int(sys.argv[1]) if len(sys.argv) > 1 else 200
    print(S.tor.sum(), "sets,", F.tor.sum(), "fake sets;", rounds, "rounds. p < .0125, right direction, in % of rounds")
    print("own effect | error of the measures | wrong labels | strength's effect || alone | beside MESH and STD: found, passes, passes with 1.25+ | fake: found, p<.0125 | real beats fake (95%) | all")
    with Pool(3) as p:
        for true, noise, wrong, st in [(1, 0, 0, 1), (1, 0.5, 0.2, 1), (1, 1, 0.2, 1), (1.3, 0.5, 0.2, 1), (1.5, 0.5, 0.2, 1), (1.8, 0.5, 0.2, 1), (1.5, 0.5, 0.4, 1), (1.8, 1, 0.2, 1)]:
            r = np.array(p.map(one, [(true, noise, wrong, st, k) for k in range(rounds)], chunksize=5))
            h = lambda m: f"{100 * m.mean():3.0f}"
            ok = (r[:, 3] < 0.0125) & (r[:, 2] > np.log(1.25))
            beat = r[:, 2] - r[:, 4] > 1.96 * r[:, 5]
            print(f"{true} | {noise} | {wrong} | {st} || {h((r[:, 1] < .0125) & (r[:, 0] > 0))} | {np.exp(np.median(r[:, 2])):.2f}, {h((r[:, 3] < .0125) & (r[:, 2] > 0))}, {h(ok)} | {np.exp(np.median(r[:, 4])):.2f}, {h((r[:, 6] < .0125) & (r[:, 4] > 0))} | {h(beat)} | {h(ok & beat)}", flush=True)
