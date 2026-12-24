# Where our forecast still misses most

Highs, lows and rain: the shipped formula (us-mix.ts, day-chance.ts) on 123 days, December 2024 to December 2026, at 168
airports with daily climate reports (177 were looked at, some have none). Hours: the app's own code on 31 days.
82 of the 123 days are also the ones the formula was fitted on. No new downloads.

**All of this is a search on days already used.** A rule that comes out of it needs days that nothing has looked at.
"Lean" is said minus measured. In brackets: 90% range, whole days drawn.

| Kind | Cases | Ours | All places |
|---|---|---|---|
| Summer rain or not, Southeast, tomorrow | 1,113 | 20.8% wrong | 11.7% wrong |
| … five days ahead | 1,043 | 30.9% wrong | 18.6% wrong |
| Low on dry, calm nights, west of 100° W above 900 m, tomorrow | 1,065 | 3.0° miss, lean +1.7 (1.4 to 2.0) | 2.3° miss, lean +0.3 |
| High 15° or more below the day before (as it turned out), three days ahead | 721 | 4.5° miss, lean +3.9 | 2.6° miss |
| … five days ahead | 989 | 5.8° miss, lean +5.1 | 3.4° miss |
| Winter precipitation in the Midwest, tomorrow | 1,212 | said 26%, was 31% (lean 2.7 to 7.4 points) | said 29%, was 29% |
| Lows we put under 15° F, tomorrow | 1,165 | 3.0° miss, no lean | 2.3° miss |

- The third row is chosen by what happened, so part of its lean comes from the choice itself.
- Correcting the dry-night lows by the lean of every other day took the miss there from 3.03 to 2.68 (gain 0.26 to 0.46),
  over all places 0.02°. The lean differs a lot between places: -1.1 at Salt Lake City, +3.8 at Redmond and Baker City.
- The same kind of correction didn't help for the summer rain or the wedge of cold air east of the Appalachians.
- By hour, 1 to 3 days ahead: about 1 to 1.5° too cold at 5 and 6 AM and about 1° too warm at 2 to 4 PM. The curve is bent to
  meet the day's low and high, which last minutes; the readings are once an hour.
- Reports that disagree with their own hourly readings were left out.

`worst3.txt` highs and lows by kind, `worst4.txt` rain and hours, `worst5.txt` examples and the every-other-day check.
