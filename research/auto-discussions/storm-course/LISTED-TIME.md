# When is a storm where the list says it is?
The radar storm list (IEM nexrad_attr, live and archive) gives each storm the time its radar's round BEGAN (it equals the round's start in the NWS files; live on 2026-12-24 for 7 of 8 radars to the second, the eighth within 20 s). A round takes 4 to 7 minutes, and a storm is measured in several of its scans.

Measured: the list's place and motion against the same radar's lowest reflectivity scan (NWS N0B, with its own time), where along the storm's motion the strongest echo lies. Storms of 55+ dBZ, 10+ knots, 30 to 140 km from the radar; 40 stretches of 2 hours on 10 days for each half; ranges from drawing whole stretches again (200 times).

**The strongest echo gets to the listed spot 2.0 minutes (1.7 to 2.3) after the listed time; on the ten later days, looked at once, 2.1 (1.7 to 2.4).** In km it grows with the storm's speed (about 1.2 km at 15 to 20 knots, 4 km over 50), so it is time and not only a storm that leans; it hardly changes with how high the strongest echo is, is larger for longer rounds, and larger near the radar (2.6 to 2.8 min within 60 km, 1.2 to 1.3 beyond 100 km), where more scans go through the storm.

Not shown: that all of it comes from the round's length; what remains of the 4 minutes others found; storms under 10 knots or weaker than 55 dBZ.

## Correction, the same evening: true for now, not for arrivals further ahead
On 12 fresh days (2022 to 2026, 24 stretches, 5,544 storm scans) the rule set before was: with 2 minutes added the error must be nearer 0 at every lead. **It wasn't, so the app keeps the listed time.** Minutes the app puts the storm too far on, by minutes after the listed time:

| after the listed time | as it is | with 2 minutes added |
|---|---|---|
| up to 2 | +2.1 | +0.1 |
| 2 to 7 | +1.8 | -0.2 |
| 7 to 12 | +1.3 | -0.7 |
| 12 to 17 | +0.8 | -1.2 |
| 17 to 22 | -0.1 | -2.1 |
| 22 to 31 | -1.1 | -3.1 |

Why it turns isn't fully explained. Part of it: the same strong storms, followed on the list itself, get ahead of their listed motion (0.8 min after 20 minutes, 1.5 after 26). All storms together don't (ratio 0.98 to 0.99). Tried and not the reason: storms that have ended since, rain beside the path, new tracks. Single storms scatter far more than any of this: after 17 to 22 minutes 8 of 10 lie between 10.6 minutes late and 9.2 early.

The first line's words on a clock that allows for the 2 minutes, on the same 12 days, app unchanged: moving away came within 10 miles 0.13%, coming toward you 92%, passing within 5 miles of the distance told 85%, side 99% (storms followed 45+ minutes, or past the place).

## Where a tornado is, seen from a TVS on the list (tvs.py, tvs2.py)
44 tornado days of 2022 to 2025, NOAA Storm Events tracks of 4+ minutes, a TVS within 20 km at its scan, some 600 tornadoes; two halves of days, much alike. At the scan: 6.5 km behind and 4 to 5 km to the right (behind 81 to 84%, right 75 to 82%), which agrees with the tornado sessions. But the mark stands still and the list is 8 minutes old in the middle (one look, 2026-12-24): 9 minutes after the listed time the tornado is behind it in only 22 to 25%, still to the right in 77 to 84%, about 5 miles away (80% within 9), more than 2 miles in over 9 of 10. A straight line between a track's ends is assumed.

