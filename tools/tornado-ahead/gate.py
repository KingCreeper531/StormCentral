"""
The gate's number (GATE.md): at nearly the same chance of net-line, in how many of 100 pairs is the score higher for the storm with a tornado to come?

  python gate.py power                          what the gate can see, with made-up scores on the real rows
  python gate.py count <folder with scores.parquet>
"""
import sys

import numpy as np
import pandas as pd

import pairs as P


def weights(q):
    """Every tornado weighs the same, and so does every ordinary storm and half hour."""
    half = q.t // 1800
    key = np.where(q.y == 1, "t" + q.who.astype(str), q.day + "/" + q.storm.astype(str) + "/" + half.astype(int).astype(str))
    return 1 / pd.Series(key).groupby(key).transform("size").to_numpy()


def blocks(q):
    b = pd.to_datetime(q.day).map(lambda d: d.toordinal() // P.BLOCK)
    return np.unique(b, return_inverse=True)[1]


def number(q, score, times=None, same_day=False):
    y, b, day = (q.y == 1).to_numpy(), blocks(q), q.day.to_numpy()
    need = (lambda i, j: day[j] == day[i]) if same_day else None
    parts = P.wins(q.base.to_numpy(), np.asarray(score, float), y, weights(q), b, need)
    return P.counted(parts, P.drawn(b.max() + 1) if times is None else times)


def without_big(q, k=3):
    n = q[q.y == 1].groupby("day").who.nunique().sort_values(ascending=False)
    return q[~q.day.isin(n.index[:k])], list(n.index[:k])


def say(name, q, s):
    one, many = number(q, s)
    v = np.percentile(many, [0.5, 5, 95, 99.5])
    print(f"{name}: {one:.1f}  90% {v[1]:.1f} to {v[2]:.1f}  99% {v[0]:.1f} to {v[3]:.1f}")
    return one, many


def power():
    import gate_rows

    q = gate_rows.rows()
    q = q[q.y != -1].reset_index(drop=True)
    storm = pd.factorize(q.day + "/" + q.storm.astype(str))[0]
    r = np.random.default_rng(2)
    print(len(q), "rows,", int((q.y == 1).sum()), "yes; three biggest days", without_big(q)[1])
    for shift in (0, 0.18, 0.25, 0.35, 0.5):
        got, low = [], []
        for _ in range(40):
            # Half of a score belongs to the storm, half to the moment.
            z = (r.normal(size=storm.max() + 1)[storm] + r.normal(size=len(q))) / 2**0.5 + shift * (q.y == 1)
            one, many = number(q, z, P.drawn(blocks(q).max() + 1, draws=2000))
            got.append(one)
            low.append(np.percentile(many, 0.5))
        got, low = np.array(got), np.array(low)
        print(f"  true lead {shift}: middle {np.median(got):.1f}, 99% range reaches {np.median(got - low):.1f} below, passes 55 and range {np.mean((got >= 55) & (low > 50)) * 100:.0f} of 100")


def count(folder):
    a = pd.read_parquet(f"{folder}/scores.parquet")
    if "y" not in a:  # scored without the truth: it is put beside the scores only here
        n = len(a)
        a = a.merge(pd.read_parquet(f"{folder}/moments.parquet")[["day", "storm", "t", "y", "who", "ahead", "had", "base", "vrot_place"]], on=["day", "storm", "t"], validate="one_to_one")
        assert len(a) == n
    q = a[a.y != -1].reset_index(drop=True)
    print(f"{len(q)} rows, {(q.y == 1).sum()} with a tornado to come: {q[q.y == 1].who.nunique()} tornadoes on {q[q.y == 1].day.nunique()} days")
    small, big = without_big(q)

    def part(name, r, ways=("A", "B", "control", "control_old")):
        print(f"\n{name}: {(r.y == 1).sum()} yes, {(r.y == 0).sum()} no")
        got = {w: say(f"  {w}", r, r[w]) for w in ways}
        d = got["A"][1] - got["control"][1]
        v = np.percentile(d, [0.5, 5, 95, 99.5])
        print(f"  A minus control: {got['A'][0] - got['control'][0]:+.1f}  90% {v[1]:.1f} to {v[2]:.1f}  99% {v[0]:.1f} to {v[3]:.1f}")
        return got

    all_, rest = part("ALL (decides)", q), part(f"without {', '.join(big)}", small)
    three = part("only rows with all three looks", q[q.looks == 3].reset_index(drop=True))
    A, C = all_["A"], all_["control"]
    met = {
        "55 or more": A[0] >= 55,
        "99% range above 50": np.percentile(A[1], 0.5) > 50,
        "above 50 without the three biggest days": rest["A"][0] > 50,
        "above both controls": A[0] > max(C[0], all_["control_old"][0]),
        "above both controls without the three biggest days": rest["A"][0] > max(rest["control"][0], rest["control_old"][0]),
        "above both controls with all three looks": three["A"][0] > max(three["control"][0], three["control_old"][0]),
    }
    print()
    for k, v in met.items():
        print("met   " if v else "MISSED", k)
    print("GATE", "PASSED" if all(met.values()) else "NOT PASSED")
    print("\n--- shown beside it, decides nothing")
    no = q.y == 0
    level = np.nanpercentile(q.vrot_place[no], 80)
    for name, k in (
        ("tornado 3 to 15 minutes ahead", no | (q.ahead < 15)),
        ("15 to 30 minutes ahead", no | (q.ahead >= 15)),
        ("no rows only from storms that never had a tornado", (q.y == 1) | ~q.had),
        (f"clear sign: rotation of {level:.0f} m/s and more (1 in 5 of the ordinary rows)", q.vrot_place >= level),
        ("radar within 100 km", q.km <= 100),
        ("farther", q.km > 100),
    ):
        part(name, q[k].reset_index(drop=True))
    for w in ("A", "control"):
        one, many = number(q, q[w], same_day=True)
        print(f"\nonly pairs of the same day, {w}: {one:.1f}  99% {np.percentile(many, 0.5):.1f} to {np.percentile(many, 99.5):.1f}")
    down = a[a.y != 1].reset_index(drop=True)
    down = down.assign(y=(down.y == -1).astype(int))
    part("tornado on the ground, just over or under 3 minutes away, against the no rows", down)


if __name__ == "__main__":
    if sys.argv[1] == "power":
        power()
    else:
        count(sys.argv[2])
