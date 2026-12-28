"""What Mexico's airports reported on the days of a set, from the Iowa Environmental Mesonet. python airports.py DATA SET"""
import csv, io, json, os, sys, time, urllib.parse
import fetch

def main(data, which):
    assert which == "choose" or os.environ.get("OPEN_TEST") == "1", "the test days are opened once, at the end"
    f = json.loads(fetch.get("https://mesonet.agron.iastate.edu/geojson/network/MX__ASOS.geojson"))["features"]
    at = {x["properties"]["sid"]: (*x["geometry"]["coordinates"][::-1], x["properties"].get("elevation")) for x in f}
    at = {k: v for k, v in at.items() if fetch.S_ + 1 < v[0] < fetch.N and fetch.W < v[1] < fetch.E_}
    rows = []
    for day in sorted({t.date() for t in fetch.moments(which)}):
        a = fetch.D.datetime.combine(day, fetch.D.time()) - 60 * fetch.MIN; b = a + fetch.D.timedelta(hours=26)
        q = [("station", s) for s in at] + [("data", "wxcodes"), ("sts", f"{a:%Y-%m-%dT%H:%MZ}"), ("ets", f"{b:%Y-%m-%dT%H:%MZ}"), ("tz", "Etc/UTC"), ("format", "onlycomma"), ("latlon", "no"), ("missing", "empty"), ("trace", "empty"), ("report_type", "3"), ("report_type", "4")]
        text = fetch.get("https://mesonet.agron.iastate.edu/cgi-bin/request/asos.py?" + urllib.parse.urlencode(q)).decode()
        rows += [(r["station"], r["valid"], r["wxcodes"] or "") for r in csv.DictReader(io.StringIO(text))]
        time.sleep(1.2)
    json.dump({"at": at, "rows": rows}, open(f"{data}/airports-{which}.json", "w")); print(len(at), "airports", len(rows), "reports")

if __name__ == "__main__": main(*sys.argv[1:])