## low
```
all scans                          n  36518  along -2.0 km (-2.4 to -1.8)  across -0.5  speed 1.12 km/min  => +1.8 min (+1.6 to +2.1)
the round's own lowest scan        n   6955  along -2.1 km (-2.4 to -1.8)  across -0.6  speed 1.06 km/min  => +2.0 min (+1.7 to +2.3)
scans 1 to 4 min later             n   4821  along -2.5 km (-3.0 to -2.1)  across -0.8  speed 1.23 km/min  => +2.0 min (+1.7 to +2.4)
scans 4 to 7 min later             n   7956  along -1.9 km (-2.4 to -1.7)  across -0.5  speed 1.08 km/min  => +1.8 min (+1.6 to +2.2)
scans 7 to 10 min later            n   7588  along -1.8 km (-2.2 to -1.6)  across -0.5  speed 1.12 km/min  => +1.6 min (+1.4 to +2.0)
scans 10 to 14 min later           n   9198  along -1.8 km (-2.1 to -1.4)  across -0.4  speed 1.14 km/min  => +1.5 min (+1.3 to +1.8)
speed 10-15 kt                     n   1909  along -0.4 km (-0.6 to -0.1)  across +0.2  speed 0.39 km/min  => +1.0 min (+0.3 to +1.5)
speed 15-20 kt                     n   4195  along -1.2 km (-1.4 to -0.9)  across -0.2  speed 0.54 km/min  => +2.2 min (+1.6 to +2.7)
speed 20-30 kt                     n   8157  along -1.6 km (-1.9 to -1.4)  across -0.3  speed 0.77 km/min  => +2.1 min (+1.8 to +2.5)
speed 30-40 kt                     n   7712  along -2.6 km (-3.0 to -2.1)  across -0.5  speed 1.08 km/min  => +2.4 min (+1.9 to +2.8)
speed 40-50 kt                     n   7617  along -2.8 km (-3.4 to -2.4)  across -0.9  speed 1.38 km/min  => +2.1 min (+1.8 to +2.5)
speed 50-90 kt                     n   6844  along -4.0 km (-4.7 to -3.6)  across -1.1  speed 1.82 km/min  => +2.2 min (+2.0 to +2.6)
strongest 0-8 kft up               n   9461  along -2.0 km (-2.3 to -1.7)  across -0.5  speed 1.21 km/min  => +1.6 min (+1.4 to +1.9)
strongest 8-14 kft up              n  16233  along -1.9 km (-2.3 to -1.7)  across -0.5  speed 1.13 km/min  => +1.7 min (+1.5 to +2.1)
strongest 14-20 kft up             n   8700  along -2.1 km (-2.6 to -1.8)  across -0.7  speed 1.06 km/min  => +2.0 min (+1.7 to +2.5)
strongest 20-60 kft up             n   2124  along -2.0 km (-2.8 to -1.7)  across -0.6  speed 0.89 km/min  => +2.2 min (+1.9 to +3.2)
range 30-60 km                     n   8747  along -2.9 km (-3.7 to -2.3)  across -0.4  speed 1.11 km/min  => +2.6 min (+2.1 to +3.3)
range 60-100 km                    n  14130  along -2.1 km (-2.6 to -1.8)  across -0.6  speed 1.13 km/min  => +1.9 min (+1.6 to +2.3)
range 100-140 km                   n  13517  along -1.3 km (-1.6 to -1.1)  across -0.5  speed 1.11 km/min  => +1.2 min (+1.0 to +1.4)
rounds of 3-5 min                  n   5655  along -1.4 km (-1.8 to -1.2)  across -0.2  speed 0.89 km/min  => +1.6 min (+1.3 to +2.0)
rounds of 5-6.2 min                n  22546  along -2.0 km (-2.5 to -1.8)  across -0.5  speed 1.12 km/min  => +1.8 min (+1.6 to +2.2)
rounds of 6.2-8 min                n   7207  along -2.6 km (-3.5 to -1.9)  across -0.9  speed 1.27 km/min  => +2.0 min (+1.5 to +2.8)
low core, 10-20 kt                 n   1909  along -0.9 km (-1.0 to -0.6)  across +0.0  speed 0.49 km/min  => +1.8 min (+1.3 to +2.1)
low core, 20-30 kt                 n   2910  along -1.4 km (-1.7 to -1.1)  across -0.2  speed 0.78 km/min  => +1.8 min (+1.5 to +2.1)
low core, 30-45 kt                 n   4892  along -2.4 km (-2.9 to -1.9)  across -0.6  speed 1.15 km/min  => +2.1 min (+1.7 to +2.5)
low core, 45-90 kt                 n   5437  along -3.2 km (-3.8 to -2.7)  across -0.7  speed 1.68 km/min  => +1.9 min (+1.6 to +2.2)
```

