"""Writes src/lib/canada-cities-data.ts: the places Environment Canada has a city forecast for, with their time zones.

pip install timezonefinder && python scripts/make-canada-cities.py
"""

import datetime
import json
import pathlib
import urllib.request

from timezonefinder import TimezoneFinder

URL = "https://api.weather.gc.ca/collections/citypageweather-realtime/items?f=json&limit=2000"
OUT = pathlib.Path(__file__).parent.parent / "src/lib/canada-cities-data.ts"

with urllib.request.urlopen(URL, timeout=120) as answer:
    features = json.load(answer)["features"]
finder = TimezoneFinder()
zones: dict[str, list[str]] = {}
for f in features:
    lon, lat = f["geometry"]["coordinates"][:2]
    place = f"{f['properties']['identifier']} {round(lat, 2):g} {round(lon, 2):g}"
    zones.setdefault(finder.timezone_at(lng=lon, lat=lat), []).append(place)
day = datetime.date.today()
lines = "".join(f'  "{zone}":\n    "{",".join(sorted(places))}",\n' for zone, places in sorted(zones.items()))
OUT.write_text(
    f"""/**
 * The places Environment Canada writes a city forecast for ({day:%B} {day.day}, {day.year}): its id, latitude and longitude, by
 * time zone. Its answers have no zone. Made with scripts/make-canada-cities.py; a place it adds later is only missed.
 */
export const CANADA_CITIES: Readonly<Record<string, string>> = {{
{lines}}};
""",
    encoding="utf-8",
)
