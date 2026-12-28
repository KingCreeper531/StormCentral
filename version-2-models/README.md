# Path 2's models, version 4, for version 2 of the join

2026-12-28 09:54 UTC. The files as they were learned, nothing changed. An experiment, never a warning.

- `models-4.tar.xz` (12 MB): 20 tree models, 10 networks, the curves. SHA-256 a6e02fb1d28d0efe4843c3fe75f0b799d01a5f05d651e025bf2173a3be038ea2
- `models-4.sha256`: every file in it, the list pushed on 2026-12-25. Unpacked from this package, all fit.
- `packages-read.txt`: Python 3.13.18, for `fields.py`, `places.py`, `surroundings.py`. `packages-score.txt`: the same Python with torch, for `score.py` (it alone can do both). Ubuntu 24.04, 4 cores, no graphics card.
- Code: `tools/tornado-early` on `tornado-early` at abb424070, with `tools/tornado-look` and `tools/tornado-proof` beside it.
- `proof/`: `score.py`'s own rows, not rounded, for 2024-02-18 (quiet, 77 rows), 2025-04-17 (254) and 2024-05-26 (big, 3,133), all three from the 232 used days and read with today's code. `sums.json`: numbers of every step before, to find where a difference begins. Scored from this package.

**The way:** `fields.py <fields> <days> 4`; `places.py <fields> <tables> "" <days>` (the empty text means: no truth); `surroundings.py <tables> <air> <days> 2`, where the air's folder is called `env` and lies beside the tables' folder; `score.py <models> <fields> <tables> <days> <out>`. No DAYS, PAST, MODELS or OPEN in the environment.

**How equal to expect it:** made twice on this machine and once on another (round 15's loader), values were the same. Other processors can differ in the last digits, so compare `blend` to about 1e-6 and the rows exactly; a place right at 0.01 can fall to either side.

## On days in 2027
**Fine by the code, looked through and not tried on real files after 2025:** no year in the archives' paths, folds from the calendar (2027-01-05 is fold 1), the hour and the season aren't used by these models. For days to come no fold's models have learned from them; use the day's own fold all the same, it is the version as counted.

**What would break, or worse, go wrong quietly:**
1. **HRRR missing or replaced.** `surroundings.py` leaves the air empty and goes on; the trees still give a chance, a worse one. NOAA plans RRFS as its successor. Check after every run that `e_stp_avg` is there for nearly all rows, and stop if not. A renamed product inside the file stops with an error (u1, v1, u6, v6) or is left out (others).
2. **MRMS scans missing or in another form.** A step that can't be read is only counted (`missing`, of 381 a day; the tables' metadata has it too), and the program goes on. Another grid size or packing makes every step count as missing. Stop above some number fixed beforehand.
3. **Another way of making the rotation or HRRR's fields** at NOAA changes the numbers without any error. The spread of `lls_max3` and `e_stp_avg` over a week shows it best.
4. **Too early.** A day reaches to 12:45 UTC of the next morning, and the air uses runs up to 12 UTC. Read a day not before about 15 UTC of the next day. A day that was read stays as it is, also with gaps.
5. **Upload times.** The real one counts if it is within a day of the scan; otherwise two minutes (the air: an hour) are assumed. Files that NOAA uploads again within the day look later than they were.
6. **`read_new.sh` refuses** every day from 2026 on and all that aren't in `to-read/version-2.txt`, on purpose. Don't loosen it; the new program needs a check of its own. `fields.py` itself only leaves out `closed-days.txt`, and it knows nothing of the closed days of 2026: **the list it is given has to be right.**
7. **The truth** in `places.py` ends with 2025. With "" it isn't used; without it, days of 2027 would look as if there had been no tornado.
