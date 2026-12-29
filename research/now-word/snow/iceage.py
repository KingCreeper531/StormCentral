"""RULE-ICE-AGE.md, counted: `iceage.py <folder of get.py>`."""
import collections as C, random, count
def ci(q, yes):
    by = C.defaultdict(lambda: [0, 0])
    for l in q: by[l[0]][0] += yes(l); by[l[0]][1] += 1
    v = list(by.values()); random.seed(1)
    o = sorted(sum(a for a, _ in s) / sum(b for _, b in s) for s in (random.choices(v, k=len(v)) for _ in range(1000)))
    return f"{100 * sum(a for a, _ in v) / sum(b for _, b in v):.0f} ({100 * o[25]:.0f}-{100 * o[974]:.0f}) of {len(q)} cases, {len(v)} days"
all_ = {}
for winter in (2022, 2023, 2024):
    q = []
    for s, rows in count.load(winter).items():
        rows = [r for r in rows if not r[3]]
        for a, b in zip(rows, rows[1:]):
            if "FZ" in a[1] and 55 * 60 <= b[0] - a[0] <= 75 * 60: q.append((a[0] // 86400, "FZ" in b[1], bool(b[1] & {"RA", "DZ"}) and "FZ" not in b[1] and (b[4] is None or b[4] > .56), s))
    all_[winter] = q
for name, ws in (("2022/23", [2022]), ("2023/24", [2023]), ("2024/25", [2024]), ("the two new ones", [2023, 2024]), ("all three", [2022, 2023, 2024])):
    q = [l for w in ws for l in all_[w]]
    print(f"{name}: freezing rain or drizzle again in {ci(q, lambda l: l[1])}; plain rain above freezing in {ci(q, lambda l: l[2])}; {len({l[3] for l in q})} airports")
