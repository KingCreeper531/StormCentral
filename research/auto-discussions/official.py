"""How SPC's own discussions about severe storms did on the days of a folder, over the hours each was valid (context, not a contest).
AD_DATA=... python3 official.py choose"""
import sys
from common import *
days = sorted({d for _, d, _ in runs(sys.argv[1])}); n = right = drawn = good = found = total = 0; season = {}; quiet = [0, 0]; sizes = []
for d in days:
    a = datetime.strptime(d + "12", "%Y%m%d%H").replace(tzinfo=timezone.utc); b = a + timedelta(days=1)
    ms = [m for y in {a.year, b.year} for m in discussions(y) if a <= m[0] < b] if os.path.exists(f"{S}/obs/mcd{b.year}.zip") else [m for m in discussions(a.year) if a <= m[0] < b]
    day = reports_between(a, b); inside = set(); total += len(day)
    for t, e, g, _ in ms:
        sq = squares_in(g); rs = reports_between(t, e); n += 1; sizes.append(sq.sum() * KM * KM)
        hit = [r for r in rs if 0 <= round(r[3]) < ROWS and sq[round(r[3]), round(r[2])]]; right += bool(hit); inside |= {r for r in hit if r[0] < b}
        drawn += sq.sum(); good += (sq & hits(rs)).sum()
    found += len(inside); k = next(s for s, m in SEASONS.items() if a.month in m); season.setdefault(k, []).append(len(ms))
    if len(day) <= 4: quiet[0] += len(ms); quiet[1] += 1
print(f"{len(days)} days, {n} discussions: right {right / n:.2f}, found {found / total:.2f} of {total}, for nothing {1 - good / drawn:.2f}, median {np.median(sizes):.0f} km2")
print({k: round(np.mean(v), 2) for k, v in season.items()}, "a day; quiet days", round(quiet[0] / max(1, quiet[1]), 2), f"({quiet[1]} days)")