## later
```
all scans                          n  38004  along -2.0 km (-2.3 to -1.6)  across -0.1  speed 1.06 km/min  => +1.8 min (+1.5 to +2.2)
the round's own lowest scan        n   7537  along -2.2 km (-2.5 to -1.8)  across -0.4  speed 1.06 km/min  => +2.1 min (+1.7 to +2.4)
scans 1 to 4 min later             n   4957  along -2.2 km (-2.7 to -1.8)  across -0.2  speed 1.06 km/min  => +2.1 min (+1.7 to +2.6)
scans 4 to 7 min later             n   7935  along -2.0 km (-2.4 to -1.6)  across -0.1  speed 1.05 km/min  => +1.9 min (+1.6 to +2.3)
scans 7 to 10 min later            n   7368  along -1.8 km (-2.1 to -1.5)  across -0.0  speed 1.07 km/min  => +1.7 min (+1.4 to +2.0)
scans 10 to 14 min later           n  10207  along -1.6 km (-2.0 to -1.2)  across +0.1  speed 1.06 km/min  => +1.5 min (+1.2 to +1.9)
speed 10-15 kt                     n   2070  along -0.4 km (-0.8 to -0.1)  across +0.1  speed 0.38 km/min  => +1.2 min (+0.3 to +2.0)
speed 15-20 kt                     n   4328  along -0.8 km (-1.2 to -0.4)  across +0.1  speed 0.54 km/min  => +1.4 min (+0.8 to +2.2)
speed 20-30 kt                     n   8891  along -1.7 km (-2.1 to -1.3)  across -0.2  speed 0.78 km/min  => +2.2 min (+1.7 to +2.7)
speed 30-40 kt                     n   9959  along -2.3 km (-2.6 to -2.0)  across -0.4  speed 1.07 km/min  => +2.1 min (+1.8 to +2.5)
speed 40-50 kt                     n   7750  along -3.0 km (-3.9 to -2.5)  across +0.1  speed 1.38 km/min  => +2.2 min (+1.8 to +2.8)
speed 50-90 kt                     n   4972  along -4.2 km (-5.2 to -3.4)  across -0.4  speed 1.75 km/min  => +2.4 min (+1.9 to +3.0)
strongest 0-8 kft up               n   8331  along -1.8 km (-2.2 to -1.5)  across -0.1  speed 1.08 km/min  => +1.6 min (+1.4 to +2.1)
strongest 8-14 kft up              n  15947  along -1.8 km (-2.2 to -1.4)  across -0.1  speed 1.04 km/min  => +1.7 min (+1.4 to +2.2)
strongest 14-20 kft up             n  10264  along -2.1 km (-2.4 to -1.7)  across -0.0  speed 1.05 km/min  => +2.0 min (+1.7 to +2.3)
strongest 20-60 kft up             n   3462  along -2.7 km (-3.3 to -2.2)  across -0.7  speed 1.14 km/min  => +2.4 min (+1.9 to +2.9)
range 30-60 km                     n   8588  along -2.7 km (-3.4 to -2.3)  across -0.3  speed 1.00 km/min  => +2.8 min (+2.3 to +3.4)
range 60-100 km                    n  14429  along -2.1 km (-2.7 to -1.7)  across -0.1  speed 1.09 km/min  => +2.0 min (+1.6 to +2.5)
range 100-140 km                   n  14409  along -1.4 km (-1.7 to -1.1)  across -0.1  speed 1.07 km/min  => +1.3 min (+1.0 to +1.6)
rounds of 3-5 min                  n   4287  along -1.2 km (-1.7 to -0.9)  across -0.0  speed 0.96 km/min  => +1.3 min (+0.9 to +1.7)
rounds of 5-6.2 min                n  25860  along -1.9 km (-2.3 to -1.5)  across -0.2  speed 1.05 km/min  => +1.8 min (+1.4 to +2.2)
rounds of 6.2-8 min                n   6871  along -2.8 km (-3.5 to -2.4)  across +0.1  speed 1.15 km/min  => +2.4 min (+2.1 to +3.0)
low core, 10-20 kt                 n   1994  along -0.6 km (-0.9 to -0.3)  across +0.1  speed 0.49 km/min  => +1.2 min (+0.7 to +1.8)
low core, 20-30 kt                 n   3112  along -1.5 km (-1.8 to -1.0)  across -0.2  speed 0.78 km/min  => +1.9 min (+1.2 to +2.3)
low core, 30-45 kt                 n   5133  along -2.1 km (-2.5 to -1.8)  across -0.1  speed 1.13 km/min  => +1.9 min (+1.6 to +2.2)
low core, 45-90 kt                 n   3388  along -3.4 km (-4.3 to -2.8)  across -0.1  speed 1.58 km/min  => +2.2 min (+1.8 to +2.7)
```
