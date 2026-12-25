"""SPC's outlooks on the points, from the Iowa Environmental Mesonet: spc_YEARS.npz with, for each forecast day and way of choosing the issue (RULES.md, change 1),
the highest step a point lies in (0: no area). usage, in the data folder: spc.py 2015 2016"""
import collections, datetime as dt, io, os, sys, time, urllib.request, zipfile
import numpy as np, shapefile
from shapely import contains_xy, make_valid
from shapely.geometry import shape
from score import D0

T = dict(np.load("truth.npz"))
STEP = {"0.05": 5, "0.15": 15, "0.25": 25, "0.30": 30, "0.35": 35, "0.45": 45, "0.60": 60}
stamp = lambda s: dt.datetime.strptime(str(s), "%Y%m%d%H%M")


def load(day, year):
    f = f"o/spc_{day}_{year}.zip"
    if not os.path.exists(f):
        u = f"https://mesonet.agron.iastate.edu/cgi-bin/request/gis/spc_outlooks.py?d={day}&type=C&year1={year-1}&month1=12&day1=20&hour1=0&minute1=0&year2={year+1}&month2=1&day2=12&hour2=0&minute2=0"
        for k in range(5):
            try:
                b = urllib.request.urlopen(u, timeout=300).read()
                open(f, "wb").write(b)
                break
            except Exception as e:
                print(e, flush=True)
                time.sleep(10)
        time.sleep(2)
    z = zipfile.ZipFile(f)
    n = [x[:-4] for x in z.namelist() if x.endswith(".shp")][0]
    r = shapefile.Reader(**{k: io.BytesIO(z.read(f"{n}.{k}")) for k in ("shp", "shx", "dbf")})
    for s in r.iterShapeRecords():
        q = s.record.as_dict()
        # the general category only shows that there was an issue (on quiet days it is all there is)
        step = 0 if q["CATEGORY"] == "CATEGORICAL" else STEP.get(q["THRESHOLD"], 0)
        yield stamp(q["PRODISS"]), (stamp(q["EXPIRE"]) - dt.timedelta(hours=24)).date(), step, s.shape


if __name__ == "__main__":
    years = [int(y) for y in sys.argv[1:]]
    os.makedirs("o", exist_ok=True)
    # forecast day (its date), SPC's day ahead -> issue time -> areas; an issue without an area counts as well
    issues = collections.defaultdict(lambda: collections.defaultdict(list))
    for day in range(2, 9):
        for y in years:
            for iss, valid, step, g in load(day, y):
                if step and g.points: issues[valid, day][iss].append((step, g))
                else: issues[valid, day][iss] += []
        print("day", day, "read", flush=True)

    def raster(areas):
        out = np.zeros(len(T["lat"]), "u1")
        for step, g in sorted(areas, key=lambda a: a[0]):
            p = shape(g.__geo_interface__)
            out[contains_xy(p if p.is_valid else make_valid(p), T["lon"], T["lat"])] = step
        return out

    then, same, lost = {}, {}, collections.Counter()
    first, last = dt.date(min(years), 1, 1), dt.date(max(years), 12, 31)
    for i in range((last - first).days + 1):
        run = first + dt.timedelta(i)
        for lead in range(2, 8):
            valid = run + dt.timedelta(lead - 1)
            # what people had at 07 UTC: the newest one for that date, from any day ahead
            had = [(iss, d) for d in range(2, 9) for iss in issues.get((valid, d), {}) if iss < dt.datetime(run.year, run.month, run.day, 7)]
            if had:
                iss, d = max(had)
                then[run, lead] = raster(issues[valid, d][iss])
            else: lost["then", lead] += 1
            # the same morning's, the first after 04 UTC
            had = [iss for iss in issues.get((valid, lead), {}) if dt.datetime(run.year, run.month, run.day, 4) <= iss < dt.datetime(run.year, run.month, run.day, 12)]
            if had: same[run, lead] = raster(issues[valid, lead][min(had)])
            else: lost["same", lead] += 1
    print("missing", dict(lost))
    pack = lambda q: (np.array([[(r - D0).days, l] for r, l in q]), np.array(list(q.values())))
    a, b = pack(then)
    c, d = pack(same)
    np.savez_compressed(f"spc_{years[0]}_{years[-1]}.npz", then_key=a, then=b, same_key=c, same=d)
    for l in range(2, 8): print("day", l, "share of days with an area", round(float((d[c[:, 1] == l] > 0).any(1).mean()), 3), "then", round(float((b[a[:, 1] == l] > 0).any(1).mean()), 3), "steps", np.unique(d[c[:, 1] == l]).tolist())
