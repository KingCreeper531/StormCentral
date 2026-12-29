"""The hours by lot of RULES.md (seed 31), always drawn in the same order, so that no part can be drawn again."""
import datetime as D, random
Z = D.timezone.utc
def span(a, b):  # full hours from a to b (days, b left out), with room for a run two hours old and six hours after
    a, b = (int(D.datetime(*x, tzinfo=Z).timestamp()) for x in (a, b))
    return list(range(a + 3 * 3600, b - 7 * 3600, 3600))
r = random.Random(31)
LOT = {}
for part, name, n, spans in (
    ("choosing", "winter", 300, [((2020, 12, 3), (2021, 4, 1)), ((2021, 11, 1), (2022, 4, 1))]),
    ("choosing", "summer", 150, [((2021, 4, 1), (2021, 11, 1))]),
    ("closed", "winter", 300, [((2024, 11, 1), (2025, 4, 1))]),
    ("closed", "summer", 150, [((2025, 4, 1), (2025, 11, 1))]),
    ("today", "winter", 100, [((2026, 11, 5), (2026, 12, 21))]),
): LOT.setdefault(part, {})[name] = sorted(r.sample([h for s in spans for h in span(*s)], n))
