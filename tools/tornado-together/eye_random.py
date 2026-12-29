"""
The check that moving marks to other days can't give (hardly one of them falls into a warning): marks without any skill at random minutes of the real warnings.

  python eye_random.py <work>

In every warning a mark begins with the same chance in every minute, whatever comes of the warning. It reads no mark of either version. The fair way of B has to say 1.
"""
import sys

import numpy as np

import eye

if __name__ == "__main__":
    days = eye.named()
    tor, war = eye.truth(sys.argv[1], days)
    lev, none = {"version 2": {"strong": 9.0, "low 2": 9.0}}, {"version 2": __import__("pandas").DataFrame({c: [] for c in ("day", "t", "lat", "lon", "east", "north", "id", "score")})}
    res = eye.gather(sys.argv[1], none, lev, days, tor, war)
    w = __import__("pandas").read_csv(eye.os.path.join(eye.HERE, "eye-weights.csv"), dtype={0: str})
    w, key, out = dict(zip(w.day, w.weight)), ("version 2", "low 2"), []
    for k in range(20):
        r = np.random.default_rng(k)
        moved = []
        for x in res:
            W = []
            for _, y, g in x["lists"][key]["warnings"]:
                at = np.flatnonzero(r.random(len(y)) < 0.01)
                W.append((int(at[0]) if len(at) else -1, y, g))
            moved.append(x | {"lists": {key: {"warnings": W}}})
        b = eye.part_b(eye.Sums(days, moved, w), key)
        out.append((float(b["simple, times"].split()[0]), b["middle"], b["at 1.5 or more"]))
        if k < 3:
            print(b)
    a = np.array(out, float)
    print(f"20 times: simple way {a[:, 0].mean():.2f} ({a[:, 0].min():.2f} to {a[:, 0].max():.2f}), fair way {a[:, 1].mean():.2f} ({a[:, 1].min():.2f} to {a[:, 1].max():.2f}), at 1.5 or more {int(a[:, 2].sum())} times")
