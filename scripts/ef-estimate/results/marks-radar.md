Written before any radar data was measured or scored. Radar alone.

Sample: NCEI Storm Events tornadoes 2013-2026, county pieces joined, nearest WSR-88D within 160 km. All EF3+, random draws of EF2/EF1/EF0,
scored with weights so the mix is the real one. EFU (unknown) is not scored.
Split: by whole convective day (12-12 UTC), 60 % fit / 40 % held out, by a hash of the date. All choices are made on the fit days
(cross-validated by day). Held-out days are scored once.
Model gives chances for EF0,1,2,3,4+; the range is made from them by a rule fixed on the fit days.
Dumb guess: always "EF0 to EF1". Second baseline: chances from the distance to the radar only.

PASS needs ALL of these on held-out days (natural mix, 95 % intervals by resampling days):
 A right at least as often as the dumb guess (no more than 1 point lower), AND official EF3+ given a range topping out at EF1 or lower: <= 10 %
 B average range width <= 2.5 classes (of five: 0,1,2,3,4+)
 C ranked probability skill >= 0.10 over the plain climate mix and over distance only, interval above 0
 D forced to two neighbouring classes like the dumb guess, right >= 2 points more often than it, interval above 0
 E official EF2+ inside the range >= 60 % (dumb guess: 0 %)
 F official EF0-1 given a range starting at EF2 or higher: <= 5 %
Primary: all distances to 160 km. Secondary, declared now: only <= 100 km (then nothing may be shown farther out). No other subgroup can pass.
Also reported whatever comes out: bands 0-60, 60-100, 100-160 km; EF3+ whose range tops out below EF3.
2026-12-24T02:52:45Z
