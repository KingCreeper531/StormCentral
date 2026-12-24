# Part 3, our own base map: what was tested (Dec 23, 2026)

Scripts: this folder (`dry.sh` sizes, `pieces.py` squares, `trim.py` what we need, `speed.py` against CARTO, `ovcmp.py`/`cover.py`/`ovtrim.py` Overture, `build.py` + `demo/` + `shot.mjs` the sample map). Python packages needed: pmtiles mapbox-vector-tile numpy shapely (the environment was deleted to save disk). `bin/pmtiles` is go-pmtiles 1.31.2.
Raw numbers: `base-sizes.txt`, `base-pieces.txt`, `base-overture-coverage.txt`. Pictures: `shots/base-compare-region.png`, `shots/base-compare-street.png` (left CARTO now, right ours).

## Found, most important first
1. **CARTO changed its rules in autumn 2026.** Its public repository (`CartoDB/basemap-styles` README, read directly) says an API key is required, free to 5 million tile requests a month non-commercial and 1 million commercial. Picture tiles without a key already carry an "API KEY REQUIRED" stamp. Vector tiles, which we use, still come without a key (tested), and CARTO's FAQ (search result only) says that may change. From search results of their terms page, which I couldn't open: commercial includes earning by ads, above 1 million it's $500 a month, no caching or proxying of their tiles on a server, no keeping them over 30 days. LICENSE.md in the same repository still says something stricter (enterprise and grants only). Our app sends no key (`src/lib/map/style.ts:155`).
2. **CARTO's tiles are the Protomaps tiles unchanged**: six tiles compared, 1959/1959, 1413/1413, 5439/5442, 14074/14118, 36267/36335, 48144/48181 bytes (theirs built Nov 18, ours Dec 23). So the same style works on both, and a tile we can't serve can be fetched from CARTO one by one.
3. **Straight byte ranges from Cloudflare are about 10 times slower than CARTO.** First byte, 6 at a time over one connection, same tiles: CARTO median 19 to 45 ms, ranges of the world file on Cloudflare 201 to 267 ms (never cached there: `cf-cache-status: DYNAMIC`). Protomaps' own docs warn R2 can take 500 ms or more. And the reader needs 1 or 2 extra trips first (header, directory). So the edge cache is a must, not an extra.
4. **Cloudflare caches files up to 512 MB only** on Free, Pro and Business, counted on the whole file, not the range. One 17 GB file would never be cached. Files under 512 MB with a Cache Rule and "Origin Range Requests: on" are cached in 1 MiB slices. Cache Rules are on every plan (10 on Free); no plan limit for the range setting is written on the page. NOT TESTED: needs a bucket.
5. **Most of the zoomed-out tiles is never drawn.** `landcover` (39 to 64% of the Oklahoma tiles at zoom 0 to 5, unpacked), `earth` and dozens of name languages aren't used by the style. Only what's drawn (names in local, English, Spanish): zoom 0 to 5 shrinks to 12 to 19%, a phone's first screen at zoom 4.5 from 104 to 270 kB to 16 to 42 kB, zoom 7.5 from 128 to 384 kB to 30 to 140 kB.
6. **Buildings and house numbers: OpenStreetMap alone is thin outside big cities.** Same boxes:
   | place | OSM buildings | Overture buildings | OSM numbers | Overture numbers |
   |---|---|---|---|---|
   | Mayfield KY | 315 | 7,917 | 37 | 7,448 |
   | Moore OK | 13,381 | 29,912 | 187 | 23,006 |
   | Tampa | 24,288 | 25,775 | 1,903 | 56,061 |
   | Greensburg KS | 881 | 1,095 | 14 | 0 |
   CARTO's style has a house number layer but draws it transparent.

## Sizes (dry runs of `pmtiles extract`, real answers from the file)
World to zoom 5: 15 MB, 6: 45 MB, 7: 191 MB, 8: 566 MB, 9: 1.6 GB, 10: 3.8, 11: 8.2, 12: 18, all 15: 140.5 GB.
Lower 48 to zoom 11: 694 MB, 12: 1.6 GB, 13: 3.6, 14: 7.7, 15: 17 GB (80 s and 1.4 GB memory just to plan). With Alaska, Hawaii and the territories 17 GB. Oklahoma alone: 247 MB.
In zoom-6 squares, zoom 7 to 15: 59 squares, 20.0 GB, median 285 MB, biggest 1.1 GB (DC to Philadelphia); 13 over 512 MB have to be cut once more.
Average tile: Moore zoom 15 4.2 kB, Tampa 16, New York 65; Greensburg 0.3.

