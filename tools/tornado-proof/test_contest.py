"""python test_contest.py: the contest's count on made-up tornadoes and marks (needs shapely, no files)."""
import numpy as np
import pandas as pd

import contest as C
import judge as J
import prepare

rng = np.random.default_rng(3)
days = [str(d.date()) for d in pd.date_range("2021-04-01", periods=120)]
C.DRAWS = 2000


def tornado(day, k, t, lat, lon):
    p = [t, t + 600, lat, lon, lat, lon, 1, f"{day}/{k}"]
    return {"pieces": [p], "t0": t, "t1": t + 600, "ef": 1, "id": p[7], "lat": lat, "lon": lon, "day": day}


tor, storms = [], []
for day in days:
    b = prepare.run.begins(day)
    for k in range(6):  # far apart, one an hour or so; the first three bring a tornado
        t, lat, lon = b + 7200 + 9000 * k, 30 + 2.5 * k, -100 + rng.uniform(0, 5)
        storms.append((day, t, lat, lon, k < 3, f"{day}-{k}"))
        if k < 3:
            tor.append(tornado(day, k, t + 900, lat, lon))


def said(skill, noise, move=0.0, late=0):
    """Rows with a score that knows the outcome as far as `skill` lets it."""
    q = pd.DataFrame(storms, columns=["day", "t", "lat", "lon", "yes", "id"])
    return q.assign(score=skill * q.yes + rng.normal(0, noise, len(q)), t=q.t + late, lat=q.lat + move / J.KM, east=0.0, north=0.0).drop(columns="yes")


good, poor = said(1, 0.4), said(1, 2.0)
level = float(np.quantile(good.score, 0.6))
r = C.contest(good, poor, days, tor, [], level, [("again", said(1, 0.5))])
x = r["main"]["right"]
assert r["verdict"] == C.WORDS[1] and x["range"][0] > 0 and r["marks"]["ours"] == r["marks"]["rebuild"]
assert r["main"]["ahead"]["ours"] + r["main"]["now"]["ours"] == x["ours"] and r["main"]["now"]["ours"] == 0  # all stand 15 minutes before
assert x["ours"] == r["main"]["found"]["ours"] == r["main"]["at 5 km"]["ours"] == r["main"]["within 15 minutes"]["ours"]
assert "recipe, with one change (it learns from all objects), " in C.sentence(r, change="it learns from all objects") and "change" not in C.sentence(r)
assert "better" not in C.sentence(r) and "is better than our rebuild" in C.sentence(r, True)

# The other way round, and with itself.
assert C.contest(poor, good, days, tor, [], float(np.quantile(poor.score, 0.6)))["verdict"] == C.WORDS[-1]
same = C.contest(good, good, days, tor, [], level)
assert same["verdict"] == C.WORDS[0] and same["main"]["right"]["difference"] == 0 == same["main"]["found"]["difference"] and same["points the other way"] == []

# One other count that doesn't agree takes the verdict away.
assert C.contest(good, poor, days, tor, [], level, [("worse", said(0, 1))])["verdict"] == C.WORDS[0]

# 7 km off: right at 10 km, not at 5. Eight minutes too early for 15 minutes: right within 30 only.
off = C.contest(good.assign(lat=good.lat + 7 / J.KM), good, days, tor, [], level)["main"]
assert off["right"]["difference"] == 0 and off["at 5 km"]["ours"] == 0 < off["at 5 km"]["rebuild"]
soon = C.contest(good.assign(t=good.t - 480), good, days, tor, [], level)["main"]
assert soon["right"]["difference"] == 0 and soon["within 15 minutes"]["ours"] == 0 < soon["within 15 minutes"]["rebuild"]
# On the ground when the mark begins: now, not ahead.
assert C.contest(good.assign(t=good.t + 1000), good, days, tor, [], level)["main"]["ahead"]["ours"] == 0

# A warning that covers everything leaves no right mark before or without one.
from shapely.geometry import box  # noqa: E402

war = [{"t0": 0, "t1": 4e9, "area": box(-130, 20, -60, 55)}]
assert C.contest(good, poor, days, tor, war, level)["main"]["before or without a warning"]["ours"] == 0
print("all right")
