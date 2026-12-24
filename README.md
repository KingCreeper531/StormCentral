# The network's stored looks at the 420 newer days (2023 to 2025)

Made by `tools/tornado-look/v2/scan.py` on branch `tornado-ai-2`; nothing here says whether there was a tornado. No closed day, no compare day, nothing from 2026.

- `net2-00` to `net2-05.jsonl.gz`: a line for each scan: `key` (Level II file), `start`, `day`, `up` (when its Level III files were there), `end` (time of the last ray used), `looks`. 00 and 01 are the 140 days that ideas were chosen by, 02 to 05 the other 280.
- One look: `[storm, azimuth, range in m, whole picture's logit, highest value of the map near the storm, its row, its column, map, inner layer]`. Map: base64 of 8 x 15 half floats (7.5 degrees x 4 km a cell, the storm in the middle). Inner layer: base64 of half floats, `head1_r` at that highest place. `storm` is the number in the table that the looks were picked from, which isn't the one in `storms/newer-days.parquet`: join by place and time, as `netjoin.py` does.
- A look may be used from the later of `up` and `end` + 15 seconds, plus the time to calculate (40 seconds in `netjoin.py`).
- `jobs-00` to `05.json.gz`: the jobs (key, start, vel, kdp, cells, up). The end times are in the lines themselves; there are no `ends` files for these days.
- 88 days have no scan at all. 19 scans about 12 UTC that belong to two days are missing for the second one in 00 and 01.
- The measured rotation (`turn`) is left out; its numbers are in `newer-days.parquet`.
- The network's pictures (14 x 120 x 240) weren't kept.
