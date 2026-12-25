# What is to be seen? A blind look at 48 storms

`list.csv`: 48 storms, some with a tornado soon after the last scan, some without one. How many of each isn't said here. They were all picked in the same way: a place where this path saw rotation, never the place or minute of a tornado report.

| Column | |
|---|---|
| `radar` | the radar to look at (Level 2 scans: `unidata-nexrad-level2`, folder year/month/day/radar) |
| `lat`, `lon` | where the rotation is at `scans_to_utc` |
| `moves_east_ms`, `moves_north_ms` | how it moves, m/s, to find it in the earlier scans |
| `scans_from_utc`, `scans_to_utc` | only scans that **began** in this half hour; nothing later |

**For each storm, before the key is opened:** the chance of a tornado within 10 km of the moving place in the 20 minutes after `scans_to_utc`, 0 to 100; what was seen; which one sign weighed most. Every storm gets a number, also the unclear ones. All 48 answers are pushed together and not changed afterwards.

**Not to be opened before that:** `WHERE-LOST.md` and `results/` on this branch, tornado records, storm reports, warnings, other sessions' tables or chances for these days, later scans.

**The key** (`key.csv`) is sealed: SHA-256
`f2ed1265cd66623bb05b9a31480d29f498f0c4ba90c450aa533bf6bb2de540e6`
`key.csv.enc` is the same file, locked (AES-256). It is opened when the answers are pushed.

**How it will be counted,** fixed on 2026-12-25 09:15 UTC, before any scan was looked at:
- **The number:** of 100 pairs of a storm with a tornado and one without, in how many the one with the tornado got the higher chance (equal: half). 50 is guessing. Range: 90%, storms drawn again 10,000 times.
- **"There was something to see"** if it is 65 or more and the range lies above 50.
- The same against the ordinary storms with a warning alone, and beside it this path's own chance, which was made about equal for both kinds when they were drawn.
- Signs named are listed for both kinds: how often each was seen with a tornado and without.
- With so few storms only a clear difference can show. A yes is a reason to build something and test it on other days, not a gain. A no doesn't show that there is nothing to see.