## What the weather style needs
Keep: water, borders, roads, place names, buildings from 14, airports and peaks, parks and woods from 11 or 13, towns' built-up area at 9 to 12, names in local + English + Spanish, highway numbers.
Leave out: `earth`, `landcover`, farmland and the like when zoomed out, paths before 15, shops and other points nobody weather-related needs, all other languages.
Zoom 7 to 15 trimmed: 52 to 76% of the original; without its own buildings from 14 (Overture's instead) 24 to 71%, about half overall. Trimming ran at 1.3 ms a tile in one Python process, so 14 million US tiles take about 5 processor-hours, about 1.3 hours on 4 cores (worked out, not run).
Drawn and compared with the same style: roads, water, borders and names look the same; the faint brown farmland and commercial patches are gone.

## Fonts and icons
MapLibre 6.13 (what we have) can take font files right in the style (`font-faces`): Montserrat Medium and SemiBold as in CARTO's style, Latin 18.7 kB each, extended Latin 32 to 33 kB each, only when needed. Tested in the sample map: works, no font server. SIL Open Font License. Our own labels (warnings, storm cells, reports) use the basemap's font server today, so this also makes them independent of CARTO.
Protomaps' ready fonts: Noto Sans, 76 kB per 256 letters (46 kB packed). Protomaps' icons (28 kB, MIT) have airport, peak, school, interstate shields; no hospital, fire station, mobile home or shelter.

## Overture
Ready-made tile files per release: `overturemaps-extras-us-west-2.s3.us-west-2.amazonaws.com/tiles/2026-12-16.0/` addresses 33 GB, buildings 181 GB; byte ranges work, two releases kept, files expire after about 60 days. No need to read the GeoParquet.
Lower 48: addresses 10 GB, buildings zoom 14 13 GB. With only the number (10 to 11%) or the outline and height (18 to 20%): about 1 GB + 2.5 GB. Average extra tile at zoom 14: Moore 36 kB, Tampa 69, Mayfield 6.
Address licenses, 378,037 addresses in 220 random US tiles: 70.5% public domain (National Address Database), 18.8% public domain under California or Florida law, 10.7% marked "LicenseRef-Proprietary" (Los Angeles, New York City, all Oregon, Colorado, Massachusetts...). Hillsborough FL is CC-BY-4.0. The license is on every address, so the build can keep the public domain ones only.
Gaps, share of built-up area with any address: Nevada 3%, New Hampshire 5, South Carolina 10, Georgia 11, Michigan 21, South Dakota 23, Louisiana 23, Pennsylvania 24, Idaho 36, Missouri 53, Oklahoma 65, Kansas 73; most others 95 to 100.
Mayfield's center, hit by the 2021 tornado, has numbers without houses: numbers stay in the lists after a house is gone. Never say "a house stands here" from a number.
The theme "addresses" is still called alpha by Overture (search result).

## Cost at R2
$0.0185 a GB and month past 10 GB free ($0.015 until March 15 for who signs up before January 1), 1 million writes and 10 million reads free, then $4.50 and $0.36 a million, no traffic cost. Storage counts the peak of each day, averaged over 30 days; rounded up to whole GB.
- US to street level + world to zoom 8, trimmed, with Overture: about 14 GB, about $0.07 a month.
- the same + world to zoom 12: about 24 GB, about $0.26.
- the whole world untouched: 140.5 GB, $2.41 + Overture.
A week with old and new side by side adds a few cents. Workers aren't needed (free only to 100,000 requests a day, then $5 a month).

## The way that fits
- World zoom 0 to 8 as plain single tiles (87,381 files, about 0.2 GB trimmed, 87,381 of the 1 million free writes): one trip, kept by the browser and Cloudflare. This is what everyone sees first.
- Zoom 9 to 15 for the US in squares under 450 MB, read by ranges, Cloudflare caching the slices. Overture's buildings and numbers in files of their own from zoom 14, so they load after the map and never hold it up.
- Outside that, or when a tile of ours doesn't come: the same tile from CARTO, same style (then CARTO's credit has to show).
- Folder per month (`2026-12/`) and a small file that names the current one; never overwrite, delete the old one a week later. Otherwise the reader's safety check on changed files fails and old and new slices mix.
- Second way if the ranges stay slow even cached: normal tile addresses on our own server, reading from R2 and kept by Cloudflare. Or no R2 at all if the server has 20 to 40 GB of disk free (not known).
- Turn it on only when the first screen is measured no slower than CARTO's from a phone.

## Refresh
Protomaps builds daily and keeps a week; Overture comes once a month (mid-month). GitHub's machines: 4 cores, 16 GB memory, 14 GB disk for public repositories, 6 hours a job (search results from GitHub's docs). The 17 GB US file doesn't fit, square by square it does: at most about 2 GB at once. Our download from Protomaps ran at 49 MB/s, 20 GB is about 7 minutes. Scheduled jobs stop after 60 days without activity in the repository.
Checks before switching: number of tiles and size against last month, a few known tiles open, else keep last month's.

## What has to be written on the map
`© OpenStreetMap` always; `© Overture Maps Foundation` with buildings and numbers (their files' own text); `© CARTO` whenever a CARTO tile shows. Also change the privacy page and the allowed addresses in `next.config.ts`.

## Not confirmed
- CARTO's terms page itself, Overture's license page and GitHub's limits page: hosts not allowed here, only seen through search results.
- Speed of cached slices from our own bucket, from a phone, from Europe. All times are from one machine in the Chicago area.
- What "LicenseRef-Proprietary" allows.
- Whether a trimmed file counts as a derived database under OpenStreetMap's license. The build script being in the public repository should meet that either way; my reading, not legal advice.
- Sizes marked "about" are worked out from samples.
