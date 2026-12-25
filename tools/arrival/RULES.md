# Does the storm come when the app says?

Written 2026-12-25, 07:34 UTC, before the first count and before a single picture was loaded. Asked by the main session. Nothing in the app changes here; what comes out is a proposal for words.

## What was counted already (on main), and what is missing
| What the app says | Counted | Result |
|---|---|---|
| "Rain here in about N minutes" (radar in words) | yes, 1,005 places | within 10 minutes 48 of 55 up to 15 minutes ahead, 30 of 69 beyond; so it only gives minutes up to 15 |
| "Heavier rain in about N minutes", "a strong storm may be here about ..." | yes, 18,200 places | up to 15 minutes; 88 and 82 of 100, 59 of 79 |
| Next-hour map, chance of rain | yes, `research/next-hour` | honest within 5 points |
| "Coming toward you" on a storm's card | yes, 24 storm days | 91 of 100 come within 10 miles; not when, and not whether it rains hard at the place |
| **The storm line: "11 min, heavy rain here, about 2:28 AM"** (`storm-eta.ts`, `cellEta`), **up to 60 minutes ahead** | **no** | **this count** |
| Times on a warned storm's path and for the towns in it (`storm-path.ts`) | no | second, only if the first leaves room; else named as a gap |

## What the line is made of
The radars' storm lists: every storm of 50 dBZ and more, or with likely hail or rotation, moved on along its own motion. Whoever lies within 10 km either side of its track gets "heavy rain here" with the minute at which the storm's middle is level with the place. So two things can be wrong: the minute, and whether the heavy part comes over the place at all.

## Days, moments, places
- **Days** from `tornado-proof/free-days.txt`, 2021 and 2022 only. So no closed day, no off-limits span, no reserve day, nothing from 2026, and none of the days that the joined list is counted on.
- **240 different days drawn by lot** (seed 20261225), one moment each at any minute of the 24 hours. The first 120 are for choosing words (A), the other 120 check them once (B). No storm is picked, so calm hours count as often as they happen.
- **3,000 places drawn by lot** from GeoNames' places of 1,000 people and more in the lower 48, all of them at every moment.
- At each moment the app's own functions run (`parseNexradAttr`, `incomingStorms`, `minutesTo` as copied), code of main at 82624b6c, with each radar's newest list that was there by then: listed at least 6.4 minutes before (the middle of what was measured live, `../tornado-live/TRY.md`). Warnings aren't loaded, so rotation doesn't rename a storm; that changes no time.

## What really came
NOAA's national picture (MRMS MergedBaseReflectivityQC, the one the app draws), every 2 minutes from the moment to 90 minutes after. **Over the place** is the app's own rule from `reading.ts`: at least 4 square km that strong within 3 km. Strengths: 20 dBZ rain, 35 moderate, **50 heavy (the app's own word for it)**; 45 is shown as well, since 50 is strict. Beside it: 50 dBZ anywhere within 10 km, to tell "passed beside" from "died".

## The numbers
The unit is the soonest storm line at a place and moment (what leads the page). Later lines are shown apart. Lines where that strength is over the place already are counted apart as "was here".
1. **Of 100 lines:** heavy rain came within 10 minutes of the time told; within 5; came, but more than 10 off; never (until 30 minutes after the time told). The same for moderate rain and any rain.
2. **Minutes off** (first scan with it minus the time told): middle, 10th and 90th of 100.
3. **Unannounced:** of 100 places where heavy rain arrived within the hour, how many had no line at the moment.
4. By minutes told (under 1, 1 to 15, 16 to 30, 31 to 60), by kind of storm (from the list of the nearest radar: alone, in a row, in a group, as in `../tornado-together/where.py`), by season, by region.
5. **Rivals on the same places:** (a) *the picture moves on as in the last 30 minutes:* one shift for the 200 km around the place, found by laying the picture of 30 minutes ago over that of now, and the picture sent on by it; (b) *nothing changes:* only where it is heavy now will it be. For heavy and for moderate rain arriving within the hour: share caught, share of wrong announcements, minutes off.
Ranges are 90%, days drawn again 2,000 times.

## From numbers to words (fixed now, by the app's own measure)
The app says "here" from 75 of 100 on and "probably" or "may" from 50.
- **The strength word** is the strongest one that came within 30 minutes of the time told at 75 of 100 lines or more; from 50 on with "may".
- **A minute stands alone** ("11 min") for those minutes told where at least 75 of 100 lines came within 5 minutes; **"about"** where at least 75 came within 10.
- Beyond that, **a range:** the narrowest steps of 5 minutes around the time told that hold 75 of 100 of the lines that came at all.
- **No time at all** where fewer than 50 of 100 came at all with the strength named.
Chosen on A, then read once on B. If B misses a limit by more than its range allows, that word isn't proposed.

## What this can't show
The picture is radar, not a rain gauge. Two years, not this season. Alaska, Hawaii and Puerto Rico aren't in it. The app refreshes every 2 minutes, and here each line is judged as it stands at one moment.

## What B has to confirm (written 2026-12-25, 08:16 UTC, after A was counted and before B is opened)
On A "heavy rain here" came true far too seldom, so I checked the count first. The positions are right: the strongest rain of NOAA's picture lies exactly where the lists put the storms, and any shift makes it worse. But **50 dBZ in the radars' list is one spot anywhere in the storm, often high up.** Right at the middle of such a storm the picture is "heavy" by the app's own word (50 dBZ) at 16 of 100, 45 dBZ at 49, moderate or more at 90. So 40 dBZ is counted as well from here on, about 12 mm an hour; the weather service calls rain heavy from 7.6 mm an hour on, about 37 dBZ. That line was added after A was seen.

Chosen on A, to be read once on B (`check.py`, with the limits in it):
1. **"Heavy rain here" isn't justified** for any time told: under 50 of 100, also at 45 and at 40 dBZ.
2. **"Rain here" is,** within 10 minutes of the time told: 75 of 100 up to 45 minutes, 50 up to 60. Often it rains already.
3. **"May be heavy"** only up to 15 minutes and from 55 dBZ in the list.
4. **"Storm near you"** up to 15 minutes.
5. **The minutes:** "about N min" up to 15. From 16 on the time is up to 20 off, from 31 on up to 25, so no single minute and no clock time there.
6. **"Within the hour"** from 16 minutes on, for rain.
