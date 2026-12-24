# Sensors left out by their own year alone: hardly any change, a jump of 17 C in a month, a summer no warmer than the winter, ice in summer.
import json
W = json.load(open("water.json")); days = sorted(W); S = {}
for d in days:
    for k, v in W[d].items(): S.setdefault(k, {})[d] = v
bad = {k for k, v in S.items() if (len(v) >= 6 and (max(v.values()) - min(v.values()) < 3 or any(abs(v[a] - v[b]) > 17 for a, b in zip(days, days[1:]) if a in v and b in v)))
       or ("2026-07-15" in v and "2026-01-15" in v and v["2026-07-15"] < v["2026-01-15"] + 2) or any(v.get(f"2026-{m}-15", 99) < 1 for m in ("06", "07", "08", "09"))}
json.dump(sorted(bad), open("bad.json", "w")); print(len(S), "gauges,", len(bad), "left out")
