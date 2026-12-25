"""Does the rain of AORC's hour h fall before h or after it? Against rain gauges at airports (Iowa State), September 2021."""
import csv, io, time, urllib.request
import numpy as np
import rain

lat, lon = rain.axis("latitude", 4201, 128), rain.axis("longitude", 8401, 256)
print(lat[:2], lat[-1], lon[:2], lon[-1], np.frombuffer(rain.zstandard.ZstdDecompressor().decompressobj().decompress(rain.get("2021.zarr/time/0")), "<f8")[:2] - 1609459200)
STATIONS = {"PHL": (39.873, -75.227), "EWR": (40.683, -74.169), "ATL": (33.63, -84.44), "MSY": (29.99, -90.25), "DSM": (41.53, -93.65)}
u = "https://mesonet.agron.iastate.edu/cgi-bin/request/asos.py?" + "&".join(f"station={s}" for s in STATIONS) + "&data=p01m&year1=2021&month1=8&day1=20&year2=2021&month2=9&day2=25&tz=UTC&format=onlycomma&latlon=no&trace=empty&missing=empty&report_type=3"
rows = list(csv.DictReader(io.StringIO(urllib.request.urlopen(u, timeout=120).read().decode())))
first = np.datetime64("2021-08-20T00")
for s, (a, b) in STATIONS.items():
    got = np.zeros(900)
    for r in rows:
        if r["station"] == s and r["p01m"]:
            # A report at 13:53 has what fell since 12:53: it counts for the hour that ends at 14.
            k = int((np.datetime64(r["valid"].replace(" ", "T")) + np.timedelta64(30, "m") - first) // np.timedelta64(1, "h"))
            if 0 <= k < 900:
                got[k] = max(got[k], float(r["p01m"]))
    y, x = int(np.abs(lat - a).argmin()), int(np.abs(lon - b).argmin())
    h0 = int((first - rain.HOUR0).astype(int))
    mine = np.zeros(900)
    blocks = {}
    for k in range(900):
        yr, t, i = rain.where_in_time(h0 + k)
        if (yr, t) not in blocks:
            blocks[yr, t] = rain.block(yr, t, y // 128, x // 256)
        mine[k] = blocks[yr, t][i, y % 128, x % 256]
    print(s, round(got.sum()), round(float(np.nansum(mine))), "mm; agreement when AORC is moved by -2..2 hours:", [round(float(np.corrcoef(got[5:-5], np.nan_to_num(mine)[5 - m : 895 - m])[0, 1]), 2) for m in (-2, -1, 0, 1, 2)])
