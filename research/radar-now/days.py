"""The days and moments of RULE.md, by lot. Prints them and writes days.json."""
import calendar, json, random
r = random.Random(29); out = []
for n in range(24):
    y, m = 2023 + (10 + n) // 12, (10 + n) % 12 + 1
    d = r.sample(range(1, calendar.monthrange(y, m)[1] + 1), 4); shut = set(r.sample(d, 2))
    for x in sorted(d): out.append({"day": f"{y}-{m:02}-{x:02}", "closed": x in shut, "at": [f"{h // 60:02}:{h % 60:02}" for q in range(4) for h in [q * 360 + 5 * r.randrange(72)]]})
json.dump(out, open("days.json", "w"), indent=0); print(len(out), sum(o["closed"] for o in out)); print(*[f"{o['day']} {'closed' if o['closed'] else 'open  '} {' '.join(o['at'])}" for o in out[:6]], sep="\n")
