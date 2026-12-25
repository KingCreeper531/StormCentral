# Log of our rebuild of TORP's published recipe
Every try, also the failed ones. Times UTC.

- **2026-12-25** The full paper, Mahalik 2019 and NSSL's 2024 testbed report read (RECIPE.md). shareok.org is closed to us.
- **One day (2013-05-20 UTC):** 675 volumes, none failed. 3.3 MB and 0.5 s of one core each, 7 a second on 4 cores. The highest shear within 10 km of a tornado's point is over 0.006 in 94 of 100 (82 of 87; the paper: 92 of all, 98 of surveyed ones). In the pictures the tornadic ones sit on the couplet at the hook.
- Seen there: near the radar and at the edge of folded patches there are strong false objects (shear over 0.03). That is what the paper describes too.
- `ten-circulations.png`: ten found circulations of that day (reflectivity, unfolded velocity, shear; the circle is 2.5 km).
- **Unfolding.** First a method of our own. Held against NOAA's own unfolded velocity on 78 scans of 36 learning days (July to December 2022, near reports; counter of the branch tornado-scans, no tornado truth): ours made 6 false rotations of 15 m/s and more, the app's `unfoldSweep` on main 1; scans with more than 1 of 100 gates a fold off: 4 of 100 against 0; of 30 rotations of 25 m/s and more 4 against 2 had a shear that differs by over a fifth. **Ours thrown away, main's taken.** The first 1,500 or so volumes were read again. The one day above was read with ours.
- **Which volumes:** all of 2011 to 2018 within 5 minutes of a report's point, nearest radar. 2011 to 2016: 264,991, of them 180,443 since the radar had dual polarisation (dual.json, found by halving). Read: all 14,976 with a tornado's point nearby and 50,000 of the 165,467 others, by lot. 2017 and 2018: all 7,358 and 25,000 of 65,496. The paper had 86,124 for all eight years; why ours are more isn't clear.
